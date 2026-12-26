import express from 'express';
import {
  createUser,
  listUsers,
  getUserProfileDetails,
  updateUser,
  updateUserStatus,
  resetUserPassword,
  forcePasswordChange,
  forceLogoutUser,
  deleteUser,
  bulkUserAction,
  listAuditLogs,
  exportUsersCsv,
  getCurrentUserProfile,
  bulkImportUsers,
  runUserReconciliation,
  autofillUserPreview,
  bulkImportPreview
} from '../controllers/userController.js';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole, requirePermission } from '../middleware/roleGuard.js';
import { ALL_ROLES, ROLE_PERMISSIONS } from '../config/rbacMatrix.js';
import { validateBody } from '../middleware/validate.js';
import { createUserSchema, updateUserStatusSchema } from '../schemas/index.js';

const router = express.Router();

// All user routes require authenticated token
router.use(verifyFirebaseToken);

// Get authenticated user's own profile
router.get('/me', getCurrentUserProfile);

// Role-Permission Matrix reference
router.get('/rbac-matrix', requirePermission('users:read'), (req, res) => {
  return res.status(200).json({ success: true, roles: ALL_ROLES, matrix: ROLE_PERMISSIONS });
});

// Institutional oversight (admin, super_admin, principal, hod)
router.get('/audit-logs', requirePermission('audit:read'), listAuditLogs);
router.get('/reconcile', requireRole(['admin']), runUserReconciliation);
router.post('/reconcile', requireRole(['admin']), runUserReconciliation);
router.post('/autofill-preview', requireRole(['admin']), autofillUserPreview);
router.post('/bulk-import/preview', requireRole(['admin']), bulkImportPreview);
router.get('/export', requireRole(['admin']), exportUsersCsv);
router.post('/bulk-import', requireRole(['admin']), bulkImportUsers);
router.post('/bulk-action', requireRole(['admin']), bulkUserAction);
router.post('/', requireRole(['admin']), validateBody(createUserSchema), createUser);
router.get('/', requirePermission('users:read'), listUsers);
router.get('/:id/profile', requirePermission('users:read'), getUserProfileDetails);
router.put('/:id', requireRole(['admin']), updateUser);
router.patch('/:id/status', requireRole(['admin']), validateBody(updateUserStatusSchema), updateUserStatus);
router.post('/:id/reset-password', requireRole(['admin']), resetUserPassword);
router.post('/:id/force-password-change', requireRole(['admin']), forcePasswordChange);
router.post('/:id/force-logout', requireRole(['admin']), forceLogoutUser);
router.delete('/:id', requireRole(['admin']), deleteUser);

export default router;
