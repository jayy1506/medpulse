import mongoose from 'mongoose';
import { hasPermission } from '../config/rbacMatrix.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';

const recordDeniedAccess = (req, reason) => {
  if (mongoose.connection.readyState !== 1) return;
  AdminAuditLog.create({
    actorId: String(req.user?.uid || req.user?._id || 'anonymous'),
    actorEmail: req.user?.email || '',
    actorRole: req.user?.role || 'unknown',
    action: 'rbac_access_denied',
    details: {
      method: req.method,
      path: req.originalUrl || req.url,
      reason
    }
  }).catch(() => {});
};

export const requireRole = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: User authentication required.'
      });
    }

    const userRole = req.user.role || 'student';
    const isSuperAdminOnAdminRoute = userRole === 'super_admin' && allowedRoles.includes('admin');
    const isHodOnFacultyRoute = userRole === 'hod' && allowedRoles.includes('faculty');
    const isPrincipalOnOversightRoute =
      userRole === 'principal' &&
      (allowedRoles.includes('hod') || allowedRoles.includes('faculty'));

    if (
      !allowedRoles.includes(userRole) &&
      !isSuperAdminOnAdminRoute &&
      !isHodOnFacultyRoute &&
      !isPrincipalOnOversightRoute
    ) {
      const reason = `Role '${userRole}' not in [${allowedRoles.join(', ')}]`;
      recordDeniedAccess(req, reason);
      return res.status(403).json({
        success: false,
        error: `Forbidden: Access restricted to roles [${allowedRoles.join(', ')}]. Your current role is '${userRole}'.`
      });
    }

    next();
  };
};

export const requirePermission = (permissionKey) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: User authentication required.'
      });
    }

    const userRole = req.user.role || 'student';
    if (!hasPermission(userRole, permissionKey, req.user.permissions)) {
      const reason = `Missing permission '${permissionKey}' for role '${userRole}'`;
      recordDeniedAccess(req, reason);
      return res.status(403).json({
        success: false,
        error: `Forbidden: Permission '${permissionKey}' is required for this action.`
      });
    }

    next();
  };
};
