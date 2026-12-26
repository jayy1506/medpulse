import mongoose from 'mongoose';
import { Attempt } from '../models/Attempt.js';
import { Progress } from '../models/Progress.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { Chapter } from '../models/Chapter.js';
import { Subtopic } from '../models/Subtopic.js';
import { Question } from '../models/Question.js';
import { NovaChatLog } from '../models/NovaChatLog.js';
import { NovaConversation } from '../models/NovaConversation.js';
import { CurriculumDraft } from '../models/CurriculumDraft.js';
import { getOrSetCache } from './redisCacheService.js';

const SUBJECT_BUCKETS = [
  { key: 'anatomy', label: 'Applied Anatomy', match: /anat/i, totalUnits: 12 },
  { key: 'physiology', label: 'Applied Physiology', match: /phys/i, totalUnits: 12 },
  { key: 'biochemistry', label: 'Clinical Biochemistry', match: /biochem|carb|lipid|protein|enzyme/i, totalUnits: 8 },
  { key: 'nutrition', label: 'Applied Nutrition', match: /nutr/i, totalUnits: 10 }
];

const classifySubject = (text = '') => {
  const found = SUBJECT_BUCKETS.find((b) => b.match.test(String(text)));
  return found ? found.key : 'general';
};

export const computeRuleBasedCompetency = ({ attempts = [], completedUnitIds = [] } = {}) => {
  const bySubject = Object.fromEntries(
    SUBJECT_BUCKETS.map((b) => [
      b.key,
      {
        subject: b.label,
        key: b.key,
        totalUnits: b.totalUnits,
        completedUnits: 0,
        attemptsCount: 0,
        totalScorePct: 0,
        averageAccuracy: 0,
        masteryLevel: 'Not Started'
      }
    ])
  );

  for (const unitId of completedUnitIds) {
    const subjKey = classifySubject(unitId);
    if (bySubject[subjKey]) {
      bySubject[subjKey].completedUnits += 1;
    }
  }

  const topicStats = new Map();
  const recentTrend = [];

  const sortedAttempts = [...attempts].sort(
    (a, b) => new Date(a.timestamp || a.createdAt || 0) - new Date(b.timestamp || b.createdAt || 0)
  );

  for (const att of sortedAttempts) {
    const pct = Number(att.percentage ?? 0);
    const label = att.topicTitle || att.scopeName || att.scopeId || 'Assessment';
    const subjKey = classifySubject(`${att.scopeId || ''} ${label}`);

    if (bySubject[subjKey]) {
      bySubject[subjKey].attemptsCount += 1;
      bySubject[subjKey].totalScorePct += pct;
    }

    const prev = topicStats.get(label) || { topic: label, subjectKey: subjKey, attempts: 0, totalPct: 0, passedCount: 0 };
    prev.attempts += 1;
    prev.totalPct += pct;
    if (att.passed || pct >= 75) prev.passedCount += 1;
    topicStats.set(label, prev);

    recentTrend.push({
      topic: label,
      percentage: pct,
      passed: Boolean(att.passed || pct >= 75),
      date: att.timestamp || att.createdAt || null
    });
  }

  const subjectMastery = Object.values(bySubject).map((s) => {
    const avg = s.attemptsCount > 0 ? Math.round(s.totalScorePct / s.attemptsCount) : 0;
    const unitPct = Math.min(100, Math.round((s.completedUnits / Math.max(1, s.totalUnits)) * 100));
    const masteryScore = s.attemptsCount > 0 ? Math.round(avg * 0.7 + unitPct * 0.3) : unitPct;
    let masteryLevel = 'Not Started';
    if (s.attemptsCount > 0 || s.completedUnits > 0) {
      masteryLevel = masteryScore >= 75 ? 'Mastered' : masteryScore >= 50 ? 'Developing' : 'Needs Focus';
    }
    return {
      subject: s.subject,
      key: s.key,
      completedUnits: s.completedUnits,
      totalUnits: s.totalUnits,
      attemptsCount: s.attemptsCount,
      averageAccuracy: avg,
      masteryScore,
      masteryLevel
    };
  });

  const topics = Array.from(topicStats.values()).map((t) => {
    const avgAccuracy = Math.round(t.totalPct / Math.max(1, t.attempts));
    return {
      topic: t.topic,
      subjectKey: t.subjectKey,
      attempts: t.attempts,
      averageAccuracy: avgAccuracy,
      status: avgAccuracy >= 75 ? 'Strong' : 'Weak'
    };
  });

  const weakTopics = topics.filter((t) => t.averageAccuracy < 75).sort((a, b) => a.averageAccuracy - b.averageAccuracy);
  const strongTopics = topics.filter((t) => t.averageAccuracy >= 75).sort((a, b) => b.averageAccuracy - a.averageAccuracy);

  const overallAccuracy =
    sortedAttempts.length > 0
      ? Math.round(sortedAttempts.reduce((sum, a) => sum + Number(a.percentage ?? 0), 0) / sortedAttempts.length)
      : 0;

  const recommendedRevision = weakTopics.slice(0, 3).map((w) => ({
    topic: w.topic,
    currentAccuracy: w.averageAccuracy,
    action: `Review ${w.topic} notes and retake the unit assessment to reach the 75% INC mastery benchmark.`
  }));

  return {
    disclaimer: 'Academic knowledge mastery indicator only — not a substitute for clinical competency certification.',
    overallAccuracy,
    totalAttempts: sortedAttempts.length,
    totalCompletedUnits: completedUnitIds.length,
    subjectMastery,
    weakTopics,
    strongTopics,
    recentTrend: recentTrend.slice(-10),
    recommendedRevision
  };
};

export const getStudentCompetencyReport = async (studentId) => {
  if (!studentId || mongoose.connection.readyState !== 1) {
    return computeRuleBasedCompetency({ attempts: [], completedUnitIds: [] });
  }
  return getOrSetCache(
    `competency_student:${String(studentId)}`,
    async () => {
      const [attempts, progressDocs] = await Promise.all([
        Attempt.find({ studentId: String(studentId) }).sort({ timestamp: -1 }).limit(100).lean(),
        Progress.find({ studentId: String(studentId), status: 'completed' }).lean()
      ]);
      const completedUnitIds = progressDocs.map((p) => String(p.subtopicId || p.chapterId || '')).filter(Boolean);
      return computeRuleBasedCompetency({ attempts, completedUnitIds });
    },
    60
  );
};

export const getCohortCompetencyReport = async (institutionId = null) => {
  if (mongoose.connection.readyState !== 1) {
    return {
      disclaimer: 'Academic knowledge mastery indicator only — not a substitute for clinical competency certification.',
      totalStudents: 0,
      studentsNeedingSupport: [],
      commonWeakTopics: [],
      averageCohortAccuracy: 0
    };
  }

  const scopeKey = institutionId || 'all';
  return getOrSetCache(
    `competency_cohort:${scopeKey}:summary`,
    async () => {
      const studentFilter = institutionId ? { role: 'student', collegeId: institutionId } : { role: 'student' };
      let attemptFilter = {};
      if (institutionId) {
        const tenantStudents = await User.find({ collegeId: institutionId, role: 'student' })
          .select('firebaseUid userId _id')
          .lean();
        const studentKeys = tenantStudents.flatMap((s) =>
          [s.firebaseUid, s.userId, String(s._id)].filter(Boolean)
        );
        attemptFilter = { studentId: { $in: studentKeys } };
      }

      const [studentsCount, attempts] = await Promise.all([
        User.countDocuments(studentFilter),
        Attempt.find(attemptFilter).sort({ timestamp: -1 }).limit(500).lean()
      ]);

      const byStudent = new Map();
      const topicAgg = new Map();

      for (const att of attempts) {
        const sid = String(att.studentId || '');
        const pct = Number(att.percentage ?? 0);
        const sEntry = byStudent.get(sid) || {
          studentId: sid,
          studentName: att.studentName || 'Student',
          studentEmail: att.studentEmail || '',
          attempts: 0,
          totalPct: 0
        };
        sEntry.attempts += 1;
        sEntry.totalPct += pct;
        byStudent.set(sid, sEntry);

        const topic = att.topicTitle || att.scopeId || 'Assessment';
        const tEntry = topicAgg.get(topic) || { topic, attempts: 0, totalPct: 0 };
        tEntry.attempts += 1;
        tEntry.totalPct += pct;
        topicAgg.set(topic, tEntry);
      }

      const studentsNeedingSupport = Array.from(byStudent.values())
        .map((s) => ({ ...s, averageAccuracy: Math.round(s.totalPct / Math.max(1, s.attempts)) }))
        .filter((s) => s.averageAccuracy < 75)
        .sort((a, b) => a.averageAccuracy - b.averageAccuracy)
        .slice(0, 15);

      const commonWeakTopics = Array.from(topicAgg.values())
        .map((t) => ({ topic: t.topic, attempts: t.attempts, averageAccuracy: Math.round(t.totalPct / Math.max(1, t.attempts)) }))
        .filter((t) => t.averageAccuracy < 75)
        .sort((a, b) => a.averageAccuracy - b.averageAccuracy)
        .slice(0, 10);

      const averageCohortAccuracy =
        attempts.length > 0
          ? Math.round(attempts.reduce((sum, a) => sum + Number(a.percentage ?? 0), 0) / attempts.length)
          : 0;

      return {
        disclaimer: 'Academic knowledge mastery indicator only — not a substitute for clinical competency certification.',
        totalStudents: studentsCount,
        totalAttemptsAnalyzed: attempts.length,
        averageCohortAccuracy,
        studentsNeedingSupport,
        commonWeakTopics
      };
    },
    60
  );
};

/**
 * Institutional Impact & Funding Readiness Summary (Real MongoDB counts, Redis cache-aside).
 * Zero fabricated metrics.
 */
export const getInstitutionalImpactReport = async (institutionId = null) => {
  if (mongoose.connection.readyState !== 1) {
    return {
      dataSource: 'offline_fallback',
      pilotBudgetTargetInr: 5000,
      generatedAt: new Date().toISOString(),
      users: { students: 0, faculty: 0, admins: 0 },
      curriculum: { courses: 0, chapters: 0, subtopics: 0, questions: 0, publishedDrafts: 0, pendingDrafts: 0 },
      assessments: { totalAttempts: 0, passedAttempts: 0, passRatePercent: 0 },
      aiUsage: { totalNovaQueries: 0, totalConversations: 0 }
    };
  }

  const scopeKey = institutionId || 'all';
  return getOrSetCache(
    `institutional_impact:${scopeKey}:summary`,
    async () => {
      const tenantUserFilter = institutionId ? { collegeId: institutionId } : {};
      let tenantIds = null;
      if (institutionId) {
        const tenantUsers = await User.find({ collegeId: institutionId })
          .select('firebaseUid userId _id')
          .lean();
        tenantIds = tenantUsers.flatMap((u) => [u.firebaseUid, u.userId, String(u._id)].filter(Boolean));
      }

      const [
        students,
        faculty,
        admins,
        courses,
        chapters,
        subtopics,
        questions,
        publishedDrafts,
        pendingDrafts,
        totalAttempts,
        passedAttempts,
        totalNovaQueries,
        totalConversations
      ] = await Promise.all([
        User.countDocuments({ ...tenantUserFilter, role: 'student' }),
        User.countDocuments({ ...tenantUserFilter, role: 'faculty' }),
        User.countDocuments({ ...tenantUserFilter, role: { $in: ['admin', 'super_admin'] } }),
        Course.countDocuments(),
        Chapter.countDocuments(),
        Subtopic.countDocuments(),
        Question.countDocuments(),
        CurriculumDraft.countDocuments({ status: 'published' }),
        CurriculumDraft.countDocuments({ status: 'pending_review' }),
        Attempt.countDocuments(tenantIds ? { studentId: { $in: tenantIds } } : {}),
        Attempt.countDocuments(tenantIds ? { studentId: { $in: tenantIds }, passed: true } : { passed: true }),
        NovaChatLog.countDocuments(tenantIds ? { userId: { $in: tenantIds } } : {}),
        NovaConversation.countDocuments(tenantIds ? { userId: { $in: tenantIds } } : {})
      ]);

      const passRatePercent = totalAttempts > 0 ? Math.round((passedAttempts / totalAttempts) * 100) : 0;

      return {
        dataSource: 'mongodb_live',
        pilotBudgetTargetInr: 5000,
        generatedAt: new Date().toISOString(),
        users: { students, faculty, admins },
        curriculum: { courses, chapters, subtopics, questions, publishedDrafts, pendingDrafts },
        assessments: { totalAttempts, passedAttempts, passRatePercent },
        aiUsage: { totalNovaQueries, totalConversations }
      };
    },
    120
  );
};
