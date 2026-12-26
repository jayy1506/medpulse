import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { getCached, setCached, deleteCached, getOrSetCache, revokeToken } from '../services/redisCacheService.js';
import { syncPasswordToFirebase, isFirebaseAdminConfigured } from '../services/authSyncService.js';
import admin from '../config/firebase.js';

let ephemeralDevJwtSecret = null;
const getJwtSecret = () => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable is required in production.');
  }
  if (!ephemeralDevJwtSecret) {
    ephemeralDevJwtSecret = crypto.randomBytes(48).toString('hex');
  }
  return ephemeralDevJwtSecret;
};

// Generate JWT Token
export const generateToken = (user) => {
  return jwt.sign(
    { 
      id: user._id, 
      userId: user.userId,
      role: user.role, 
      email: user.email, 
      collegeId: user.collegeId,
      firebaseUid: user.firebaseUid,
      sessionVersion: user.sessionVersion || 1
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
};

// 1. POST /api/auth/login
export const login = async (req, res) => {
  try {
    const { email, password, username } = req.body;
    if (!email || !password) {
      return res.status(400).json({ 
        success: false, 
        error: 'Email and password are required.' 
      });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        error: 'Database connection is unavailable. Please verify MONGODB_URI credentials and MongoDB Atlas network access.'
      });
    }

    const normIdentifier = email.toLowerCase().trim();
    const failKey = `login_fail:${normIdentifier}`;
    const failState = await getCached(failKey);
    if (failState && failState.count >= 5 && failState.lockedUntil && Date.now() < failState.lockedUntil) {
      const waitSec = Math.max(1, Math.ceil((failState.lockedUntil - Date.now()) / 1000));
      return res.status(429).json({
        success: false,
        error: `Too many failed login attempts. Please wait ${waitSec} seconds before retrying.`
      });
    }

    // Find existing user by email or username (never auto-provision accounts on login)
    const user = await User.findOne({
      $or: [
        { email: normIdentifier },
        { username: normIdentifier }
      ]
    }).select('+password');

    if (!user) {
      const nextCount = (failState?.count || 0) + 1;
      const backoffMs = nextCount >= 5 ? Math.min(15 * 60 * 1000, 30 * 1000 * Math.pow(2, nextCount - 5)) : 0;
      await setCached(failKey, { count: nextCount, lockedUntil: backoffMs ? Date.now() + backoffMs : 0 }, 900);
      return res.status(401).json({
        success: false,
        error: 'Invalid institutional email/username or password.'
      });
    }

    const isMatch = await user.matchPassword(password);

    if (!isMatch) {
      const nextCount = (failState?.count || 0) + 1;
      const backoffMs = nextCount >= 5 ? Math.min(15 * 60 * 1000, 30 * 1000 * Math.pow(2, nextCount - 5)) : 0;
      await setCached(failKey, { count: nextCount, lockedUntil: backoffMs ? Date.now() + backoffMs : 0 }, 900);
      return res.status(401).json({ 
        success: false, 
        error: 'Invalid institutional email/username or password.' 
      });
    }

    if (failState) {
      await deleteCached(failKey);
    }

    if (
      !user.isActive ||
      user.status === 'disabled' ||
      user.accountStatus === 'inactive' ||
      user.accountStatus === 'suspended'
    ) {
      return res.status(403).json({ 
        success: false, 
        error: user.accountStatus === 'suspended'
          ? 'Your account has been suspended by an administrator.'
          : 'Your account has been deactivated by an administrator.'
      });
    }

    if (
      (user.mustChangePassword || user.isDefaultPassword) &&
      user.temporaryPasswordExpiresAt &&
      new Date(user.temporaryPasswordExpiresAt).getTime() < Date.now()
    ) {
      return res.status(403).json({
        success: false,
        error: 'Your temporary password has expired. Please contact an administrator to reset your password.'
      });
    }

    user.lastLoginAt = new Date();
    if (username && !user.username) {
      user.username = username.trim().toLowerCase();
    }
    await user.save();

    const token = generateToken(user);
    const safeUser = user.toJSON();
    await setCached(`user_profile:${String(user._id)}`, safeUser, 300);

    // Set HTTP-only browser-session cookie (expires when browser closes, survives refreshes)
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    });

    return res.status(200).json({ 
      success: true, 
      token, 
      user: safeUser 
    });
  } catch (error) {
    console.error('[Auth Controller - Login Error]:', error);
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        error: error.message
      });
    }
    if (error.message && error.message.includes('buffering timed out')) {
      return res.status(503).json({
        success: false,
        error: 'Database connection timed out. Please verify MONGODB_URI credentials and MongoDB Atlas network access.'
      });
    }
    return res.status(500).json({ 
      success: false, 
      error: 'Failed to process login.', 
      details: error.message 
    });
  }
};

// Fast Lookup Username by email or identifier
export const lookupUsername = async (req, res) => {
  try {
    const rawIdentifier = (req.query.identifier || '').trim().toLowerCase();
    if (!rawIdentifier) {
      return res.status(200).json({ success: false, username: null });
    }

    if (mongoose.connection.readyState !== 1) {
      return res.status(200).json({ success: false, username: null });
    }

    const cacheKey = `lookup_username:${rawIdentifier}`;
    const cached = await getCached(cacheKey);
    if (cached && cached.success && cached.username) {
      return res.status(200).json(cached);
    }

    const user = await User.findOne({
      $or: [
        { email: rawIdentifier },
        { username: rawIdentifier },
        { userId: rawIdentifier }
      ]
    })
      .select('username name role')
      .lean();

    if (user && (user.username || user.name)) {
      const payload = {
        success: true,
        username: user.username || user.name,
        role: user.role
      };
      await setCached(cacheKey, payload, 300);
      return res.status(200).json(payload);
    }

    return res.status(200).json({ success: false, username: null });
  } catch (error) {
    return res.status(200).json({ success: false, username: null });
  }
};

// 2. POST /api/auth/signup
export const signup = async (req, res) => {
  try {
    const { name, email, password, role = 'student', collegeId = 'COLLEGE_001', firebaseUid } = req.body;

    if (!name || !email) {
      return res.status(400).json({ 
        success: false, 
        error: 'Name and email are required.' 
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Verify caller identity BEFORE any account lookup or token issuance
    let isAdminCaller = Boolean(req.user && req.user.role === 'admin');
    let isSelfVerifiedCaller = Boolean(req.user && req.user.email?.toLowerCase() === normalizedEmail);

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      const authHeaderToken = req.headers.authorization.split(' ')[1].trim();
      try {
        const decoded = jwt.verify(authHeaderToken, getJwtSecret());
        if (decoded.role === 'admin') isAdminCaller = true;
        if (decoded.email && decoded.email.toLowerCase().trim() === normalizedEmail) {
          isSelfVerifiedCaller = true;
        }
      } catch (_e) {
        // Not a valid backend JWT
      }
    }

    if (!isAdminCaller && !isSelfVerifiedCaller) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: Public registration and unauthenticated account sync are disabled. Contact an administrator.'
      });
    }

    // Check if user already exists (only reached by verified admin or verified self)
    let existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      if (firebaseUid && !existingUser.firebaseUid) {
        existingUser.firebaseUid = firebaseUid;
        await existingUser.save();
      }
      const token = generateToken(existingUser);
      return res.status(200).json({
        success: true,
        token,
        user: existingUser.toJSON()
      });
    }

    if (!isAdminCaller) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: Public registration is closed. Only an administrator can provision student and faculty accounts.'
      });
    }

    // Validate role
    const validRoles = ['student', 'clinical_instructor', 'faculty', 'hod', 'principal', 'admin', 'super_admin'];
    const assignedRole = validRoles.includes(role) ? role : 'student';

    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'A password of at least 6 characters is required.'
      });
    }

    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: assignedRole,
      collegeId,
      firebaseUid: firebaseUid || undefined,
      isActive: true,
      status: 'active',
      accountStatus: 'active',
      mustChangePassword: true,
      isDefaultPassword: true
    });

    const token = generateToken(newUser);

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    });

    return res.status(201).json({
      success: true,
      token,
      user: newUser.toJSON()
    });
  } catch (error) {
    console.error('[Auth Controller - Signup Error]:', error);
    return res.status(500).json({ 
      success: false, 
      error: 'Failed to create user account.', 
      details: error.message 
    });
  }
};

// POST /api/auth/logout - Revoke token in Redis & clear HTTP-only session cookie
export const logout = async (req, res) => {
  try {
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1].trim();
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (token) {
      await revokeToken(token, 7 * 24 * 60 * 60);
      try {
        const decoded = jwt.decode(token);
        const uid = decoded?.id || decoded?._id;
        if (uid) {
          await deleteCached(`user_profile:${String(uid)}`);
        }
      } catch (_e) {
        // ignore decode error
      }
    }
  } catch (_err) {
    // non-fatal cache cleanup
  }

  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax'
  });
  return res.status(200).json({
    success: true,
    message: 'Session invalidated and logged out successfully.'
  });
};

// 3. GET /api/auth/me
export const getMe = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, error: 'Not authenticated' });
    }
    return res.status(200).json({ 
      success: true, 
      user: req.user.toJSON ? req.user.toJSON() : req.user 
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

// 4. POST /api/auth/change-password
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ 
        success: false, 
        error: 'Current and new password are required.' 
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ 
        success: false, 
        error: 'New password must be at least 6 characters long.' 
      });
    }

    const userId = req.user._id || req.user.id || req.user.dbUserId;
    const user = await User.findById(userId).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    if (!(await user.matchPassword(currentPassword))) {
      return res.status(400).json({ 
        success: false, 
        error: 'Current or temporary password is incorrect.' 
      });
    }

    if (await user.matchPassword(newPassword)) {
      return res.status(400).json({
        success: false,
        error: 'New password must be different from your current or temporary password.'
      });
    }

    // Sync new password to Firebase Auth first if linked
    const fbSync = await syncPasswordToFirebase(user.firebaseUid, newPassword, { revokeTokens: true }).catch((fbErr) => {
      throw new Error(`Firebase password synchronization failed: ${fbErr.message}`);
    });

    // Revoke previous token in Redis immediately
    let oldToken = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      oldToken = req.headers.authorization.split(' ')[1].trim();
    } else if (req.cookies && req.cookies.token) {
      oldToken = req.cookies.token;
    }
    if (oldToken) {
      await revokeToken(oldToken, 7 * 24 * 60 * 60).catch(() => {});
    }

    user.password = newPassword;
    user.mustChangePassword = false;
    user.isDefaultPassword = false;
    user.temporaryPasswordExpiresAt = null;
    user.passwordChangedAt = new Date();
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    user.syncStatus = fbSync.syncStatus;
    user.syncError = fbSync.syncError || '';
    user.lastSyncedAt = new Date();
    await user.save();

    const freshToken = generateToken(user);
    const safeUser = user.toJSON();
    await setCached(`user_profile:${String(user._id)}`, safeUser, 300);
    await deleteCached('admin_users:list:default');

    res.cookie('token', freshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    });

    return res.status(200).json({ 
      success: true, 
      message: 'Password updated successfully across Firebase and MongoDB.',
      token: freshToken,
      user: safeUser
    });
  } catch (error) {
    console.error('[Auth Controller - Change Password Error]:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
};

// 5. POST /api/auth/forgot-password (Enumeration-safe, rate-limited, single-use expiring token)
export const forgotPassword = async (req, res) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const genericResponse = {
      success: true,
      message: 'If an active institutional account exists for this email, password reset instructions have been initiated.'
    };

    if (!email || mongoose.connection.readyState !== 1) {
      return res.status(200).json(genericResponse);
    }

    const user = await User.findOne({ email });
    if (!user || !user.isActive || user.accountStatus === 'suspended' || user.accountStatus === 'inactive') {
      return res.status(200).json(genericResponse);
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    user.passwordResetTokenHash = tokenHash;
    user.passwordResetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    if (isFirebaseAdminConfigured()) {
      try {
        await admin.auth().generatePasswordResetLink(email);
      } catch (fbErr) {
        console.warn('[Forgot Password - Firebase Link Warning]:', fbErr.message);
      }
    }

    return res.status(200).json(genericResponse);
  } catch (error) {
    console.error('[Auth Controller - Forgot Password Error]:', error);
    return res.status(500).json({ success: false, error: 'Failed to process password reset request.' });
  }
};

// 6. POST /api/auth/reset-password (Single-use token redemption, syncs Firebase + MongoDB + revokes sessions)
export const resetPasswordWithToken = async (req, res) => {
  try {
    const { token, newPassword } = req.body || {};
    if (!token || !newPassword) {
      return res.status(400).json({ success: false, error: 'Reset token and new password are required.' });
    }

    const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = await User.findOne({
      passwordResetTokenHash: tokenHash,
      passwordResetTokenExpiresAt: { $gt: new Date() }
    }).select('+password +passwordResetTokenHash');

    if (!user) {
      return res.status(400).json({ success: false, error: 'Invalid or expired password reset token.' });
    }

    const fbSync = await syncPasswordToFirebase(user.firebaseUid, newPassword, { revokeTokens: true }).catch((fbErr) => {
      throw new Error(`Firebase password reset sync failed: ${fbErr.message}`);
    });

    user.password = newPassword;
    user.mustChangePassword = false;
    user.isDefaultPassword = false;
    user.temporaryPasswordExpiresAt = null;
    user.passwordResetTokenHash = null;
    user.passwordResetTokenExpiresAt = null;
    user.passwordChangedAt = new Date();
    user.passwordResetAt = new Date();
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    user.syncStatus = fbSync.syncStatus;
    user.syncError = fbSync.syncError || '';
    user.lastSyncedAt = new Date();
    await user.save();

    await deleteCached(`user_profile:${String(user._id)}`);
    await deleteCached('admin_users:list:default');

    return res.status(200).json({
      success: true,
      message: 'Password reset completed. Please sign in with your new password.'
    });
  } catch (error) {
    console.error('[Auth Controller - Reset Password Error]:', error);
    return res.status(500).json({ success: false, error: error.message || 'Failed to reset password.' });
  }
};
