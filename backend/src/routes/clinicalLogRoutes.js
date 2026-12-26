import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { requireEntitlement } from '../middleware/entitlementGuard.js';
import {
  listClinicalLogs,
  createClinicalLog,
  verifyClinicalLog,
  getSkillsPassport,
  listClinicalPostings,
  createClinicalPosting,
  updateClinicalPostingStatus
} from '../controllers/clinicalLogController.js';

const router = express.Router();
router.use(verifyFirebaseToken, requireEntitlement('clinicalLogbook'));

router.get('/', listClinicalLogs);
router.post('/', createClinicalLog);
router.get('/passport', getSkillsPassport);
router.patch('/:id/verify', requireRole(['clinical_instructor', 'faculty', 'hod', 'principal', 'admin']), verifyClinicalLog);

router.get('/postings', listClinicalPostings);
router.post('/postings', requireRole(['clinical_instructor', 'faculty', 'hod', 'principal', 'admin']), createClinicalPosting);
router.patch('/postings/:id', requireRole(['clinical_instructor', 'faculty', 'hod', 'principal', 'admin']), updateClinicalPostingStatus);

export default router;
