import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import {
  getFacultyDashboardSummary,
  listFacultyStudents,
  exportFacultyStudentsCsv,
  getFacultyStudentDetail,
  getFacultyStudentOverview,
  getFacultyStudentSection,
  addFacultyStudentFeedback
} from '../controllers/facultyStudentController.js';

const router = express.Router();

router.use(verifyFirebaseToken, requireRole(['faculty', 'hod', 'principal', 'clinical_instructor', 'admin']));

router.get('/dashboard', getFacultyDashboardSummary);
router.get('/students', listFacultyStudents);
router.get('/students/export', exportFacultyStudentsCsv);
router.get('/students/:id', getFacultyStudentDetail);
router.get('/students/:id/overview', getFacultyStudentOverview);
router.get('/students/:id/progress', getFacultyStudentSection('progress'));
router.get('/students/:id/assessments', getFacultyStudentSection('assessments'));
router.get('/students/:id/clinical', getFacultyStudentSection('clinical'));
router.get('/students/:id/activity', getFacultyStudentSection('activity'));
router.get('/students/:id/reports', getFacultyStudentSection('reports'));
router.post('/students/:id/feedback', addFacultyStudentFeedback);

export default router;
