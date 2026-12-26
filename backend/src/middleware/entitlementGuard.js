import mongoose from 'mongoose';
import { Institution, PLAN_ENTITLEMENTS, resolveEntitlements } from '../models/Institution.js';
import { getOrSetCache, deleteCached } from '../services/redisCacheService.js';

const ENTITLEMENT_CACHE_PREFIX = 'institution_entitlements:';

export const invalidateInstitutionCache = async (institutionId) => {
  if (!institutionId) return;
  await deleteCached(`${ENTITLEMENT_CACHE_PREFIX}${institutionId}`);
};

export const getInstitutionContext = async (institutionId) => {
  const instId = String(institutionId || 'COLLEGE_001').trim() || 'COLLEGE_001';

  if (mongoose.connection.readyState !== 1) {
    return {
      institutionId: instId,
      status: 'active',
      plan: 'clinical',
      entitlements: { ...PLAN_ENTITLEMENTS.clinical }
    };
  }

  return getOrSetCache(
    `${ENTITLEMENT_CACHE_PREFIX}${instId}`,
    async () => {
      const doc = await Institution.findOne({ institutionId: instId }).lean();
      if (!doc) {
        return {
          institutionId: instId,
          status: 'active',
          plan: 'clinical',
          entitlements: { ...PLAN_ENTITLEMENTS.clinical }
        };
      }
      return {
        institutionId: doc.institutionId,
        status: doc.status || 'active',
        plan: doc.plan || 'clinical',
        entitlements: resolveEntitlements(doc)
      };
    },
    60
  );
};

/**
 * Server-side subscription entitlement & active-tenant enforcement middleware.
 * Super admins bypass subscription feature gates for platform administration.
 */
export const requireEntitlement = (featureKey) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
      }
      if (req.user.role === 'super_admin') {
        return next();
      }
      // Anonymous local-dev Nova sessions do not belong to a provisioned institution
      if (String(req.user.uid || '').startsWith('anon_')) {
        return next();
      }

      const instId = req.user.collegeId || 'COLLEGE_001';
      const ctx = await getInstitutionContext(instId);

      if (ctx.status === 'suspended') {
        return res.status(403).json({
          success: false,
          error: `Institution '${instId}' is currently suspended. Contact platform administration.`
        });
      }

      if (featureKey && ctx.entitlements?.[featureKey] === false) {
        return res.status(403).json({
          success: false,
          error: `Feature '${featureKey}' is not enabled on institution '${instId}' (${ctx.plan} plan).`
        });
      }

      req.institutionContext = ctx;
      return next();
    } catch (error) {
      return res.status(500).json({
        success: false,
        error: 'Failed to verify institutional entitlement.',
        details: error.message
      });
    }
  };
};
