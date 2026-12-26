import {
  getAuthorizedStudentRoster,
  getStudent360Profile,
  saveStudentFeedback
} from '../services/facultyService.js';

const escapeCsvCell = (value) => {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const getFacultyDashboardSummary = async (req, res) => {
  try {
    const { summary, filterOptions } = await getAuthorizedStudentRoster(req.user, req.query);
    return res.status(200).json({
      success: true,
      summary,
      filterOptions
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load faculty dashboard summary.',
      details: error.message
    });
  }
};

export const listFacultyStudents = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

    const { rows, summary, filterOptions } = await getAuthorizedStudentRoster(req.user, req.query);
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

export const exportFacultyStudentsCsv = async (req, res) => {
  try {
    const { rows } = await getAuthorizedStudentRoster(req.user, req.query);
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

export const getFacultyStudentDetail = async (req, res) => {
  try {
    const result = await getStudent360Profile(req.user, req.params.id);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, error: result.error.message });
    }
    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to load student 360° profile.',
      details: error.message
    });
  }
};

export const getFacultyStudentOverview = async (req, res) => {
  try {
    const result = await getStudent360Profile(req.user, req.params.id);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, error: result.error.message });
    }
    return res.status(200).json({
      success: true,
      profile: result.profile,
      summary: result.summary
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load student overview.', details: error.message });
  }
};

export const getFacultyStudentSection = (sectionKey) => async (req, res) => {
  try {
    const result = await getStudent360Profile(req.user, req.params.id);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, error: result.error.message });
    }
    if (sectionKey === 'progress') {
      return res.status(200).json({ success: true, subjectProgress: result.subjectProgress, videoAnalytics: result.videoAnalytics });
    }
    if (sectionKey === 'assessments') {
      return res.status(200).json({ success: true, attempts: result.attempts, summary: result.summary });
    }
    if (sectionKey === 'clinical') {
      return res.status(200).json({ success: true, clinical: result.clinical });
    }
    if (sectionKey === 'activity') {
      return res.status(200).json({ success: true, timeline: result.timeline, feedback: result.feedback, lexiAnalytics: result.lexiAnalytics });
    }
    return res.status(200).json({
      success: true,
      generatedAt: new Date().toISOString(),
      profile: result.profile,
      summary: result.summary,
      subjectProgress: result.subjectProgress,
      attempts: result.attempts,
      clinical: result.clinical,
      feedback: result.feedback.filter((f) => f.sharedWithStudent !== false)
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: `Failed to load student ${sectionKey}.`, details: error.message });
  }
};

export const addFacultyStudentFeedback = async (req, res) => {
  try {
    const result = await saveStudentFeedback(req.user, req.params.id, req.body);
    if (result.error) {
      return res.status(result.error.status).json({ success: false, error: result.error.message });
    }
    return res.status(201).json(result);
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to save faculty feedback.',
      details: error.message
    });
  }
};
