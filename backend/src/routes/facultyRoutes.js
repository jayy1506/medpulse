import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import {
  listFacultyStudents,
  exportFacultyStudentsCsv,
  getFacultyStudentDetail,
  addFacultyStudentFeedback
} from '../controllers/facultyStudentController.js';

const router = express.Router();

router.use(verifyFirebaseToken, requireRole(['faculty', 'hod', 'principal', 'clinical_instructor', 'admin']));

router.get('/students', listFacultyStudents);
router.get('/students/export', exportFacultyStudentsCsv);
router.get('/students/:id', getFacultyStudentDetail);
router.post('/students/:id/feedback', addFacultyStudentFeedback);

export default router;
