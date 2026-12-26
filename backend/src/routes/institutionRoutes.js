import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { invalidateInstitutionCache } from '../middleware/entitlementGuard.js';
import { Institution, PLAN_ENTITLEMENTS, resolveEntitlements } from '../models/Institution.js';
import { User } from '../models/User.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { deleteCached } from '../services/redisCacheService.js';

const router = express.Router();
router.use(verifyFirebaseToken);

router.get('/current', async (req, res) => {
  try {
    const instId = req.user.collegeId || 'COLLEGE_001';
    let doc = await Institution.findOne({ institutionId: instId }).lean();
    if (!doc) {
      doc = await Institution.create({
        institutionId: instId,
        name: 'MedPulse Nursing Institution',
        plan: 'clinical',
        entitlements: PLAN_ENTITLEMENTS.clinical
      });
    }
    return res.status(200).json({
      success: true,
      institution: {
        ...doc,
        entitlements: resolveEntitlements(doc)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load institution settings', details: error.message });
  }
});

router.get('/', requireRole(['admin']), async (req, res) => {
  try {
    const filter = req.user.role === 'super_admin' ? {} : { institutionId: req.user.collegeId || 'COLLEGE_001' };
    const institutions = await Institution.find(filter).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, institutions });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to list institutions', details: error.message });
  }
});

const createInstitutionHandler = async (req, res) => {
  try {
    const {
      institutionId,
      name,
      plan = 'clinical',
      programs,
      departments,
      batches,
      semesters,
      branding,
      poweredByGyaanLab
    } = req.body || {};

    if (!institutionId || !name) {
      return res.status(400).json({ success: false, error: 'institutionId and name are required.' });
    }

    const normalizedId = String(institutionId).trim();
    const existing = await Institution.findOne({ institutionId: normalizedId }).lean();
    if (existing) {
      return res.status(409).json({ success: false, error: `Institution '${normalizedId}' already exists.` });
    }

    const resolvedPlan = PLAN_ENTITLEMENTS[plan] ? plan : 'clinical';
    const created = await Institution.create({
      institutionId: normalizedId,
      name: String(name).trim(),
      plan: resolvedPlan,
      entitlements: PLAN_ENTITLEMENTS[resolvedPlan],
      ...(Array.isArray(programs) && programs.length > 0 ? { programs } : {}),
      ...(Array.isArray(departments) && departments.length > 0 ? { departments } : {}),
      ...(Array.isArray(batches) && batches.length > 0 ? { batches } : {}),
      ...(Array.isArray(semesters) && semesters.length > 0 ? { semesters } : {}),
      ...(branding && typeof branding === 'object' ? { branding } : {}),
      ...(typeof poweredByGyaanLab === 'boolean' ? { poweredByGyaanLab } : {})
    });

    await AdminAuditLog.create({
      actorId: String(req.user.uid || req.user._id || 'super_admin'),
      actorEmail: req.user.email || '',
      actorRole: req.user.role,
      action: 'institution_onboarded',
      details: { institutionId: normalizedId, plan: resolvedPlan }
    });

    return res.status(201).json({ success: true, institution: created });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to create institution', details: error.message });
  }
};

router.post('/', requireRole(['super_admin']), createInstitutionHandler);
router.post('/onboard', requireRole(['super_admin']), createInstitutionHandler);

/**
 * Safely migrate existing users into a target institution without data loss.
 * Supports dryRun=true preview and scopes by fromCollegeId, emails, or userIds.
 */
router.post('/:institutionId/migrate-users', requireRole(['super_admin']), async (req, res) => {
  try {
    const { institutionId } = req.params;
    const { fromCollegeId, emails, userIds, dryRun = true } = req.body || {};

    const targetInst = await Institution.findOne({ institutionId }).lean();
    if (!targetInst) {
      return res.status(404).json({ success: false, error: `Target institution '${institutionId}' not found.` });
    }

    const query = {};
    if (Array.isArray(userIds) && userIds.length > 0) {
      query._id = { $in: userIds };
    } else if (Array.isArray(emails) && emails.length > 0) {
      query.email = { $in: emails.map((e) => String(e).toLowerCase().trim()) };
    } else if (fromCollegeId) {
      query.collegeId = String(fromCollegeId).trim();
    } else {
      return res.status(400).json({
        success: false,
        error: 'Provide fromCollegeId, emails, or userIds to scope user migration.'
      });
    }

    const matchedUsers = await User.find(query)
      .select('_id name email role collegeId')
      .lean();

    if (dryRun) {
      return res.status(200).json({
        success: true,
        dryRun: true,
        targetInstitutionId: institutionId,
        matchedCount: matchedUsers.length,
        preview: matchedUsers.slice(0, 50)
      });
    }

    const result = await User.updateMany(query, { $set: { collegeId: institutionId } });

    await Promise.all([
      deleteCached('admin_users:list:default'),
      deleteCached(`admin_users:list:${institutionId}:default`),
      deleteCached('admin_users:list:all:default'),
      deleteCached(`competency_cohort:${institutionId}:summary`),
      deleteCached('competency_cohort:all:summary'),
      deleteCached(`institutional_impact:${institutionId}:summary`),
      deleteCached('institutional_impact:all:summary'),
      invalidateInstitutionCache(institutionId),
      ...(fromCollegeId
        ? [
          deleteCached(`admin_users:list:${fromCollegeId}:default`),
          deleteCached(`competency_cohort:${fromCollegeId}:summary`),
          deleteCached(`institutional_impact:${fromCollegeId}:summary`),
          invalidateInstitutionCache(fromCollegeId)
        ]
        : [])
    ]);

    await AdminAuditLog.create({
      actorId: String(req.user.uid || req.user._id || 'super_admin'),
      actorEmail: req.user.email || '',
      actorRole: req.user.role,
      action: 'institution_users_migrated',
      details: {
        targetInstitutionId: institutionId,
        fromCollegeId: fromCollegeId || null,
        matchedCount: matchedUsers.length,
        modifiedCount: result.modifiedCount || 0
      }
    });

    return res.status(200).json({
      success: true,
      dryRun: false,
      targetInstitutionId: institutionId,
      matchedCount: matchedUsers.length,
      modifiedCount: result.modifiedCount || 0
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to migrate users', details: error.message });
  }
});

router.patch('/:institutionId', requireRole(['admin']), async (req, res) => {
  try {
    const { institutionId } = req.params;
    if (req.user.role !== 'super_admin' && institutionId !== (req.user.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution update denied.' });
    }
    const doc = await Institution.findOne({ institutionId });
    if (!doc) {
      return res.status(404).json({ success: false, error: 'Institution not found.' });
    }
    const {
      name,
      plan,
      entitlements,
      programs,
      departments,
      batches,
      semesters,
      branding,
      status,
      poweredByGyaanLab
    } = req.body || {};

    if (name) doc.name = String(name).trim();
    if (plan && PLAN_ENTITLEMENTS[plan] && req.user.role === 'super_admin') {
      doc.plan = plan;
      doc.entitlements = { ...PLAN_ENTITLEMENTS[plan], ...(entitlements || {}) };
    } else if (entitlements && typeof entitlements === 'object' && req.user.role === 'super_admin') {
      doc.entitlements = { ...doc.entitlements, ...entitlements };
    }
    if (status && ['active', 'suspended'].includes(status) && req.user.role === 'super_admin') {
      doc.status = status;
    }
    if (Array.isArray(programs)) doc.programs = programs;
    if (Array.isArray(departments)) doc.departments = departments;
    if (Array.isArray(batches)) doc.batches = batches;
    if (Array.isArray(semesters)) doc.semesters = semesters;
    if (branding && typeof branding === 'object') {
      const effectiveEntitlements = resolveEntitlements(doc);
      if (req.user.role === 'super_admin' || effectiveEntitlements.customBranding) {
        doc.branding = {
          logoUrl: branding.logoUrl ?? doc.branding?.logoUrl ?? '',
          primaryColor: branding.primaryColor ?? doc.branding?.primaryColor ?? '#0f766e',
          accentColor: branding.accentColor ?? doc.branding?.accentColor ?? '#0ea5e9',
          tagline: branding.tagline ?? doc.branding?.tagline ?? 'Learn. Practice. Care.'
        };
      }
    }
    if (typeof poweredByGyaanLab === 'boolean' && req.user.role === 'super_admin') {
      doc.poweredByGyaanLab = poweredByGyaanLab;
    }
    await doc.save();
    await invalidateInstitutionCache(institutionId);

    return res.status(200).json({
      success: true,
      institution: {
        ...doc.toObject(),
        entitlements: resolveEntitlements(doc)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to update institution', details: error.message });
  }
});

export default router;
