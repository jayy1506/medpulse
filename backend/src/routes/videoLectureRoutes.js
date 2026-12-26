import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { requireEntitlement } from '../middleware/entitlementGuard.js';
import {
  listLectures,
  validateLectureUrl,
  createLecture,
  updateLecture,
  deleteLecture,
  recordVideoProgress,
  getCoverageSummary,
  seedCatalogLectures
} from '../controllers/videoLectureController.js';

const router = express.Router();
router.use(verifyFirebaseToken, requireEntitlement('curriculum'));

router.get('/', listLectures);
router.get('/coverage', requireRole(['faculty', 'hod', 'principal', 'admin']), getCoverageSummary);
router.post('/seed', requireRole(['hod', 'principal', 'admin']), seedCatalogLectures);
router.post('/validate', requireRole(['faculty', 'hod', 'principal', 'admin']), validateLectureUrl);
router.post('/', requireRole(['faculty', 'hod', 'principal', 'admin']), createLecture);
router.patch('/:id', requireRole(['faculty', 'hod', 'principal', 'admin']), updateLecture);
router.delete('/:id', requireRole(['faculty', 'hod', 'principal', 'admin']), deleteLecture);
router.post('/:id/progress', recordVideoProgress);

export default router;
