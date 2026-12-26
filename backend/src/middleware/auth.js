import jwt from 'jsonwebtoken';
import admin, { isFirebaseReady } from '../config/firebase.js';
import User from '../models/User.js';
import { getOrSetCache, isTokenRevoked } from '../services/redisCacheService.js';

/**
 * Primary Authentication Middleware
 * 1. Checks Authorization header (Bearer <token>) or cookie 'token'
 * 2. Verifies cryptographic signature via Backend JWT or Firebase Admin SDK
 * 3. Enforces that unverified/mock tokens are strictly forbidden in production
 * 4. Extracts role from custom claims or database user
 */
export const authenticateUser = async (req, res, next) => {
  try {
    let token = null;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1].trim();
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Not authorized: Authentication token missing.'
      });
    }

    // Reject revoked/logged-out tokens immediately via Redis + L1 cache
    if (await isTokenRevoked(token)) {
      return res.status(401).json({
        success: false,
        error: 'Session has been logged out or revoked. Please sign in again.'
      });
    }

    const isProduction = process.env.NODE_ENV === 'production';
    let authenticatedUser = null;
    let decodedRole = null;

    // 1. Attempt verification as backend-issued signed JWT
    if (process.env.JWT_SECRET) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const userId = String(decoded.id || decoded._id);
        const user = await getOrSetCache(
          `user_profile:${userId}`,
          async () => {
            const doc = await User.findById(userId).lean();
            if (!doc) return null;
            const { password: _pwd, ...safeUser } = doc;
            return safeUser;
          },
          300
        );
        if (user) {
          if (
            !user.isActive ||
            user.status === 'disabled' ||
            user.accountStatus === 'inactive' ||
            user.accountStatus === 'suspended'
          ) {
            return res.status(403).json({
              success: false,
              error: user.accountStatus === 'suspended'
                ? 'Forbidden: Your account has been suspended by an administrator.'
                : 'Forbidden: Your account has been deactivated.'
            });
          }
          if (
            decoded.sessionVersion !== undefined &&
            Number(decoded.sessionVersion) !== Number(user.sessionVersion || 1)
          ) {
            return res.status(401).json({
              success: false,
              error: 'Session has been revoked. Please sign in again.'
            });
          }
          const mustChange = Boolean(user.mustChangePassword || user.isDefaultPassword);
          if (mustChange && req.originalUrl && !req.originalUrl.startsWith('/api/auth/')) {
            return res.status(403).json({
              success: false,
              code: 'MUST_CHANGE_PASSWORD',
              error: 'Password change required before accessing this resource.'
            });
          }
          req.user = {
            _id: user._id,
            id: user._id,
            userId: user.userId,
            uid: user.firebaseUid || String(user._id),
            email: user.email,
            username: user.username,
            name: user.name,
            role: user.role,
            collegeId: user.collegeId,
            permissions: user.permissions || [],
            allowedSubjects: user.allowedSubjects || [],
            accountStatus: user.accountStatus || 'active',
            mustChangePassword: mustChange,
            isActive: user.isActive,
            status: user.status
          };
          return next();
        }
      } catch (jwtErr) {
        // Not a backend JWT, proceed to Firebase verification
      }
    }

    // 2. Attempt verification as Firebase ID token via Admin SDK
    let decodedFirebaseToken = null;
    if (isFirebaseReady()) {
      try {
        decodedFirebaseToken = await admin.auth().verifyIdToken(token, true);
        if (decodedFirebaseToken) {
          decodedRole = decodedFirebaseToken.role || decodedFirebaseToken.claims?.role;
        }
      } catch (verifyErr) {
        // Firebase verification or revocation check failed
      }
    }

    // 3. Unverified/mock tokens are strictly forbidden in all environments

    if (!decodedFirebaseToken || (!decodedFirebaseToken.uid && !decodedFirebaseToken.email)) {
      return res.status(401).json({
        success: false,
        error: 'Invalid, unverified, or expired authentication token.'
      });
    }

    // Look up or sync user in MongoDB
    let dbUser = await User.findOne({
      $or: [
        { firebaseUid: decodedFirebaseToken.uid },
        { email: decodedFirebaseToken.email?.toLowerCase() }
      ]
    });

    if (!dbUser) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: Your account is not registered by an administrator.'
      });
    } else if (!dbUser.firebaseUid && decodedFirebaseToken.uid) {
      dbUser.firebaseUid = decodedFirebaseToken.uid;
      await dbUser.save();
    }

    if (
      dbUser &&
      (!dbUser.isActive ||
        dbUser.status === 'disabled' ||
        dbUser.accountStatus === 'inactive' ||
        dbUser.accountStatus === 'suspended')
    ) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: Your account has been deactivated or suspended by an administrator.'
      });
    }

    const mustChange = Boolean(dbUser?.mustChangePassword || dbUser?.isDefaultPassword);
    if (mustChange && req.originalUrl && !req.originalUrl.startsWith('/api/auth/')) {
      return res.status(403).json({
        success: false,
        code: 'MUST_CHANGE_PASSWORD',
        error: 'Password change required before accessing this resource.'
      });
    }

    // Role resolution: Custom Claim takes precedence, falling back to DB role
    const effectiveRole = dbUser?.role || decodedRole || 'student';

    req.user = {
      _id: dbUser?._id,
      id: dbUser?._id,
      userId: dbUser?.userId,
      uid: decodedFirebaseToken.uid,
      email: decodedFirebaseToken.email,
      username: dbUser?.username,
      name: decodedFirebaseToken.name || dbUser?.name,
      role: effectiveRole,
      collegeId: dbUser?.collegeId || 'COLLEGE_001',
      permissions: dbUser?.permissions || [],
      allowedSubjects: dbUser?.allowedSubjects || [],
      accountStatus: dbUser?.accountStatus || 'active',
      mustChangePassword: mustChange,
      isActive: dbUser ? dbUser.isActive : true,
      status: dbUser ? dbUser.status : 'active'
    };

    return next();
  } catch (err) {
    console.error('[Auth Middleware Error]:', err);
    return res.status(401).json({
      success: false,
      error: 'Authentication failed.',
      details: err.message
    });
  }
};

// Role-based authorization filter (RBAC enforced in middleware only; super_admin inherits admin permissions)
export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: User authentication required.'
      });
    }
    const isSuperAdminOnAdminRoute = req.user.role === 'super_admin' && roles.includes('admin');
    if (!roles.includes(req.user.role) && !isSuperAdminOnAdminRoute) {
      return res.status(403).json({
        success: false,
        error: `Forbidden: requires one of [${roles.join(', ')}]. Current role: '${req.user.role}'`
      });
    }
    next();
  };
};

// Block protected API access until mandatory password change is completed
export const requirePasswordChanged = (req, res, next) => {
  if (req.user?.mustChangePassword) {
    return res.status(403).json({
      success: false,
      code: 'MUST_CHANGE_PASSWORD',
      error: 'Password change required before accessing this resource.'
    });
  }
  return next();
};

export const verifyFirebaseToken = authenticateUser;
