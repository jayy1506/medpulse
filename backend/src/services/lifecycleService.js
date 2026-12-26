import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Progress } from '../models/Progress.js';
import { Attempt } from '../models/Attempt.js';
import { ClinicalLog } from '../models/ClinicalLog.js';
import { ClinicalPosting } from '../models/ClinicalPosting.js';

export const LIFECYCLE_STAGE_KEYS = [
  'admission',
  'onboarding',
  'program_allocation',
  'semester_allocation',
  'academic_learning',
  'virtual_laboratories',
  'assessments',
  'clinical_postings',
  'clinical_logbook',
  'faculty_verification',
  'skills_passport',
  'final_competency',
  'graduation',
  'career_readiness'
];

export const computeStudentLifecycle = ({
  user = null,
  completedUnits = [],
  attempts = [],
  postings = [],
  clinicalLogs = []
} = {}) => {
  const approvedLogs = clinicalLogs.filter((l) => l.status === 'approved');
  const verifiedHours = approvedLogs.reduce((sum, l) => sum + Number(l.hours || 0), 0);
  const requiredHours = postings.reduce((sum, p) => sum + Number(p.requiredHours || 0), 0);
  const passedAttempts = attempts.filter((a) => Boolean(a.passed || Number(a.percentage ?? 0) >= 75));
  const hasFinalCompetency = attempts.some(
    (a) => (a.scopeType === 'grand_final' || Number(a.percentage ?? 0) >= 75) && Boolean(a.passed || Number(a.percentage ?? 0) >= 75)
  );
  const hasVirtualLab = completedUnits.some((id) => /lab|sim|virtual/i.test(String(id))) || completedUnits.length >= 3;

  const stages = [
    {
      key: 'admission',
      label: 'Admission',
      completed: Boolean(user && (user.collegeId || user.email)),
      detail: user?.enrollmentNumber ? `Enrollment ${user.enrollmentNumber}` : 'Institution record provisioned'
    },
    {
      key: 'onboarding',
      label: 'Student Onboarding',
      completed: Boolean(user && user.mustChangePassword === false),
      detail: user?.mustChangePassword === false ? 'Initial password updated' : 'Pending first-login password update'
    },
    {
      key: 'program_allocation',
      label: 'Program Allocation',
      completed: Boolean(user?.nursingProgram),
      detail: user?.nursingProgram || 'Program pending'
    },
    {
      key: 'semester_allocation',
      label: 'Semester Allocation',
      completed: Boolean(user?.semester || user?.academicYear || user?.batch),
      detail: [user?.academicYear, user?.semester, user?.batch].filter(Boolean).join(' • ') || 'Semester pending'
    },
    {
      key: 'academic_learning',
      label: 'Academic Learning',
      completed: completedUnits.length > 0,
      detail: `${completedUnits.length} unit(s) completed`
    },
    {
      key: 'virtual_laboratories',
      label: 'Virtual Laboratories',
      completed: hasVirtualLab,
      detail: hasVirtualLab ? 'Virtual lab/simulation active' : 'Pending lab modules'
    },
    {
      key: 'assessments',
      label: 'Assessments',
      completed: attempts.length > 0,
      detail: `${attempts.length} attempt(s), ${passedAttempts.length} passed`
    },
    {
      key: 'clinical_postings',
      label: 'Clinical Postings',
      completed: postings.length > 0,
      detail: `${postings.length} posting(s), ${requiredHours}h required`
    },
    {
      key: 'clinical_logbook',
      label: 'Clinical Logbook',
      completed: clinicalLogs.length > 0,
      detail: `${clinicalLogs.length} log entry(s)`
    },
    {
      key: 'faculty_verification',
      label: 'Faculty Verification',
      completed: approvedLogs.length > 0,
      detail: `${approvedLogs.length} approved entry(s)`
    },
    {
      key: 'skills_passport',
      label: 'Skills Passport',
      completed: verifiedHours > 0 && approvedLogs.length > 0,
      detail: `${verifiedHours}h verified`
    },
    {
      key: 'final_competency',
      label: 'Final Competency Assessment',
      completed: hasFinalCompetency,
      detail: hasFinalCompetency ? 'Competency benchmark met (>=75%)' : 'Pending competency benchmark'
    }
  ];

  const coreStagesComplete = stages.every((s) => s.completed);
  const clinicalHoursMet = requiredHours === 0 ? verifiedHours > 0 : verifiedHours >= requiredHours;
  const graduationReady = coreStagesComplete && clinicalHoursMet;

  stages.push(
    {
      key: 'graduation',
      label: 'Graduation',
      completed: graduationReady,
      detail: graduationReady ? 'Eligible for graduation' : 'Awaiting core & clinical requirements'
    },
    {
      key: 'career_readiness',
      label: 'Career Readiness',
      completed: graduationReady,
      detail: graduationReady ? 'Verified academic & clinical portfolio ready' : 'In progress'
    }
  );

  const completedCount = stages.filter((s) => s.completed).length;
  return {
    studentId: user?.firebaseUid || user?.userId || String(user?._id || ''),
    studentName: user?.name || '',
    program: user?.nursingProgram || '',
    semester: user?.semester || '',
    completedStages: completedCount,
    totalStages: stages.length,
    completionPercentage: Math.round((completedCount / stages.length) * 100),
    verifiedClinicalHours: verifiedHours,
    requiredClinicalHours: requiredHours,
    stages
  };
};

export const getStudentLifecycleReport = async (studentId, institutionId = null) => {
  if (mongoose.connection.readyState !== 1) {
    return computeStudentLifecycle();
  }

  const user = await User.findOne({
    $or: [{ firebaseUid: studentId }, { userId: studentId }, ...(mongoose.Types.ObjectId.isValid(studentId) ? [{ _id: studentId }] : [])]
  })
    .select('firebaseUid userId name email collegeId nursingProgram academicYear semester batch enrollmentNumber mustChangePassword')
    .lean();

  const keys = Array.from(new Set([studentId, user?.firebaseUid, user?.userId, user?._id ? String(user._id) : null].filter(Boolean)));
  const instFilter = institutionId ? { institutionId } : {};

  const [progressRows, attempts, postings, clinicalLogs] = await Promise.all([
    Progress.find({ studentId: { $in: keys } }).select('completedUnits').lean(),
    Attempt.find({ studentId: { $in: keys } }).sort({ createdAt: -1 }).limit(100).lean(),
    ClinicalPosting.find({ studentId: { $in: keys }, ...instFilter }).sort({ createdAt: -1 }).lean(),
    ClinicalLog.find({ studentId: { $in: keys }, ...instFilter }).sort({ createdAt: -1 }).lean()
  ]);

  const completedUnits = Array.from(
    new Set(progressRows.flatMap((p) => (Array.isArray(p.completedUnits) ? p.completedUnits : [])))
  );

  return computeStudentLifecycle({
    user,
    completedUnits,
    attempts,
    postings,
    clinicalLogs
  });
};
