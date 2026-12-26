import mongoose from 'mongoose';
import { ClinicalLog } from '../models/ClinicalLog.js';
import { ClinicalPosting } from '../models/ClinicalPosting.js';
import { invalidateInstitutionCaches } from '../services/syncEventService.js';

const ELEVATED_CLINICAL_ROLES = ['clinical_instructor', 'faculty', 'hod', 'principal', 'admin', 'super_admin'];

export const listClinicalLogs = async (req, res) => {
  try {
    const isElevated = ELEVATED_CLINICAL_ROLES.includes(req.user.role);
    const filter = {};
    if (req.user.role !== 'super_admin') {
      filter.institutionId = req.user.collegeId || 'COLLEGE_001';
    }
    if (!isElevated) {
      filter.studentId = String(req.user.uid || req.user._id);
    } else if (req.query.studentId) {
      filter.studentId = String(req.query.studentId);
    }
    if (req.query.status && ['pending', 'approved', 'needs_revision'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const logs = await ClinicalLog.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json({ success: true, logs });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load clinical logs', details: error.message });
  }
};

export const createClinicalLog = async (req, res) => {
  try {
    const {
      department,
      postingLocation = '',
      logType = 'procedure',
      procedureName,
      supervisionLevel = 'observed',
      hours = 1,
      reflection = ''
    } = req.body || {};

    if (!department || !procedureName) {
      return res.status(400).json({ success: false, error: 'department and procedureName are required.' });
    }

    // Never allow students to self-certify as 'approved'
    const log = await ClinicalLog.create({
      institutionId: req.user.collegeId || 'COLLEGE_001',
      studentId: String(req.user.uid || req.user._id),
      studentName: req.user.name || req.user.email || 'Student',
      department: String(department).trim(),
      postingLocation: String(postingLocation).trim(),
      logType: ['posting', 'procedure', 'case_study', 'reflection'].includes(logType) ? logType : 'procedure',
      procedureName: String(procedureName).trim(),
      supervisionLevel: ['observed', 'assisted', 'performed_supervised'].includes(supervisionLevel) ? supervisionLevel : 'observed',
      hours: Math.min(24, Math.max(0.5, Number(hours) || 1)),
      reflection: String(reflection).trim().slice(0, 1500),
      status: 'pending'
    });

    return res.status(201).json({ success: true, log });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to create clinical log', details: error.message });
  }
};

export const verifyClinicalLog = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, feedback = '' } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid log ID.' });
    }
    if (!['approved', 'needs_revision'].includes(status)) {
      return res.status(400).json({ success: false, error: "status must be 'approved' or 'needs_revision'." });
    }

    const log = await ClinicalLog.findById(id);
    if (!log) {
      return res.status(404).json({ success: false, error: 'Clinical log not found.' });
    }

    if (req.user.role !== 'super_admin' && log.institutionId !== (req.user.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution clinical log access denied.' });
    }

    log.status = status;
    log.verifiedBy = {
      uid: String(req.user.uid || req.user._id),
      name: req.user.name || req.user.email || 'Instructor',
      role: req.user.role,
      verifiedAt: new Date(),
      feedback: String(feedback).trim().slice(0, 500)
    };
    await log.save();
    await invalidateInstitutionCaches(log.institutionId || 'COLLEGE_001');

    return res.status(200).json({ success: true, log });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to verify clinical log', details: error.message });
  }
};

export const getSkillsPassport = async (req, res) => {
  try {
    const isElevated = ELEVATED_CLINICAL_ROLES.includes(req.user.role);
    const targetStudentId = isElevated && req.query.studentId
      ? String(req.query.studentId)
      : String(req.user.uid || req.user._id);

    const filter = { studentId: targetStudentId };
    if (req.user.role !== 'super_admin') {
      filter.institutionId = req.user.collegeId || 'COLLEGE_001';
    }

    const [logs, postings] = await Promise.all([
      ClinicalLog.find(filter).sort({ createdAt: -1 }).lean(),
      ClinicalPosting.find(filter).sort({ createdAt: -1 }).lean()
    ]);
    const approvedLogs = logs.filter((l) => l.status === 'approved');
    const verifiedHours = approvedLogs.reduce((sum, l) => sum + Number(l.hours || 0), 0);
    const requiredHours = postings.reduce((sum, p) => sum + Number(p.requiredHours || 0), 0);
    const completionPercentage = requiredHours > 0 ? Math.min(100, Math.round((verifiedHours / requiredHours) * 100)) : 0;

    return res.status(200).json({
      success: true,
      passport: {
        disclaimer: 'Virtual simulation completion does not replace instructor-verified clinical competency.',
        totalEntries: logs.length,
        approvedCount: approvedLogs.length,
        pendingCount: logs.filter((l) => l.status === 'pending').length,
        needsRevisionCount: logs.filter((l) => l.status === 'needs_revision').length,
        verifiedHours,
        requiredHours,
        completionPercentage,
        observedSkills: approvedLogs.filter((l) => l.supervisionLevel === 'observed').map((l) => l.procedureName),
        assistedSkills: approvedLogs.filter((l) => l.supervisionLevel === 'assisted').map((l) => l.procedureName),
        supervisedSkills: approvedLogs.filter((l) => l.supervisionLevel === 'performed_supervised').map((l) => l.procedureName)
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load Skills Passport', details: error.message });
  }
};

export const listClinicalPostings = async (req, res) => {
  try {
    const isElevated = ELEVATED_CLINICAL_ROLES.includes(req.user.role);
    const filter = {};
    if (req.user.role !== 'super_admin') {
      filter.institutionId = req.user.collegeId || 'COLLEGE_001';
    }
    if (!isElevated) {
      filter.studentId = String(req.user.uid || req.user._id);
    } else if (req.query.studentId) {
      filter.studentId = String(req.query.studentId);
    }
    const postings = await ClinicalPosting.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json({ success: true, postings });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load clinical postings', details: error.message });
  }
};

export const createClinicalPosting = async (req, res) => {
  try {
    const {
      studentId,
      studentName = '',
      department,
      ward = '',
      hospitalName = '',
      requiredHours = 24,
      startDate,
      endDate
    } = req.body || {};

    if (!studentId || !department) {
      return res.status(400).json({ success: false, error: 'studentId and department are required.' });
    }

    const posting = await ClinicalPosting.create({
      institutionId: req.user.collegeId || 'COLLEGE_001',
      studentId: String(studentId).trim(),
      studentName: String(studentName).trim(),
      department: String(department).trim(),
      ward: String(ward).trim(),
      hospitalName: String(hospitalName).trim(),
      instructorId: String(req.user.uid || req.user._id),
      instructorName: req.user.name || req.user.email || 'Instructor',
      requiredHours: Math.max(1, Math.min(1000, Number(requiredHours) || 24)),
      ...(startDate ? { startDate: new Date(startDate) } : {}),
      ...(endDate ? { endDate: new Date(endDate) } : {})
    });

    return res.status(201).json({ success: true, posting });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to allocate clinical posting', details: error.message });
  }
};

export const updateClinicalPostingStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { attendanceStatus, status } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid posting ID.' });
    }
    const posting = await ClinicalPosting.findById(id);
    if (!posting) {
      return res.status(404).json({ success: false, error: 'Clinical posting not found.' });
    }
    if (req.user.role !== 'super_admin' && posting.institutionId !== (req.user.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution clinical posting access denied.' });
    }
    if (attendanceStatus && ['scheduled', 'present', 'absent', 'completed'].includes(attendanceStatus)) {
      posting.attendanceStatus = attendanceStatus;
    }
    if (status && ['upcoming', 'in_progress', 'completed'].includes(status)) {
      posting.status = status;
    }
    await posting.save();
    return res.status(200).json({ success: true, posting });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to update clinical posting', details: error.message });
  }
};
