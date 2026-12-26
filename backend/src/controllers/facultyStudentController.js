import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Attempt } from '../models/Attempt.js';
import { Progress } from '../models/Progress.js';
import { Chapter } from '../models/Chapter.js';
import { Subtopic } from '../models/Subtopic.js';
import { Course } from '../models/Course.js';
import { ClinicalLog } from '../models/ClinicalLog.js';
import { ClinicalPosting } from '../models/ClinicalPosting.js';
import { VideoProgress } from '../models/VideoProgress.js';
import { VideoLecture } from '../models/VideoLecture.js';
import { NovaChatLog } from '../models/NovaChatLog.js';
import { FacultyFeedback } from '../models/FacultyFeedback.js';

/**
 * Neutralize spreadsheet formula injection and apply RFC 4180 CSV quoting.
 */
const escapeCsvCell = (value) => {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

const getStudentIdentifiers = (user) => {
  const keys = new Set();
  if (user._id) keys.add(String(user._id));
  if (user.firebaseUid) keys.add(String(user.firebaseUid));
  if (user.userId) keys.add(String(user.userId));
  if (user.email) keys.add(String(user.email).toLowerCase());
  return Array.from(keys);
};

const resolveCallerScope = async (reqUser) => {
  const isSuperAdmin = reqUser.role === 'super_admin';
  const institutionId = isSuperAdmin ? null : (reqUser.collegeId || 'COLLEGE_001');
  let allowedSubjects = [];

  if (reqUser.role === 'faculty' || reqUser.role === 'clinical_instructor') {
    const callerDoc = await User.findOne({
      $or: [
        { firebaseUid: reqUser.uid },
        { userId: reqUser.uid },
        ...(reqUser.email ? [{ email: String(reqUser.email).toLowerCase() }] : [])
      ]
    })
      .select('allowedSubjects department')
      .lean();
    if (Array.isArray(callerDoc?.allowedSubjects)) {
      allowedSubjects = callerDoc.allowedSubjects.filter(Boolean);
    }
  }

  return { isSuperAdmin, institutionId, allowedSubjects };
};

const buildAuthorizedStudentQuery = ({ institutionId, allowedSubjects, queryParams = {} }) => {
  const filter = { role: 'student' };

  if (institutionId) {
    filter.collegeId = institutionId;
  } else if (queryParams.institutionId) {
    filter.collegeId = String(queryParams.institutionId);
  }

  // Faculty assignment scoping: if faculty has explicit allowedSubjects, restrict to students
  // enrolled in at least one of those subjects OR students without subject-level restriction.
  if (allowedSubjects.length > 0) {
    filter.$or = [
      { allowedSubjects: { $in: allowedSubjects } },
      { allowedSubjects: { $size: 0 } },
      { allowedSubjects: { $exists: false } }
    ];
  }

  if (queryParams.program && queryParams.program !== 'all') {
    filter.nursingProgram = String(queryParams.program);
  }
  if (queryParams.semester && queryParams.semester !== 'all') {
    filter.semester = String(queryParams.semester);
  }
  if (queryParams.batch && queryParams.batch !== 'all') {
    filter.batch = String(queryParams.batch);
  }
  if (queryParams.subject && queryParams.subject !== 'all') {
    filter.allowedSubjects = String(queryParams.subject);
  }
  if (queryParams.accountStatus && queryParams.accountStatus !== 'all') {
    filter.accountStatus = String(queryParams.accountStatus);
  }

  const search = String(queryParams.search || '').trim();
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const searchCond = [
      { name: regex },
      { email: regex },
      { username: regex },
      { enrollmentNumber: regex },
      { userId: regex }
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
      delete filter.$or;
    } else {
      filter.$or = searchCond;
    }
  }

  return filter;
};

/**
 * Compute left-joined student roster + cohort summary from authoritative MongoDB collections.
 */
const buildStudentRosterData = async (reqUser, queryParams = {}) => {
  const { institutionId, allowedSubjects } = await resolveCallerScope(reqUser);
  const studentQuery = buildAuthorizedStudentQuery({ institutionId, allowedSubjects, queryParams });

  const [students, totalChapterCount] = await Promise.all([
    User.find(studentQuery)
      .select(
        'userId firebaseUid name username email role department nursingProgram enrollmentNumber batch academicYear semester allowedSubjects collegeId accountStatus isActive lastLoginAt createdAt'
      )
      .sort({ createdAt: -1 })
      .lean(),
    Chapter.countDocuments()
  ]);

  const curriculumModuleCount = Math.max(1, totalChapterCount);

  // Build lookup keys for all authorized students
  const allStudentKeys = new Set();
  const keyToStudentId = new Map();
  for (const stu of students) {
    const canonicalId = String(stu.firebaseUid || stu.userId || stu._id);
    for (const k of getStudentIdentifiers(stu)) {
      allStudentKeys.add(k);
      keyToStudentId.set(k, canonicalId);
    }
  }

  const keyList = Array.from(allStudentKeys);

  const [attempts, progressDocs, clinicalLogs, videoProgressDocs] = keyList.length > 0
    ? await Promise.all([
        Attempt.find({ studentId: { $in: keyList } }).sort({ timestamp: -1 }).lean(),
        Progress.find({ studentId: { $in: keyList } }).lean(),
        ClinicalLog.find({ studentId: { $in: keyList } }).lean(),
        VideoProgress.find({ studentId: { $in: keyList } }).lean()
      ])
    : [[], [], [], []];

  // Aggregate per-student maps
  const attemptsByStudent = new Map();
  for (const att of attempts) {
    const canonicalId = keyToStudentId.get(String(att.studentId)) || keyToStudentId.get(String(att.studentEmail || '').toLowerCase());
    if (!canonicalId) continue;
    if (!attemptsByStudent.has(canonicalId)) attemptsByStudent.set(canonicalId, []);
    attemptsByStudent.get(canonicalId).push(att);
  }

  const progressByStudent = new Map();
  for (const prog of progressDocs) {
    const canonicalId = keyToStudentId.get(String(prog.studentId));
    if (!canonicalId) continue;
    if (!progressByStudent.has(canonicalId)) progressByStudent.set(canonicalId, []);
    progressByStudent.get(canonicalId).push(prog);
  }

  const clinicalByStudent = new Map();
  for (const log of clinicalLogs) {
    const canonicalId = keyToStudentId.get(String(log.studentId));
    if (!canonicalId) continue;
    if (!clinicalByStudent.has(canonicalId)) clinicalByStudent.set(canonicalId, []);
    clinicalByStudent.get(canonicalId).push(log);
  }

  const videoByStudent = new Map();
  for (const vp of videoProgressDocs) {
    const canonicalId = keyToStudentId.get(String(vp.studentId));
    if (!canonicalId) continue;
    if (!videoByStudent.has(canonicalId)) videoByStudent.set(canonicalId, []);
    videoByStudent.get(canonicalId).push(vp);
  }

  const rosterRows = students.map((stu) => {
    const canonicalId = String(stu.firebaseUid || stu.userId || stu._id);
    const stuAttempts = attemptsByStudent.get(canonicalId) || [];
    const stuProgress = progressByStudent.get(canonicalId) || [];
    const stuClinical = clinicalByStudent.get(canonicalId) || [];
    const stuVideos = videoByStudent.get(canonicalId) || [];

    const completedModules = stuProgress.filter((p) => p.status === 'completed').length;
    const courseCompletion = Math.min(100, Math.round((completedModules / curriculumModuleCount) * 100));

    const testsAttempted = stuAttempts.length;
    const validScores = stuAttempts
      .map((a) => Number(a.percentage))
      .filter((n) => Number.isFinite(n));
    const averageScore = validScores.length > 0
      ? Number((validScores.reduce((sum, v) => sum + v, 0) / validScores.length).toFixed(1))
      : null;

    const passedAttempts = stuAttempts.filter((a) => Boolean(a.passed)).length;
    const verifiedClinicalHours = Number(
      stuClinical
        .filter((l) => l.status === 'approved')
        .reduce((sum, l) => sum + (Number(l.hours) || 0), 0)
        .toFixed(1)
    );
    const completedLectures = stuVideos.filter((v) => Boolean(v.completed)).length;

    let assessmentStatus = 'Not Started';
    if (testsAttempted > 0) {
      if (passedAttempts > 0 && averageScore >= 50) {
        assessmentStatus = 'Passed';
      } else if (averageScore !== null && averageScore < 50) {
        assessmentStatus = 'Needs Attention';
      } else {
        assessmentStatus = 'In Progress';
      }
    }

    // Determine most recent academic activity across attempts, progress, clinical, video, or login
    const activityTimestamps = [
      ...stuAttempts.map((a) => a.timestamp || a.createdAt),
      ...stuProgress.map((p) => p.completedAt || p.updatedAt || p.createdAt),
      ...stuClinical.map((c) => c.updatedAt || c.createdAt),
      ...stuVideos.map((v) => v.lastWatchedAt || v.updatedAt)
    ]
      .filter(Boolean)
      .map((d) => new Date(d).getTime())
      .filter((t) => Number.isFinite(t));

    const lastActivityAt = activityTimestamps.length > 0
      ? new Date(Math.max(...activityTimestamps)).toISOString()
      : null;

    let learningStatus = 'not_started';
    if (courseCompletion >= 100 && assessmentStatus === 'Passed') {
      learningStatus = 'completed';
    } else if (assessmentStatus === 'Needs Attention' || (testsAttempted > 0 && averageScore !== null && averageScore < 50)) {
      learningStatus = 'requires_attention';
    } else if (courseCompletion > 0 || testsAttempted > 0 || completedLectures > 0 || stuClinical.length > 0) {
      learningStatus = 'in_progress';
    }

    return {
      id: String(stu._id),
      canonicalId,
      firebaseUid: stu.firebaseUid || null,
      userId: stu.userId || null,
      name: stu.name || 'Student',
      username: stu.username || '',
      email: stu.email || '',
      enrollmentNumber: stu.enrollmentNumber || stu.userId || '—',
      nursingProgram: stu.nursingProgram || 'B.Sc. Nursing',
      semester: stu.semester || '—',
      academicYear: stu.academicYear || '—',
      batch: stu.batch || '—',
      department: stu.department || 'Nursing',
      assignedSubjects: Array.isArray(stu.allowedSubjects) ? stu.allowedSubjects : [],
      accountStatus: stu.accountStatus || (stu.isActive === false ? 'inactive' : 'active'),
      courseCompletion,
      completedModules,
      totalModules: curriculumModuleCount,
      completedLectures,
      testsAttempted,
      passedAttempts,
      averageScore,
      verifiedClinicalHours,
      clinicalEntriesCount: stuClinical.length,
      assessmentStatus,
      learningStatus,
      lastActivityAt,
      lastLoginAt: stu.lastLoginAt || null,
      createdAt: stu.createdAt || null
    };
  });

  // Apply post-join learning/assessment status filter if requested
  let filteredRows = rosterRows;
  const statusFilter = String(queryParams.assessmentStatus || queryParams.learningStatus || 'all');
  if (statusFilter !== 'all') {
    filteredRows = rosterRows.filter((r) => {
      if (statusFilter === 'not_started') return r.assessmentStatus === 'Not Started' && r.learningStatus === 'not_started';
      if (statusFilter === 'in_progress') return r.learningStatus === 'in_progress' || r.assessmentStatus === 'In Progress';
      if (statusFilter === 'completed') return r.learningStatus === 'completed' || r.assessmentStatus === 'Passed';
      if (statusFilter === 'requires_attention') return r.learningStatus === 'requires_attention' || r.assessmentStatus === 'Needs Attention';
      return r.assessmentStatus.toLowerCase() === statusFilter.toLowerCase();
    });
  }

  // Sorting
  const sortBy = String(queryParams.sortBy || 'name');
  const sortDir = queryParams.sortDir === 'desc' ? -1 : 1;
  filteredRows.sort((a, b) => {
    if (sortBy === 'courseCompletion') return (a.courseCompletion - b.courseCompletion) * sortDir;
    if (sortBy === 'testsAttempted') return (a.testsAttempted - b.testsAttempted) * sortDir;
    if (sortBy === 'averageScore') return ((a.averageScore ?? -1) - (b.averageScore ?? -1)) * sortDir;
    if (sortBy === 'lastActivityAt') {
      const ta = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
      const tb = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
      return (ta - tb) * sortDir;
    }
    return String(a.name).localeCompare(String(b.name)) * sortDir;
  });

  // Summary metrics computed over the authorized filtered cohort
  const enrolledStudents = filteredRows.length;
  const filteredIds = new Set(filteredRows.map((r) => r.canonicalId));
  const cohortAttempts = attempts.filter((att) => {
    const cid = keyToStudentId.get(String(att.studentId)) || keyToStudentId.get(String(att.studentEmail || '').toLowerCase());
    return cid && filteredIds.has(cid);
  });

  const totalSubmissions = cohortAttempts.length;
  const validAttemptScores = cohortAttempts
    .map((a) => Number(a.percentage))
    .filter((n) => Number.isFinite(n));
  const averageCohortScore = validAttemptScores.length > 0
    ? Number((validAttemptScores.reduce((s, v) => s + v, 0) / validAttemptScores.length).toFixed(1))
    : null;
  const attemptPassRate = totalSubmissions > 0
    ? Math.round((cohortAttempts.filter((a) => Boolean(a.passed)).length / totalSubmissions) * 100)
    : null;
  const studentsWithAttempts = filteredRows.filter((r) => r.testsAttempted > 0);
  const uniqueStudentPassRate = studentsWithAttempts.length > 0
    ? Math.round((studentsWithAttempts.filter((r) => r.passedAttempts > 0).length / studentsWithAttempts.length) * 100)
    : null;

  // Dynamic filter dropdown options from authorized cohort
  const filterOptions = {
    programs: Array.from(new Set(rosterRows.map((r) => r.nursingProgram).filter(Boolean))).sort(),
    semesters: Array.from(new Set(rosterRows.map((r) => r.semester).filter((v) => v && v !== '—'))).sort(),
    batches: Array.from(new Set(rosterRows.map((r) => r.batch).filter((v) => v && v !== '—'))).sort(),
    subjects: Array.from(new Set(rosterRows.flatMap((r) => r.assignedSubjects).filter(Boolean))).sort()
  };

  return {
    rows: filteredRows,
    summary: {
      enrolledStudents,
      totalSubmissions,
      averageCohortScore,
      attemptPassRate,
      uniqueStudentPassRate,
      activeCurriculumModules: curriculumModuleCount,
      notStartedCount: filteredRows.filter((r) => r.testsAttempted === 0).length,
      requiresAttentionCount: filteredRows.filter((r) => r.learningStatus === 'requires_attention').length
    },
    filterOptions
  };
};

/**
 * GET /api/faculty/students
 * Returns paginated, enrollment-first authorized student roster with left-joined metrics.
 */
export const listFacultyStudents = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

    const { rows, summary, filterOptions } = await buildStudentRosterData(req.user, req.query);
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const paginated = rows.slice((safePage - 1) * limit, safePage * limit);

    return res.status(200).json({
      success: true,
      students: paginated,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages
      },
      summary,
      filterOptions
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load enrolled student roster.',
      details: error.message
    });
  }
};

/**
 * GET /api/faculty/students/export
 * Exports the active filtered authorized student roster as CSV.
 */
export const exportFacultyStudentsCsv = async (req, res) => {
  try {
    const { rows } = await buildStudentRosterData(req.user, req.query);
    const headers = [
      'Student Name',
      'Email',
      'Enrollment Number',
      'Program',
      'Semester',
      'Batch',
      'Assigned Subjects',
      'Course Completion (%)',
      'Tests Attempted',
      'Average Score (%)',
      'Assessment Status',
      'Account Status',
      'Verified Clinical Hours',
      'Last Activity'
    ];

    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => [
        r.name,
        r.email,
        r.enrollmentNumber,
        r.nursingProgram,
        r.semester,
        r.batch,
        r.assignedSubjects.length > 0 ? r.assignedSubjects.join('; ') : 'All Assigned',
        `${r.courseCompletion}%`,
        r.testsAttempted,
        r.averageScore === null ? 'N/A' : `${r.averageScore}%`,
        r.assessmentStatus,
        r.accountStatus,
        r.verifiedClinicalHours,
        r.lastActivityAt ? new Date(r.lastActivityAt).toISOString() : 'No activity'
      ].map(escapeCsvCell).join(','))
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="medpulse_student_roster_${new Date().toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send(lines.join('\n'));
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to export student roster CSV.',
      details: error.message
    });
  }
};

/**
 * Resolve and authorize a single student record for faculty/HOD/admin inspection.
 */
const resolveAuthorizedStudent = async (reqUser, rawId) => {
  const { isSuperAdmin, institutionId } = await resolveCallerScope(reqUser);
  const orConds = [
    { firebaseUid: rawId },
    { userId: rawId },
    { email: String(rawId).toLowerCase() }
  ];
  if (mongoose.Types.ObjectId.isValid(rawId)) {
    orConds.unshift({ _id: rawId });
  }

  const student = await User.findOne({ $or: orConds, role: 'student' })
    .select('-password')
    .lean();

  if (!student) {
    return { error: { status: 404, message: 'Enrolled student not found.' } };
  }

  if (!isSuperAdmin && (student.collegeId || 'COLLEGE_001') !== institutionId) {
    return { error: { status: 403, message: 'Forbidden: Cross-institution student profile access denied.' } };
  }

  return { student };
};

/**
 * GET /api/faculty/students/:id
 * Complete 360° individual student academic, assessment, clinical, lecture, and feedback profile.
 */
export const getFacultyStudentDetail = async (req, res) => {
  try {
    const resolved = await resolveAuthorizedStudent(req.user, req.params.id);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, error: resolved.error.message });
    }

    const { student } = resolved;
    const keys = getStudentIdentifiers(student);
    const canonicalId = String(student.firebaseUid || student.userId || student._id);

    const [
      courses,
      chapters,
      subtopics,
      progressDocs,
      attempts,
      clinicalLogs,
      clinicalPostings,
      videoProgress,
      publishedLectures,
      feedbackList,
      lexiStats
    ] = await Promise.all([
      Course.find().lean(),
      Chapter.find().sort({ order: 1 }).lean(),
      Subtopic.find().sort({ order: 1 }).lean(),
      Progress.find({ studentId: { $in: keys } }).lean(),
      Attempt.find({ studentId: { $in: keys } }).sort({ timestamp: -1 }).lean(),
      ClinicalLog.find({ studentId: { $in: keys } }).sort({ createdAt: -1 }).lean(),
      ClinicalPosting.find({ studentId: { $in: keys } }).sort({ startDate: -1 }).lean(),
      VideoProgress.find({ studentId: { $in: keys } }).sort({ lastWatchedAt: -1 }).lean(),
      VideoLecture.find({ status: 'published' }).lean(),
      FacultyFeedback.find({
        institutionId: student.collegeId || 'COLLEGE_001',
        $or: [{ studentId: { $in: keys } }, { studentMongoId: student._id }]
      }).sort({ createdAt: -1 }).lean(),
      NovaChatLog.aggregate([
        { $match: { userId: { $in: keys } } },
        { $group: { _id: '$subject', count: { $sum: 1 }, lastUsed: { $max: '$createdAt' } } }
      ]).catch(() => [])
    ]);

    const completedProgressIds = new Set(
      progressDocs.filter((p) => p.status === 'completed').map((p) => String(p.chapterId || p.subtopicId || p.unitKey))
    );
    const totalModules = Math.max(1, chapters.length);
    const completedModules = chapters.filter((ch) => completedProgressIds.has(String(ch._id))).length;
    const courseCompletion = Math.min(100, Math.round((completedModules / totalModules) * 100));

    const validScores = attempts.map((a) => Number(a.percentage)).filter((n) => Number.isFinite(n));
    const averageScore = validScores.length > 0
      ? Number((validScores.reduce((s, v) => s + v, 0) / validScores.length).toFixed(1))
      : null;

    const approvedClinical = clinicalLogs.filter((l) => l.status === 'approved');
    const verifiedClinicalHours = Number(
      approvedClinical.reduce((s, l) => s + (Number(l.hours) || 0), 0).toFixed(1)
    );
    const pendingClinicalCount = clinicalLogs.filter((l) => l.status === 'pending').length;

    const lectureMap = new Map(publishedLectures.map((l) => [String(l._id), l]));
    const videoAnalytics = videoProgress.map((vp) => {
      const lec = lectureMap.get(String(vp.lectureId));
      return {
        id: String(vp._id),
        lectureId: String(vp.lectureId),
        title: lec?.title || 'Curriculum Lecture',
        subject: lec?.subject || 'Nursing',
        moduleSlug: lec?.moduleSlug || '',
        thumbnailUrl: lec?.thumbnailUrl || '',
        durationSeconds: lec?.durationSeconds || 0,
        watchedSeconds: vp.watchedSeconds || 0,
        completionPercent: vp.completionPercent || 0,
        completed: Boolean(vp.completed),
        lastWatchedAt: vp.lastWatchedAt || vp.updatedAt
      };
    });

    // Subject-wise progress breakdown
    const courseMap = new Map(courses.map((c) => [String(c._id), c]));
    const subjectProgressMap = new Map();
    for (const ch of chapters) {
      const course = courseMap.get(String(ch.courseId));
      const subjectName = course?.title || 'Core Nursing Curriculum';
      if (!subjectProgressMap.has(subjectName)) {
        subjectProgressMap.set(subjectName, { subject: subjectName, totalChapters: 0, completedChapters: 0, chapters: [] });
      }
      const entry = subjectProgressMap.get(subjectName);
      entry.totalChapters += 1;
      const isDone = completedProgressIds.has(String(ch._id));
      if (isDone) entry.completedChapters += 1;
      const chSubtopics = subtopics.filter((s) => String(s.chapterId) === String(ch._id));
      entry.chapters.push({
        id: String(ch._id),
        order: ch.order,
        title: ch.title,
        completed: isDone,
        subtopicCount: chSubtopics.length
      });
    }
    const subjectProgress = Array.from(subjectProgressMap.values()).map((s) => ({
      ...s,
      completionPercent: s.totalChapters > 0 ? Math.round((s.completedChapters / s.totalChapters) * 100) : 0
    }));

    // Chronological activity timeline
    const timeline = [
      ...(student.createdAt
        ? [{ type: 'enrollment', title: 'Student account enrolled', timestamp: student.createdAt, detail: student.nursingProgram || 'B.Sc. Nursing' }]
        : []),
      ...attempts.map((a) => ({
        type: 'assessment',
        title: `${a.passed ? 'Passed' : 'Completed'} ${a.topicTitle || 'Assessment'}`,
        timestamp: a.timestamp || a.createdAt,
        detail: `${a.score}/${a.totalQuestions} (${a.percentage}%)`
      })),
      ...clinicalLogs.map((l) => ({
        type: 'clinical',
        title: `Clinical log (${l.status}): ${l.procedureName}`,
        timestamp: l.updatedAt || l.createdAt,
        detail: `${l.department} · ${l.hours}h`
      })),
      ...feedbackList.map((f) => ({
        type: 'feedback',
        title: `Faculty ${f.category} by ${f.facultyName}`,
        timestamp: f.createdAt,
        detail: f.subject
      }))
    ]
      .filter((item) => item.timestamp)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 50);

    return res.status(200).json({
      success: true,
      profile: {
        id: String(student._id),
        canonicalId,
        name: student.name,
        username: student.username || '',
        email: student.email,
        enrollmentNumber: student.enrollmentNumber || student.userId || '—',
        nursingProgram: student.nursingProgram || 'B.Sc. Nursing',
        semester: student.semester || '—',
        academicYear: student.academicYear || '—',
        batch: student.batch || '—',
        department: student.department || 'Nursing',
        assignedSubjects: student.allowedSubjects || [],
        accountStatus: student.accountStatus || (student.isActive === false ? 'inactive' : 'active'),
        lastLoginAt: student.lastLoginAt || null,
        createdAt: student.createdAt || null
      },
      summary: {
        courseCompletion,
        completedModules,
        totalModules,
        lecturesCompleted: videoAnalytics.filter((v) => v.completed).length,
        totalPublishedLectures: publishedLectures.length,
        testsAttempted: attempts.length,
        passedAttempts: attempts.filter((a) => Boolean(a.passed)).length,
        averageScore,
        verifiedClinicalHours,
        pendingClinicalCount,
        clinicalPostingsCount: clinicalPostings.length
      },
      subjectProgress,
      attempts,
      videoAnalytics,
      clinical: {
        logs: clinicalLogs,
        postings: clinicalPostings,
        verifiedHours: verifiedClinicalHours,
        pendingCount: pendingClinicalCount
      },
      lexiAnalytics: {
        subjectsExplored: lexiStats.map((s) => ({
          subject: s._id || 'General Nursing',
          interactions: s.count,
          lastUsed: s.lastUsed
        })),
        totalInteractions: lexiStats.reduce((sum, s) => sum + s.count, 0)
      },
      feedback: feedbackList,
      timeline
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load student 360° profile.',
      details: error.message
    });
  }
};

/**
 * POST /api/faculty/students/:id/feedback
 * Adds faculty feedback, remediation recommendation, or follow-up note for an authorized student.
 */
export const addFacultyStudentFeedback = async (req, res) => {
  try {
    const resolved = await resolveAuthorizedStudent(req.user, req.params.id);
    if (resolved.error) {
      return res.status(resolved.error.status).json({ success: false, error: resolved.error.message });
    }

    const { student } = resolved;
    const {
      subject = 'General',
      category = 'feedback',
      comment = '',
      recommendedTopic = '',
      followUpDate = null,
      sharedWithStudent = true
    } = req.body || {};

    if (!String(comment).trim()) {
      return res.status(400).json({ success: false, error: 'Feedback comment is required.' });
    }

    const created = await FacultyFeedback.create({
      institutionId: student.collegeId || 'COLLEGE_001',
      studentId: String(student.firebaseUid || student.userId || student._id),
      studentMongoId: student._id,
      facultyId: String(req.user.uid || req.user._id),
      facultyName: req.user.name || req.user.email || 'Faculty',
      facultyRole: req.user.role || 'faculty',
      subject: String(subject).trim() || 'General',
      category: ['feedback', 'remediation', 'commendation', 'follow_up'].includes(category) ? category : 'feedback',
      comment: String(comment).trim().slice(0, 2000),
      recommendedTopic: String(recommendedTopic).trim().slice(0, 200),
      followUpDate: followUpDate ? new Date(followUpDate) : null,
      sharedWithStudent: Boolean(sharedWithStudent)
    });

    return res.status(201).json({ success: true, feedback: created });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to save faculty feedback.',
      details: error.message
    });
  }
};
