import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import admin, { isFirebaseReady } from '../config/firebase.js';
import { User } from '../models/User.js';
import { Progress } from '../models/Progress.js';
import { Attempt } from '../models/Attempt.js';
import { NovaChatLog } from '../models/NovaChatLog.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { ALL_ROLES } from '../config/rbacMatrix.js';
import { getOrSetCache, setCached, deleteCached } from '../services/redisCacheService.js';
import {
  provisionFirebaseAccount,
  rollbackFirebaseAccount,
  syncPasswordToFirebase,
  getConfiguredTempPassword,
  reconcileUsers,
  isFirebaseAdminConfigured
} from '../services/authSyncService.js';
import {
  suggestNameFromEmail,
  generateAvatarInitials,
  generateUniqueUsername,
  parseCsvRows,
  parseXlsxRows,
  mapSpreadsheetColumns
} from '../services/userAutofillService.js';

const TEMP_PASSWORD_TTL_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_TEMP_PASSWORD = getConfiguredTempPassword();

export const generateTempPassword = (length = 12) => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const special = '!@#$%&*';
  const all = upper + lower + digits + special;
  const bytes = crypto.randomBytes(length);
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    special[bytes[3] % special.length]
  ];
  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }
  return chars.sort(() => (crypto.randomBytes(1)[0] % 2 === 0 ? 1 : -1)).join('');
};

const sanitizeAuditPayload = (obj) => {
  if (!obj || typeof obj !== 'object') return null;
  const copy = { ...obj };
  delete copy.password;
  delete copy.temporaryPassword;
  delete copy.token;
  delete copy.secret;
  return copy;
};

const recordAdminAudit = async (req, { targetUser, action, previousValues = null, updatedValues = null, result = 'success', reason = '' }) => {
  if (mongoose.connection.readyState !== 1) return;
  try {
    await AdminAuditLog.create({
      adminId: String(req.user?._id || req.user?.id || req.user?.uid || 'system'),
      adminEmail: req.user?.email || '',
      targetUserId: targetUser ? String(targetUser._id || targetUser.id || '') : '',
      targetEmail: targetUser?.email || '',
      action,
      previousValues: sanitizeAuditPayload(previousValues),
      updatedValues: sanitizeAuditPayload(updatedValues),
      result,
      reason,
      ipAddress: req.ip || ''
    });
  } catch (err) {
    console.warn('[AdminAuditLog Warning]:', err.message);
  }
};

const canManageTarget = (actor, target, nextRole = null) => {
  const actorRole = actor?.role;
  if (actorRole !== 'super_admin') {
    const actorCollege = actor?.collegeId || 'COLLEGE_001';
    const targetCollege = target?.collegeId || 'COLLEGE_001';
    if (targetCollege !== actorCollege) {
      return { allowed: false, error: 'Forbidden: Cross-institution user management is denied.' };
    }
  }
  if (target?.role === 'super_admin' && actorRole !== 'super_admin') {
    return { allowed: false, error: 'Forbidden: Only a Super Admin can modify a Super Admin account.' };
  }
  if (nextRole === 'super_admin' && actorRole !== 'super_admin') {
    return { allowed: false, error: 'Forbidden: Only a Super Admin can assign the super_admin role.' };
  }
  return { allowed: true };
};

const isLastActiveSuperAdmin = async (targetUser) => {
  if (!targetUser || targetUser.role !== 'super_admin') return false;
  const count = await User.countDocuments({
    role: 'super_admin',
    accountStatus: 'active',
    isActive: true
  });
  return count <= 1;
};

const syncUserRedis = async (user, { invalidateOnly = false } = {}) => {
  const uidStr = String(user._id || user.id);
  const instKey = user?.collegeId || 'COLLEGE_001';
  await Promise.all([
    invalidateOnly
      ? deleteCached(`user_profile:${uidStr}`)
      : setCached(`user_profile:${uidStr}`, user.toJSON ? user.toJSON() : user, 300),
    deleteCached('admin_users:list:default'),
    deleteCached(`admin_users:list:${instKey}:default`),
    deleteCached('admin_users:list:all:default')
  ]);
};

// Get currently authenticated user profile
export const getCurrentUserProfile = async (req, res) => {
  try {
    const user = await User.findOne({ firebaseUid: req.user.uid });
    if (!user) {
      return res.status(200).json({
        success: true,
        user: {
          firebaseUid: req.user.uid,
          name: req.user.name,
          email: req.user.email,
          role: req.user.role,
          status: 'active'
        }
      });
    }

    return res.status(200).json({
      success: true,
      user
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve user profile',
      details: error.message
    });
  }
};

// Admin: Create new user with secure temporary password and mandatory first-login change
export const createUser = async (req, res) => {
  try {
    const {
      email,
      password,
      name,
      username,
      role,
      department = '',
      nursingProgram = '',
      enrollmentNumber,
      batch = '',
      facultyId,
      designation = '',
      assignedBatches = [],
      academicYear = '',
      semester = '',
      permissions = [],
      allowedSubjects = [],
      firebaseUid: passedUid,
      collegeId
    } = req.body;

    if (!email || !name || !role) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: email, name, and role are required.'
      });
    }

    if (!ALL_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        error: `Invalid role. Must be one of: ${ALL_ROLES.join(', ')}.`
      });
    }

    const permCheck = canManageTarget(req.user, null, role);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    const effectivePassword = getConfiguredTempPassword(password);
    const normalizedEmail = email.toLowerCase().trim();
    const normalizedUsername = (username || normalizedEmail.split('@')[0]).toLowerCase().trim();

    const existingDbUser = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: normalizedUsername }]
    }).lean();
    if (existingDbUser) {
      return res.status(409).json({
        success: false,
        error: `User with email ${email} or username ${normalizedUsername} already exists.`
      });
    }

    let firebaseUid = passedUid || null;
    let createdInFirebase = false;
    let syncStatus = passedUid ? 'synced' : 'mongodb_only';
    let syncError = '';

    if (!firebaseUid) {
      try {
        const fbProv = await provisionFirebaseAccount({
          email: normalizedEmail,
          password: effectivePassword,
          displayName: name.trim(),
          role
        });
        firebaseUid = fbProv.firebaseUid;
        createdInFirebase = fbProv.createdInFirebase;
        syncStatus = fbProv.syncStatus;
        syncError = fbProv.syncError;
      } catch (fbErr) {
        return res.status(400).json({
          success: false,
          error: 'Firebase user creation failed: ' + fbErr.message
        });
      }
    }

    const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS);
    let newUser;
    try {
      newUser = await User.create({
        firebaseUid,
        name: name.trim(),
        username: normalizedUsername,
        email: normalizedEmail,
        password: effectivePassword,
        role,
        department,
        nursingProgram,
        ...(enrollmentNumber ? { enrollmentNumber: String(enrollmentNumber).trim() } : {}),
        batch,
        ...(facultyId ? { facultyId: String(facultyId).trim() } : {}),
        designation,
        assignedBatches: Array.isArray(assignedBatches) ? assignedBatches : [],
        academicYear,
        semester,
        permissions,
        allowedSubjects,
        collegeId: req.user?.role === 'super_admin' ? (collegeId || 'COLLEGE_001') : (req.user?.collegeId || 'COLLEGE_001'),
        accountStatus: 'active',
        status: 'active',
        isActive: true,
        mustChangePassword: true,
        isDefaultPassword: true,
        temporaryPasswordExpiresAt: expiresAt,
        syncStatus,
        syncError,
        lastSyncedAt: new Date(),
        sessionVersion: 1,
        createdBy: req.user?.uid || 'admin'
      });
    } catch (dbErr) {
      if (createdInFirebase) {
        await rollbackFirebaseAccount(firebaseUid);
      }
      throw dbErr;
    }

    await syncUserRedis(newUser);
    await recordAdminAudit(req, {
      targetUser: newUser,
      action: 'CREATE_USER',
      updatedValues: {
        userId: newUser.userId,
        email: newUser.email,
        username: newUser.username,
        role: newUser.role,
        mustChangePassword: true
      }
    });

    return res.status(201).json({
      success: true,
      message: `Successfully created ${role} account for ${name}`,
      temporaryPassword: effectivePassword,
      temporaryPasswordExpiresAt: expiresAt,
      user: newUser.toJSON()
    });
  } catch (error) {
    console.error('[Create User Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to create user',
      details: error.message
    });
  }
};

// Admin: List all users with statistics, search, filtering, sorting, and pagination
export const listUsers = async (req, res) => {
  try {
    const {
      role,
      status,
      department,
      nursingProgram,
      batch,
      academicYear,
      semester,
      subject,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      page = '1',
      limit = '200'
    } = req.query;
    const filter = {};
    const isSuperAdmin = req.user?.role === 'super_admin';
    const callerCollege = req.user?.collegeId || 'COLLEGE_001';
    const requestedCollege = isSuperAdmin && req.query.collegeId ? String(req.query.collegeId).trim() : null;
    if (!isSuperAdmin) {
      filter.collegeId = callerCollege;
    } else if (requestedCollege) {
      filter.collegeId = requestedCollege;
    }
    const tenantScope = isSuperAdmin ? (requestedCollege || 'all') : callerCollege;

    if (role) filter.role = String(role);
    if (department) filter.department = String(department);
    if (nursingProgram) filter.nursingProgram = String(nursingProgram);
    if (batch) filter.batch = String(batch);
    if (academicYear) filter.academicYear = String(academicYear);
    if (semester) filter.semester = String(semester);
    if (subject) filter.allowedSubjects = String(subject);
    if (status === 'pending_password') {
      filter.$or = [{ mustChangePassword: true }, { isDefaultPassword: true }];
    } else if (status === 'suspended' || status === 'inactive' || status === 'active') {
      filter.accountStatus = String(status);
    } else if (status === 'disabled') {
      filter.status = 'disabled';
    }
    if (search) {
      const escapedSearch = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchOr = [
        { name: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
        { username: { $regex: escapedSearch, $options: 'i' } },
        { userId: { $regex: escapedSearch, $options: 'i' } },
        { enrollmentNumber: { $regex: escapedSearch, $options: 'i' } },
        { facultyId: { $regex: escapedSearch, $options: 'i' } }
      ];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchOr }];
        delete filter.$or;
      } else {
        filter.$or = searchOr;
      }
    }

    const allowedSortFields = new Set(['createdAt', 'name', 'lastLoginAt', 'role', 'accountStatus']);
    const effectiveSortField = allowedSortFields.has(sortBy) ? sortBy : 'createdAt';
    const effectiveSortDir = sortOrder === 'asc' ? 1 : -1;

    const parsedLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 200));
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const isDefaultQuery =
      !role &&
      !status &&
      !department &&
      !nursingProgram &&
      !batch &&
      !academicYear &&
      !semester &&
      !subject &&
      !search &&
      effectiveSortField === 'createdAt' &&
      effectiveSortDir === -1 &&
      parsedPage === 1 &&
      parsedLimit === 200;

    const loadUsersAndStats = async () => {
      const [users, total, statsAgg] = await Promise.all([
        User.find(filter)
          .sort({ [effectiveSortField]: effectiveSortDir })
          .skip(skip)
          .limit(parsedLimit)
          .lean(),
        User.countDocuments(filter),
        User.aggregate([
          ...(filter.collegeId ? [{ $match: { collegeId: filter.collegeId } }] : []),
          {
            $group: {
              _id: null,
              totalUsers: { $sum: 1 },
              students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
              faculty: { $sum: { $cond: [{ $eq: ['$role', 'faculty'] }, 1, 0] } },
              admins: { $sum: { $cond: [{ $in: ['$role', ['admin', 'super_admin']] }, 1, 0] } },
              activeAccounts: {
                $sum: { $cond: [{ $and: [{ $eq: ['$isActive', true] }, { $ne: ['$accountStatus', 'suspended'] }] }, 1, 0] }
              },
              suspendedAccounts: { $sum: { $cond: [{ $eq: ['$accountStatus', 'suspended'] }, 1, 0] } },
              inactiveAccounts: { $sum: { $cond: [{ $eq: ['$accountStatus', 'inactive'] }, 1, 0] } },
              pendingPasswordChanges: {
                $sum: { $cond: [{ $or: [{ $eq: ['$mustChangePassword', true] }, { $eq: ['$isDefaultPassword', true] }] }, 1, 0] }
              }
            }
          }
        ])
      ]);

      const studentUids = users
        .filter((u) => u.role === 'student' && u.firebaseUid)
        .map((u) => u.firebaseUid);

      const completedMap = new Map();
      const attemptsMap = new Map();

      if (studentUids.length > 0) {
        const [completedAgg, attemptsAgg] = await Promise.all([
          Progress.aggregate([
            { $match: { studentId: { $in: studentUids }, status: 'completed' } },
            { $group: { _id: '$studentId', count: { $sum: 1 } } }
          ]),
          Attempt.aggregate([
            { $match: { studentId: { $in: studentUids } } },
            { $group: { _id: '$studentId', count: { $sum: 1 } } }
          ])
        ]);

        completedAgg.forEach((item) => completedMap.set(item._id, item.count));
        attemptsAgg.forEach((item) => attemptsMap.set(item._id, item.count));
      }

      const enhancedUsers = users.map((u) => {
        const { password: _pwd, __v: _v, ...safe } = u;
        return {
          ...safe,
          accountStatus: safe.accountStatus || (safe.isActive === false ? 'inactive' : 'active'),
          mustChangePassword: Boolean(safe.mustChangePassword || safe.isDefaultPassword),
          ...(safe.role === 'student'
            ? {
              completedModules: completedMap.get(safe.firebaseUid) || 0,
              totalAttempts: attemptsMap.get(safe.firebaseUid) || 0
            }
            : {})
        };
      });

      const stats = statsAgg[0] || {
        totalUsers: 0,
        students: 0,
        faculty: 0,
        admins: 0,
        activeAccounts: 0,
        suspendedAccounts: 0,
        inactiveAccounts: 0,
        pendingPasswordChanges: 0
      };

      return { users: enhancedUsers, total, stats };
    };

    const payload = isDefaultQuery
      ? await getOrSetCache(`admin_users:list:${tenantScope}:default`, loadUsersAndStats, 60)
      : await loadUsersAndStats();

    return res.status(200).json({
      success: true,
      count: payload.users.length,
      total: payload.total,
      page: parsedPage,
      totalPages: Math.max(1, Math.ceil(payload.total / parsedLimit)),
      stats: payload.stats,
      users: payload.users
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to list users',
      details: error.message
    });
  }
};

// Admin: Get full user profile, academic progress, and activity history
export const getUserProfileDetails = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).lean();
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    if (req.user?.role !== 'super_admin' && (user.collegeId || 'COLLEGE_001') !== (req.user?.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution profile access denied.' });
    }
    const studentKey = user.firebaseUid || String(user._id);
    const [progress, attempts, auditLogs, recentChats] = await Promise.all([
      Progress.find({ studentId: studentKey }).sort({ updatedAt: -1 }).limit(30).lean(),
      Attempt.find({ studentId: studentKey }).sort({ createdAt: -1 }).limit(20).lean(),
      AdminAuditLog.find({ targetUserId: String(user._id) }).sort({ createdAt: -1 }).limit(20).lean(),
      NovaChatLog.find({ userId: studentKey }).sort({ createdAt: -1 }).limit(15).select('subject query scope createdAt').lean()
    ]);
    const { password: _pwd, __v: _v, ...safeUser } = user;
    return res.status(200).json({
      success: true,
      user: safeUser,
      academicProgress: { progress, attempts },
      activityHistory: { auditLogs, recentChats }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load user profile', details: error.message });
  }
};

// Admin: Edit user details, role, academic metadata, and permissions
export const updateUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const {
      name,
      username,
      email,
      role,
      department,
      nursingProgram,
      enrollmentNumber,
      batch,
      facultyId,
      designation,
      assignedBatches,
      academicYear,
      semester,
      permissions,
      allowedSubjects
    } = req.body;
    const permCheck = canManageTarget(req.user, user, role);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    const previousValues = {
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      department: user.department,
      academicYear: user.academicYear,
      semester: user.semester,
      permissions: user.permissions,
      allowedSubjects: user.allowedSubjects
    };

    if (name !== undefined) user.name = String(name).trim();
    if (username !== undefined) user.username = String(username).trim().toLowerCase();
    if (email !== undefined) user.email = String(email).trim().toLowerCase();
    if (role !== undefined) user.role = role;
    if (department !== undefined) user.department = String(department).trim();
    if (nursingProgram !== undefined) user.nursingProgram = String(nursingProgram).trim();
    if (enrollmentNumber !== undefined) user.enrollmentNumber = String(enrollmentNumber).trim() || undefined;
    if (batch !== undefined) user.batch = String(batch).trim();
    if (facultyId !== undefined) user.facultyId = String(facultyId).trim() || undefined;
    if (designation !== undefined) user.designation = String(designation).trim();
    if (Array.isArray(assignedBatches)) user.assignedBatches = assignedBatches;
    if (academicYear !== undefined) user.academicYear = String(academicYear).trim();
    if (semester !== undefined) user.semester = String(semester).trim();
    if (Array.isArray(permissions)) user.permissions = permissions;
    if (Array.isArray(allowedSubjects)) user.allowedSubjects = allowedSubjects;

    await user.save();
    await syncUserRedis(user);
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'UPDATE_USER',
      previousValues,
      updatedValues: {
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        department: user.department,
        academicYear: user.academicYear,
        semester: user.semester,
        permissions: user.permissions,
        allowedSubjects: user.allowedSubjects
      }
    });

    return res.status(200).json({
      success: true,
      message: `Updated account for ${user.email}`,
      user: user.toJSON()
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to update user', details: error.message });
  }
};

// Admin: Update user status (active / inactive / suspended)
export const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const rawStatus = req.body.status;
    const nextStatus = rawStatus === 'disabled' ? 'inactive' : rawStatus;

    if (!['active', 'inactive', 'suspended'].includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        error: "Invalid status. Must be 'active', 'inactive', or 'suspended'."
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const permCheck = canManageTarget(req.user, user);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    if (String(user._id) === String(req.user._id || req.user.id) || user.firebaseUid === req.user.uid) {
      return res.status(400).json({
        success: false,
        error: 'Administrators cannot deactivate or suspend their own account.'
      });
    }

    if (nextStatus !== 'active' && (await isLastActiveSuperAdmin(user))) {
      return res.status(400).json({
        success: false,
        error: 'Cannot suspend or deactivate the last active Super Admin account.'
      });
    }

    const previousStatus = user.accountStatus || user.status;
    user.accountStatus = nextStatus;
    user.isActive = nextStatus === 'active';
    user.status = nextStatus === 'active' ? 'active' : 'disabled';
    if (nextStatus !== 'active') {
      user.sessionVersion = (user.sessionVersion || 1) + 1;
    }
    await user.save();
    await syncUserRedis(user, { invalidateOnly: nextStatus !== 'active' });
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'UPDATE_STATUS',
      previousValues: { accountStatus: previousStatus },
      updatedValues: { accountStatus: nextStatus }
    });

    if (isFirebaseReady() && process.env.FIREBASE_SERVICE_ACCOUNT && user.firebaseUid) {
      try {
        await admin.auth().updateUser(user.firebaseUid, { disabled: nextStatus !== 'active' });
      } catch { }
    }

    return res.status(200).json({
      success: true,
      message: `User ${user.email} status updated to ${nextStatus}`,
      user: user.toJSON()
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to update user status',
      details: error.message
    });
  }
};

// Admin: Reset user password -> short-lived temp password, mustChangePassword=true, revoke all sessions
export const resetUserPassword = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    const permCheck = canManageTarget(req.user, user);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    const tempPassword = getConfiguredTempPassword(req.body?.temporaryPassword || req.body?.password);
    const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS);

    let fbSync = { syncStatus: user.syncStatus || 'mongodb_only', syncError: '' };
    try {
      fbSync = await syncPasswordToFirebase(user.firebaseUid, tempPassword, { revokeTokens: true });
    } catch (fbErr) {
      return res.status(502).json({
        success: false,
        error: `Firebase password reset synchronization failed: ${fbErr.message}`
      });
    }

    user.password = tempPassword;
    user.mustChangePassword = true;
    user.isDefaultPassword = true;
    user.passwordResetAt = new Date();
    user.resetBy = req.user?.email || req.user?.uid || 'admin';
    user.temporaryPasswordExpiresAt = expiresAt;
    user.syncStatus = fbSync.syncStatus;
    user.syncError = fbSync.syncError || '';
    user.lastSyncedAt = new Date();
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    await user.save();

    await syncUserRedis(user, { invalidateOnly: true });
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'RESET_PASSWORD',
      updatedValues: { mustChangePassword: true, passwordResetAt: user.passwordResetAt }
    });

    return res.status(200).json({
      success: true,
      message: `Temporary password generated for ${user.email}. Existing sessions revoked.`,
      temporaryPassword: tempPassword,
      temporaryPasswordExpiresAt: expiresAt,
      user: user.toJSON()
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to reset password', details: error.message });
  }
};

// Admin: Force password change on next request/login
export const forcePasswordChange = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    const permCheck = canManageTarget(req.user, user);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    user.mustChangePassword = true;
    user.isDefaultPassword = true;
    user.sessionVersion = (user.sessionVersion || 1) + 1;
    await user.save();

    await syncUserRedis(user, { invalidateOnly: true });
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'FORCE_PASSWORD_CHANGE',
      updatedValues: { mustChangePassword: true }
    });

    return res.status(200).json({
      success: true,
      message: `${user.email} must change password and re-authenticate.`,
      user: user.toJSON()
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to force password change', details: error.message });
  }
};

// Admin: Force logout from all devices
export const forceLogoutUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    const permCheck = canManageTarget(req.user, user);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    user.sessionVersion = (user.sessionVersion || 1) + 1;
    await user.save();

    await syncUserRedis(user, { invalidateOnly: true });
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'FORCE_LOGOUT',
      updatedValues: { sessionVersion: user.sessionVersion }
    });

    return res.status(200).json({
      success: true,
      message: `All active sessions revoked for ${user.email}.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to force logout user', details: error.message });
  }
};

// Admin: Delete user
export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: 'User not found'
      });
    }

    const permCheck = canManageTarget(req.user, user);
    if (!permCheck.allowed) {
      return res.status(403).json({ success: false, error: permCheck.error });
    }

    if (String(user._id) === String(req.user._id || req.user.id) || user.firebaseUid === req.user.uid) {
      return res.status(400).json({
        success: false,
        error: 'Cannot delete your own admin account.'
      });
    }

    if (await isLastActiveSuperAdmin(user)) {
      return res.status(400).json({
        success: false,
        error: 'Cannot delete the last active Super Admin account.'
      });
    }

    if (isFirebaseReady() && process.env.FIREBASE_SERVICE_ACCOUNT && user.firebaseUid) {
      try {
        await admin.auth().deleteUser(user.firebaseUid);
      } catch (fbErr) {
        console.warn(`[Firebase Admin] Could not delete Firebase Auth user: ${fbErr.message}`);
      }
    }

    await User.findByIdAndDelete(id);
    await syncUserRedis(user, { invalidateOnly: true });
    await recordAdminAudit(req, {
      targetUser: user,
      action: 'DELETE_USER',
      previousValues: { email: user.email, role: user.role, userId: user.userId }
    });

    return res.status(200).json({
      success: true,
      message: `User ${user.email} permanently removed.`
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete user',
      details: error.message
    });
  }
};

// Admin: Bulk user actions (activate, suspend, deactivate, force_logout, force_password_change, delete)
export const bulkUserAction = async (req, res) => {
  try {
    const { userIds, action } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0 || !action) {
      return res.status(400).json({ success: false, error: 'userIds array and action are required.' });
    }

    const allowedActions = ['activate', 'suspend', 'deactivate', 'force_logout', 'force_password_change', 'assign_subjects', 'assign_batch', 'delete'];
    if (!allowedActions.includes(action)) {
      return res.status(400).json({ success: false, error: 'Unsupported bulk action.' });
    }

    const targetQuery = { _id: { $in: userIds } };
    if (req.user?.role !== 'super_admin') {
      targetQuery.collegeId = req.user?.collegeId || 'COLLEGE_001';
    }
    const targets = await User.find(targetQuery);
    const selfId = String(req.user._id || req.user.id || '');
    let processed = 0;
    const skipped = [];

    for (const target of targets) {
      if (String(target._id) === selfId) {
        skipped.push({ id: target._id, reason: 'Cannot modify own account' });
        continue;
      }
      const permCheck = canManageTarget(req.user, target);
      if (!permCheck.allowed) {
        skipped.push({ id: target._id, reason: permCheck.error });
        continue;
      }
      if (['suspend', 'deactivate', 'delete'].includes(action) && (await isLastActiveSuperAdmin(target))) {
        skipped.push({ id: target._id, reason: 'Cannot modify last active Super Admin' });
        continue;
      }

      if (action === 'delete') {
        await User.findByIdAndDelete(target._id);
        await syncUserRedis(target, { invalidateOnly: true });
      } else {
        if (action === 'activate') {
          target.accountStatus = 'active';
          target.isActive = true;
          target.status = 'active';
        } else if (action === 'suspend') {
          target.accountStatus = 'suspended';
          target.isActive = false;
          target.status = 'disabled';
          target.sessionVersion = (target.sessionVersion || 1) + 1;
        } else if (action === 'deactivate') {
          target.accountStatus = 'inactive';
          target.isActive = false;
          target.status = 'disabled';
          target.sessionVersion = (target.sessionVersion || 1) + 1;
        } else if (action === 'force_logout') {
          target.sessionVersion = (target.sessionVersion || 1) + 1;
        } else if (action === 'force_password_change') {
          target.mustChangePassword = true;
          target.isDefaultPassword = true;
          target.sessionVersion = (target.sessionVersion || 1) + 1;
        } else if (action === 'assign_subjects' && Array.isArray(req.body.allowedSubjects)) {
          target.allowedSubjects = req.body.allowedSubjects.map((s) => String(s).trim()).filter(Boolean);
        } else if (action === 'assign_batch' && req.body.batch !== undefined) {
          const b = String(req.body.batch).trim();
          if (target.role === 'faculty') {
            target.assignedBatches = b ? Array.from(new Set([...(target.assignedBatches || []), b])) : [];
          } else {
            target.batch = b;
          }
        }
        await target.save();
        await syncUserRedis(target, { invalidateOnly: action !== 'activate' });
      }
      processed++;
    }

    await recordAdminAudit(req, {
      action: `BULK_${action.toUpperCase()}`,
      updatedValues: { processed, skippedCount: skipped.length }
    });

    return res.status(200).json({
      success: true,
      processed,
      skipped
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Bulk action failed', details: error.message });
  }
};

// Admin: List audit logs
export const listAuditLogs = async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const logs = await AdminAuditLog.find({}).sort({ createdAt: -1 }).limit(limit).lean();
    return res.status(200).json({ success: true, logs });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load audit logs', details: error.message });
  }
};

// Admin: Export authorized user directory as CSV (no secrets)
export const exportUsersCsv = async (req, res) => {
  try {
    const exportFilter = req.user?.role === 'super_admin'
      ? {}
      : { collegeId: req.user?.collegeId || 'COLLEGE_001' };
    const users = await User.find(exportFilter).sort({ createdAt: -1 }).lean();
    const header = 'userId,name,username,email,role,enrollmentNumber,facultyId,nursingProgram,department,batch,academicYear,semester,accountStatus,mustChangePassword,syncStatus,lastLoginAt,createdAt';
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = users.map((u) =>
      [
        u.userId || u._id,
        u.name,
        u.username || '',
        u.email,
        u.role,
        u.enrollmentNumber || '',
        u.facultyId || '',
        u.nursingProgram || '',
        u.department || '',
        u.batch || '',
        u.academicYear || '',
        u.semester || '',
        u.accountStatus || u.status || 'active',
        Boolean(u.mustChangePassword || u.isDefaultPassword),
        u.syncStatus || 'synced',
        u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : '',
        u.createdAt ? new Date(u.createdAt).toISOString() : ''
      ]
        .map(esc)
        .join(',')
    );
    await recordAdminAudit(req, { action: 'EXPORT_USERS', updatedValues: { count: users.length } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="medpulse_users.csv"');
    return res.status(200).send([header, ...rows].join('\n'));
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to export users', details: error.message });
  }
};

// Admin: Bulk import students & faculty from CSV with row-level validation & batch processing
export const bulkImportUsers = async (req, res) => {
  try {
    const { csvContent, users: userList } = req.body;
    let parsedRows = [];

    if (userList && Array.isArray(userList)) {
      parsedRows = userList;
    } else if (csvContent && typeof csvContent === 'string') {
      const lines = csvContent
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length === 0) {
        return res.status(400).json({ success: false, error: 'CSV content is empty.' });
      }

      // Check for header
      const firstLine = lines[0].toLowerCase();
      let startIndex = 0;
      let headerMap = { name: 0, email: 1, role: 2, password: 3, collegeid: 4 };

      if (firstLine.includes('email') || firstLine.includes('name')) {
        startIndex = 1;
        const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
        headerMap = {
          name: headers.indexOf('name') !== -1 ? headers.indexOf('name') : 0,
          email: headers.indexOf('email') !== -1 ? headers.indexOf('email') : 1,
          role: headers.indexOf('role') !== -1 ? headers.indexOf('role') : 2,
          password: headers.indexOf('password') !== -1 ? headers.indexOf('password') : 3,
          collegeid: headers.indexOf('collegeid') !== -1 ? headers.indexOf('collegeid') : 4
        };
      }

      for (let i = startIndex; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
        if (cols.length >= 2) {
          parsedRows.push({
            rowNumber: i + 1,
            name: cols[headerMap.name] || '',
            email: cols[headerMap.email] || '',
            role: cols[headerMap.role] || 'student',
            password: cols[headerMap.password] || DEFAULT_TEMP_PASSWORD,
            collegeId: cols[headerMap.collegeid] || 'COLLEGE_001'
          });
        }
      }
    } else {
      return res.status(400).json({
        success: false,
        error: 'Either csvContent (CSV string) or users (array of objects) must be provided in request body.'
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const errors = [];
    const validRows = [];
    const seenEmailsInFile = new Set();

    for (let idx = 0; idx < parsedRows.length; idx++) {
      const row = parsedRows[idx];
      const rowNum = row.rowNumber || idx + 1;

      // Validation 1: Required Name & Email
      if (!row.name || !row.email) {
        errors.push({
          row: rowNum,
          email: row.email || 'N/A',
          reason: 'Missing required field: name and email are mandatory.'
        });
        continue;
      }

      const normalizedEmail = row.email.toLowerCase().trim();

      // Validation 2: Email format
      if (!emailRegex.test(normalizedEmail)) {
        errors.push({
          row: rowNum,
          email: normalizedEmail,
          reason: `Invalid email address format: "${row.email}"`
        });
        continue;
      }

      // Check duplicates within the file itself
      if (seenEmailsInFile.has(normalizedEmail)) {
        errors.push({
          row: rowNum,
          email: normalizedEmail,
          reason: `Duplicate email "${normalizedEmail}" in import list.`
        });
        continue;
      }
      seenEmailsInFile.add(normalizedEmail);

      // Validation 3: Role validity
      const normalizedRole = (row.role || 'student').toLowerCase().trim();
      if (!['student', 'faculty', 'admin'].includes(normalizedRole)) {
        errors.push({
          row: rowNum,
          email: normalizedEmail,
          reason: `Invalid role "${row.role}". Must be one of: student, faculty, admin.`
        });
        continue;
      }

      // Validation 4: Password length (default to Srm@123 if omitted)
      const password = row.password || DEFAULT_TEMP_PASSWORD;
      if (password.length < 6) {
        errors.push({
          row: rowNum,
          email: normalizedEmail,
          reason: 'Password must be at least 6 characters long.'
        });
        continue;
      }

      validRows.push({
        rowNum,
        name: row.name.trim(),
        email: normalizedEmail,
        role: normalizedRole,
        password,
        collegeId: row.collegeId || 'COLLEGE_001'
      });
    }

    // Single Batch Query to check existing users in Database (O(1) roundtrip)
    const isDbConnected = mongoose.connection && mongoose.connection.readyState === 1;
    const existingEmailsSet = new Set();

    if (isDbConnected && validRows.length > 0) {
      const candidateEmails = validRows.map((r) => r.email);
      const existingUsers = await User.find({ email: { $in: candidateEmails } }, 'email').lean();
      existingUsers.forEach((u) => existingEmailsSet.add(u.email.toLowerCase()));
    }

    const rowsToInsert = [];
    for (const row of validRows) {
      if (existingEmailsSet.has(row.email)) {
        errors.push({
          row: row.rowNum,
          email: row.email,
          reason: `User with email "${row.email}" already exists in database.`
        });
      } else {
        rowsToInsert.push(row);
      }
    }

    const documentsToCreate = [];
    const createdFirebaseUids = new Map();

    for (let i = 0; i < rowsToInsert.length; i++) {
      const row = rowsToInsert[i];
      let firebaseUid = `uid_import_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`;
      let syncStatus = 'mongodb_only';
      let syncError = '';

      try {
        const fbProv = await provisionFirebaseAccount({
          email: row.email,
          password: row.password,
          displayName: row.name,
          role: row.role
        });
        firebaseUid = fbProv.firebaseUid;
        syncStatus = fbProv.syncStatus;
        syncError = fbProv.syncError;
        if (fbProv.createdInFirebase) {
          createdFirebaseUids.set(row.email, firebaseUid);
        }
      } catch (fbErr) {
        syncStatus = 'failed';
        syncError = fbErr.message;
        console.warn(`[Firebase Admin Import Warn]: ${row.email} - ${fbErr.message}`);
      }

      documentsToCreate.push({
        firebaseUid,
        name: row.name,
        username: row.email.split('@')[0].toLowerCase(),
        email: row.email,
        password: await bcrypt.hash(row.password, 10),
        role: row.role,
        collegeId: row.collegeId,
        accountStatus: 'active',
        status: 'active',
        isActive: true,
        mustChangePassword: true,
        isDefaultPassword: true,
        temporaryPasswordExpiresAt: new Date(Date.now() + TEMP_PASSWORD_TTL_MS),
        syncStatus,
        syncError,
        lastSyncedAt: new Date(),
        sessionVersion: 1,
        createdBy: req.user?.uid || 'admin_csv_import'
      });
    }

    let importedUsers = [];
    if (isDbConnected && documentsToCreate.length > 0) {
      try {
        const createdDocs = await User.insertMany(documentsToCreate, { ordered: false });
        importedUsers = createdDocs.map((u) => ({
          _id: u._id,
          name: u.name,
          email: u.email,
          role: u.role,
          collegeId: u.collegeId,
          status: u.status
        }));
      } catch (insertErr) {
        console.error('[Bulk Insert Warning]:', insertErr.message);
        const insertedEmails = new Set((insertErr.insertedDocs || []).map((u) => u.email));
        for (const [email, fbUid] of createdFirebaseUids.entries()) {
          if (!insertedEmails.has(email)) {
            await rollbackFirebaseAccount(fbUid);
          }
        }
        if (insertErr.insertedDocs && insertErr.insertedDocs.length > 0) {
          importedUsers = insertErr.insertedDocs.map((u) => ({
            _id: u._id,
            name: u.name,
            email: u.email,
            role: u.role,
            collegeId: u.collegeId,
            status: u.status
          }));
        }
      }
    } else {
      importedUsers = documentsToCreate.map((d, idx) => ({
        _id: `mock_${Date.now()}_${idx}`,
        name: d.name,
        email: d.email,
        role: d.role,
        collegeId: d.collegeId,
        status: d.status
      }));
    }

    if (importedUsers.length > 0) {
      await deleteCached('admin_users:list:default');
      await recordAdminAudit(req, {
        action: 'BULK_IMPORT_USERS',
        updatedValues: { importedCount: importedUsers.length, failedCount: errors.length }
      });
    }

    return res.status(200).json({
      success: true,
      totalRows: parsedRows.length,
      importedCount: importedUsers.length,
      failedCount: errors.length,
      errors,
      importedUsers
    });
  } catch (error) {
    console.error('[Bulk Import Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to process bulk user import',
      details: error.message
    });
  }
};

// Admin: Intelligent Autofill & Duplicate Check Preview
export const autofillUserPreview = async (req, res) => {
  try {
    const rawEmail = String(req.body?.email || '').toLowerCase().trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail);
    if (!emailValid) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const suggestedName = suggestNameFromEmail(rawEmail);
    const suggestedUsername = await generateUniqueUsername(rawEmail);
    const initials = generateAvatarInitials(suggestedName, rawEmail);

    const existingMongo = await User.findOne({ email: rawEmail }).select('_id email role userId').lean().catch(() => null);
    let duplicateInFirebase = false;
    if (isFirebaseAdminConfigured()) {
      try {
        await admin.auth().getUserByEmail(rawEmail);
        duplicateInFirebase = true;
      } catch {
        duplicateInFirebase = false;
      }
    }

    return res.status(200).json({
      success: true,
      preview: {
        normalizedEmail: rawEmail,
        suggestedName,
        suggestedUsername,
        initials,
        duplicateInMongo: Boolean(existingMongo),
        duplicateInFirebase
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Autofill preview failed', details: error.message });
  }
};

// Admin: Smart Bulk Import Preview (CSV & XLSX, auto-column mapping, editable preview)
export const bulkImportPreview = async (req, res) => {
  try {
    const { csvContent, fileBase64, filename = '' } = req.body || {};
    let rawRows = [];
    if (fileBase64 && String(filename).toLowerCase().endsWith('.xlsx')) {
      rawRows = parseXlsxRows(Buffer.from(String(fileBase64), 'base64'));
    } else if (csvContent) {
      rawRows = parseCsvRows(csvContent);
    } else {
      return res.status(400).json({ success: false, error: 'Provide csvContent or base64 XLSX file.' });
    }

    if (rawRows.length === 0) {
      return res.status(400).json({ success: false, error: 'Spreadsheet is empty.' });
    }

    const firstRowText = rawRows[0].join(' ').toLowerCase();
    const hasHeader = firstRowText.includes('email') || firstRowText.includes('name');
    const columnMapping = hasHeader ? mapSpreadsheetColumns(rawRows[0]) : { name: 0, email: 1, role: 2, password: 3, collegeId: 4 };
    const dataRows = hasHeader ? rawRows.slice(1) : rawRows;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const seenEmails = new Set();
    const seenUsernames = new Set();
    const candidateEmails = dataRows
      .map((r) => String(r[columnMapping.email] || '').toLowerCase().trim())
      .filter(Boolean);

    const existingDbUsers = mongoose.connection.readyState === 1 && candidateEmails.length > 0
      ? await User.find({ email: { $in: candidateEmails } }).select('email').lean()
      : [];
    const existingEmailSet = new Set(existingDbUsers.map((u) => u.email.toLowerCase()));

    const previewRows = [];
    for (let i = 0; i < dataRows.length; i++) {
      const cols = dataRows[i];
      const email = String(cols[columnMapping.email] || '').toLowerCase().trim();
      const rawName = columnMapping.name !== undefined ? String(cols[columnMapping.name] || '').trim() : '';
      const name = rawName || suggestNameFromEmail(email);
      const role = String((columnMapping.role !== undefined ? cols[columnMapping.role] : 'student') || 'student').toLowerCase().trim();
      const rawUser = columnMapping.username !== undefined ? String(cols[columnMapping.username] || '').trim() : '';
      const username = rawUser ? rawUser.toLowerCase() : await generateUniqueUsername(email || name, seenUsernames);
      seenUsernames.add(username);

      const errors = [];
      if (!email || !emailRegex.test(email)) errors.push('Invalid or missing email');
      if (!name) errors.push('Missing full name');
      if (!['student', 'faculty', 'admin'].includes(role)) errors.push(`Invalid role "${role}"`);
      if (email && seenEmails.has(email)) errors.push('Duplicate email in file');
      if (email && existingEmailSet.has(email)) errors.push('Already exists in MongoDB');
      if (email) seenEmails.add(email);

      previewRows.push({
        rowNumber: i + (hasHeader ? 2 : 1),
        name,
        email,
        username,
        role: ['student', 'faculty', 'admin'].includes(role) ? role : 'student',
        enrollmentNumber: columnMapping.enrollmentNumber !== undefined ? String(cols[columnMapping.enrollmentNumber] || '').trim() : '',
        nursingProgram: columnMapping.nursingProgram !== undefined ? String(cols[columnMapping.nursingProgram] || '').trim() : '',
        academicYear: columnMapping.academicYear !== undefined ? String(cols[columnMapping.academicYear] || '').trim() : '',
        semester: columnMapping.semester !== undefined ? String(cols[columnMapping.semester] || '').trim() : '',
        batch: columnMapping.batch !== undefined ? String(cols[columnMapping.batch] || '').trim() : '',
        facultyId: columnMapping.facultyId !== undefined ? String(cols[columnMapping.facultyId] || '').trim() : '',
        designation: columnMapping.designation !== undefined ? String(cols[columnMapping.designation] || '').trim() : '',
        department: columnMapping.department !== undefined ? String(cols[columnMapping.department] || '').trim() : '',
        collegeId: columnMapping.collegeId !== undefined ? String(cols[columnMapping.collegeId] || '').trim() : 'COLLEGE_001',
        nameSuggested: !rawName && Boolean(name),
        valid: errors.length === 0,
        errors
      });
    }

    return res.status(200).json({
      success: true,
      columnMapping,
      totalRows: previewRows.length,
      validCount: previewRows.filter((r) => r.valid).length,
      errorCount: previewRows.filter((r) => !r.valid).length,
      rows: previewRows
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to parse import preview', details: error.message });
  }
};

// Admin: Reconcile users across Firebase Auth, MongoDB, and Redis (dry-run by default)
export const runUserReconciliation = async (req, res) => {
  try {
    const applyFixes = req.method === 'POST' && Boolean(req.body?.applyFixes);
    const report = await reconcileUsers({ applyFixes });
    await recordAdminAudit(req, {
      action: applyFixes ? 'USER_RECONCILE_APPLY' : 'USER_RECONCILE_DRY_RUN',
      updatedValues: {
        mongoUsers: report.totals.mongoUsers,
        firebaseUsers: report.totals.firebaseUsers,
        fixesAppliedCount: report.fixesApplied.length
      }
    });
    return res.status(200).json({ success: true, report });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to run user reconciliation',
      details: error.message
    });
  }
};
