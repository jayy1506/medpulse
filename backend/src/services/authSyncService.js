import crypto from 'crypto';
import admin, { isFirebaseReady } from '../config/firebase.js';
import { User } from '../models/User.js';
import { deleteCached, setCached, getCached } from './redisCacheService.js';

export const isFirebaseAdminConfigured = () =>
  Boolean(isFirebaseReady() && process.env.FIREBASE_SERVICE_ACCOUNT);

export const getConfiguredTempPassword = (override = null) => {
  if (override && String(override).trim().length >= 6) {
    return String(override).trim();
  }
  if (process.env.NODE_ENV === 'production' && process.env.REQUIRE_UNIQUE_TEMP_PASSWORD === 'true') {
    return crypto.randomBytes(9).toString('base64url').slice(0, 12);
  }
  if (process.env.DEFAULT_TEMP_PASSWORD && process.env.DEFAULT_TEMP_PASSWORD.trim().length >= 6) {
    return process.env.DEFAULT_TEMP_PASSWORD.trim();
  }
  return 'Srm@123';
};

/**
 * Provision Firebase Authentication account for a new user.
 * Returns { firebaseUid, createdInFirebase, syncStatus, syncError }.
 */
export const provisionFirebaseAccount = async ({ email, password, displayName, role }) => {
  if (!isFirebaseAdminConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Firebase Admin Service Account is required for user provisioning in production.');
    }
    return {
      firebaseUid: `uid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      createdInFirebase: false,
      syncStatus: 'mongodb_only',
      syncError: 'Firebase Admin Service Account not configured in environment.'
    };
  }

  try {
    const fbUser = await admin.auth().createUser({
      email,
      password,
      displayName
    });
    await admin.auth().setCustomUserClaims(fbUser.uid, { role });
    return {
      firebaseUid: fbUser.uid,
      createdInFirebase: true,
      syncStatus: 'synced',
      syncError: ''
    };
  } catch (fbErr) {
    if (fbErr.code === 'auth/email-already-exists') {
      const existingFbUser = await admin.auth().getUserByEmail(email);
      await admin.auth().updateUser(existingFbUser.uid, { password, displayName });
      await admin.auth().setCustomUserClaims(existingFbUser.uid, { role });
      await admin.auth().revokeRefreshTokens(existingFbUser.uid);
      return {
        firebaseUid: existingFbUser.uid,
        createdInFirebase: false,
        syncStatus: 'synced',
        syncError: ''
      };
    }
    throw fbErr;
  }
};

/**
 * Compensating rollback if MongoDB user creation fails after Firebase creation.
 */
export const rollbackFirebaseAccount = async (firebaseUid) => {
  if (!firebaseUid || !isFirebaseAdminConfigured() || String(firebaseUid).startsWith('uid_')) {
    return;
  }
  try {
    await admin.auth().deleteUser(firebaseUid);
  } catch (err) {
    console.warn(`[AuthSync] Compensating rollback failed for Firebase UID ${firebaseUid}: ${err.message}`);
  }
};

/**
 * Synchronize password update and optional refresh-token revocation to Firebase Auth.
 */
export const syncPasswordToFirebase = async (firebaseUid, newPassword, { revokeTokens = true } = {}) => {
  if (!isFirebaseAdminConfigured()) {
    return { synced: false, syncStatus: 'mongodb_only', syncError: 'Firebase Admin not configured.' };
  }
  if (!firebaseUid || String(firebaseUid).startsWith('uid_')) {
    return { synced: false, syncStatus: 'mongodb_only', syncError: 'No real Firebase UID linked.' };
  }

  await admin.auth().updateUser(firebaseUid, { password: newPassword });
  if (revokeTokens) {
    await admin.auth().revokeRefreshTokens(firebaseUid);
  }
  return { synced: true, syncStatus: 'synced', syncError: '' };
};

/**
 * Invalidate or refresh user profile & admin list caches in Redis.
 */
export const syncUserRedisCache = async (user, { invalidateOnly = false } = {}) => {
  const uidStr = String(user._id || user.id);
  await Promise.all([
    invalidateOnly
      ? deleteCached(`user_profile:${uidStr}`)
      : setCached(`user_profile:${uidStr}`, user.toJSON ? user.toJSON() : user, 300),
    deleteCached('admin_users:list:default')
  ]);
};

/**
 * Dry-run or safe reconciliation across Firebase Auth, MongoDB User collection, and Redis cache.
 * Preserves all existing academic records and never bulk-resets passwords or deletes users.
 */
export const reconcileUsers = async ({ applyFixes = false } = {}) => {
  const dbUsers = await User.find({}).lean();
  const firebaseAvailable = isFirebaseAdminConfigured();

  const fbUsersByEmail = new Map();
  const fbUsersByUid = new Map();

  if (firebaseAvailable) {
    let nextPageToken;
    do {
      const listResult = await admin.auth().listUsers(1000, nextPageToken);
      for (const fb of listResult.users) {
        if (fb.email) fbUsersByEmail.set(fb.email.toLowerCase(), fb);
        fbUsersByUid.set(fb.uid, fb);
      }
      nextPageToken = listResult.pageToken;
    } while (nextPageToken);
  }

  const report = {
    mode: applyFixes ? 'apply_safe_fixes' : 'dry_run',
    firebaseConfigured: firebaseAvailable,
    totals: {
      mongoUsers: dbUsers.length,
      firebaseUsers: fbUsersByUid.size
    },
    classificationCounts: {
      firebaseAccountMissing: 0,
      mongoProfileMissing: 0,
      initialPasswordPending: 0,
      passwordAlreadyChanged: 0,
      adminResetPending: 0,
      syncFailed: 0
    },
    issues: {
      duplicateEmails: [],
      mongoMissingFirebase: [],
      firebaseMissingMongo: [],
      uidMismatches: [],
      inconsistentPasswordFlags: [],
      staleRedisProfiles: []
    },
    fixesApplied: []
  };

  // 1. Detect duplicate emails in MongoDB
  const emailCounts = new Map();
  for (const u of dbUsers) {
    const em = (u.email || '').toLowerCase();
    emailCounts.set(em, (emailCounts.get(em) || 0) + 1);
  }
  for (const [em, count] of emailCounts.entries()) {
    if (count > 1) report.issues.duplicateEmails.push({ email: em, count });
  }

  // 2. Check each MongoDB user against Firebase Auth and Redis
  const mongoEmails = new Set();
  for (const u of dbUsers) {
    const em = (u.email || '').toLowerCase();
    mongoEmails.add(em);

    const needsChange = Boolean(u.mustChangePassword || u.isDefaultPassword);
    if (u.syncStatus === 'failed') {
      report.classificationCounts.syncFailed += 1;
    } else if (needsChange && u.passwordResetAt) {
      report.classificationCounts.adminResetPending += 1;
    } else if (needsChange) {
      report.classificationCounts.initialPasswordPending += 1;
    } else if (u.passwordChangedAt || !needsChange) {
      report.classificationCounts.passwordAlreadyChanged += 1;
    }

    if (Boolean(u.mustChangePassword) !== Boolean(u.isDefaultPassword)) {
      report.issues.inconsistentPasswordFlags.push({
        mongoId: String(u._id),
        email: em,
        mustChangePassword: Boolean(u.mustChangePassword),
        isDefaultPassword: Boolean(u.isDefaultPassword)
      });
      if (applyFixes) {
        const canonicalFlag = Boolean(u.mustChangePassword || u.isDefaultPassword);
        await User.updateOne(
          { _id: u._id },
          { $set: { mustChangePassword: canonicalFlag, isDefaultPassword: canonicalFlag } }
        );
        report.fixesApplied.push({ type: 'normalized_password_flag', email: em });
      }
    }

    const cached = await getCached(`user_profile:${String(u._id)}`);
    if (cached && Number(cached.sessionVersion || 1) !== Number(u.sessionVersion || 1)) {
      report.issues.staleRedisProfiles.push({
        mongoId: String(u._id),
        email: em,
        cachedSessionVersion: cached.sessionVersion,
        dbSessionVersion: u.sessionVersion
      });
      if (applyFixes) {
        await deleteCached(`user_profile:${String(u._id)}`);
        report.fixesApplied.push({ type: 'evicted_stale_redis_profile', email: em });
      }
    }

    if (firebaseAvailable) {
      const fbByEmail = fbUsersByEmail.get(em);
      if (!fbByEmail) {
        report.classificationCounts.firebaseAccountMissing += 1;
        report.issues.mongoMissingFirebase.push({ mongoId: String(u._id), email: em, firebaseUid: u.firebaseUid || null });
      } else if (u.firebaseUid !== fbByEmail.uid) {
        report.issues.uidMismatches.push({
          mongoId: String(u._id),
          email: em,
          mongoFirebaseUid: u.firebaseUid || null,
          actualFirebaseUid: fbByEmail.uid
        });
        if (applyFixes) {
          await User.updateOne(
            { _id: u._id },
            { $set: { firebaseUid: fbByEmail.uid, syncStatus: 'synced', syncError: '', lastSyncedAt: new Date() } }
          );
          report.fixesApplied.push({ type: 'relinked_firebase_uid', email: em, firebaseUid: fbByEmail.uid });
        }
      }
    }
  }

  // 3. Detect Firebase users missing from MongoDB (never auto-delete)
  if (firebaseAvailable) {
    for (const [em, fb] of fbUsersByEmail.entries()) {
      if (!mongoEmails.has(em)) {
        report.classificationCounts.mongoProfileMissing += 1;
        report.issues.firebaseMissingMongo.push({ firebaseUid: fb.uid, email: em, displayName: fb.displayName || '' });
      }
    }
  }

  return report;
};
