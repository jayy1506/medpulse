import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { requireEntitlement } from '../middleware/entitlementGuard.js';
import { User } from '../models/User.js';
import {
  getStudentCompetencyReport,
  getCohortCompetencyReport,
  getInstitutionalImpactReport
} from '../services/competencyService.js';
import { getStudentLifecycleReport } from '../services/lifecycleService.js';

const router = express.Router();
router.use(verifyFirebaseToken);

// Student's own rule-based competency report (or faculty/admin querying a specific studentId within same tenant)
router.get('/competency', async (req, res) => {
  try {
    const isElevated = ['admin', 'super_admin', 'principal', 'hod', 'faculty'].includes(req.user.role);
    const targetId = isElevated && req.query.studentId ? String(req.query.studentId) : String(req.user.uid || req.user._id);

    if (isElevated && req.query.studentId && req.user.role !== 'super_admin') {
      const targetStudent = await User.findOne({
        $or: [{ firebaseUid: targetId }, { userId: targetId }]
      }).select('collegeId').lean();
      if (targetStudent && (targetStudent.collegeId || 'COLLEGE_001') !== (req.user.collegeId || 'COLLEGE_001')) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Cross-institution student competency access denied.'
        });
      }
    }

    const report = await getStudentCompetencyReport(targetId);
    return res.status(200).json({ success: true, report });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to compute competency report', details: error.message });
  }
});

// Connected 14-stage Nursing Student Lifecycle report (tenant-scoped)
router.get('/lifecycle', async (req, res) => {
  try {
    const isElevated = ['admin', 'super_admin', 'principal', 'hod', 'faculty', 'clinical_instructor'].includes(req.user.role);
    const targetId = isElevated && req.query.studentId ? String(req.query.studentId) : String(req.user.uid || req.user._id);

    if (isElevated && req.query.studentId && req.user.role !== 'super_admin') {
      const targetStudent = await User.findOne({
        $or: [{ firebaseUid: targetId }, { userId: targetId }]
      }).select('collegeId').lean();
      if (targetStudent && (targetStudent.collegeId || 'COLLEGE_001') !== (req.user.collegeId || 'COLLEGE_001')) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Cross-institution student lifecycle access denied.'
        });
      }
    }

    const institutionId = req.user.role === 'super_admin' ? null : (req.user.collegeId || 'COLLEGE_001');
    const lifecycle = await getStudentLifecycleReport(targetId, institutionId);
    return res.status(200).json({ success: true, lifecycle });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to compute student lifecycle', details: error.message });
  }
});

// Faculty & Admin cohort analytics (tenant-scoped & entitlement-enforced)
router.get('/cohort', requireRole(['admin', 'faculty']), requireEntitlement('advancedAnalytics'), async (req, res) => {
  try {
    const institutionId = req.user.role === 'super_admin'
      ? (req.query.institutionId ? String(req.query.institutionId) : null)
      : (req.user.collegeId || 'COLLEGE_001');
    const cohort = await getCohortCompetencyReport(institutionId);
    return res.status(200).json({ success: true, cohort });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to compute cohort analytics', details: error.message });
  }
});

// Institutional Impact & Pilot Readiness summary (tenant-scoped & entitlement-enforced)
router.get('/institutional-impact', requireRole(['admin', 'faculty']), requireEntitlement('advancedAnalytics'), async (req, res) => {
  try {
    const institutionId = req.user.role === 'super_admin'
      ? (req.query.institutionId ? String(req.query.institutionId) : null)
      : (req.user.collegeId || 'COLLEGE_001');
    const impact = await getInstitutionalImpactReport(institutionId);
    return res.status(200).json({ success: true, impact });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to compute institutional impact report', details: error.message });
  }
});

export default router;
