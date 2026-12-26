import crypto from 'crypto';
import mongoose from 'mongoose';
import { Question } from '../models/Question.js';
import { Attempt } from '../models/Attempt.js';
import { Chapter } from '../models/Chapter.js';
import { Subtopic } from '../models/Subtopic.js';
import { Course } from '../models/Course.js';
import { User } from '../models/User.js';
import { gradeOfficialQuestion } from '../services/officialAnswerKeyService.js';
import { invalidateInstitutionCaches } from '../services/syncEventService.js';
import {
  verifySubtopicAccess,
  verifyChapterFinalAccess,
  verifyCourseFinalAccess,
  handleAssessmentPassed,
  PASSING_PERCENTAGE
} from '../services/gatingService.js';

/**
 * Unbiased Fisher-Yates shuffle using cryptographic randomness.
 */
export const fisherYatesShuffle = (items) => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

/**
 * Randomize question options with stable unique option IDs (opt-0, opt-1, ...)
 * so correct answers are uniformly distributed without positional bias.
 */
export const randomizeQuestionOptions = (question) => {
  const rawOptions = Array.isArray(question.options) ? question.options : [];
  const indexedOptions = rawOptions.map((text, origIdx) => ({
    optionId: `opt_${String(question._id || 'q')}_${origIdx}`,
    origIdx,
    text
  }));
  const shuffled = fisherYatesShuffle(indexedOptions);
  const newAnswerIdx = shuffled.findIndex((o) => o.origIdx === Number(question.answer));

  return {
    ...question,
    options: shuffled.map((o) => o.text),
    optionIds: shuffled.map((o) => o.optionId),
    answer: newAnswerIdx >= 0 ? newAnswerIdx : question.answer,
    correctOptionId: newAnswerIdx >= 0 ? shuffled[newAnswerIdx].optionId : null
  };
};

// Get questions for a quiz/exam with server-side gating enforcement
export const getAssessmentQuestions = async (req, res) => {
  try {
    const { scopeType, scopeId } = req.params;

    if (!['subtopic', 'chapter', 'course'].includes(scopeType)) {
      return res.status(400).json({ success: false, error: 'Invalid scopeType' });
    }

    // 1. Verify progression gating for students
    if (req.user.role === 'student') {
      if (scopeType === 'subtopic') {
        const check = await verifySubtopicAccess(req.user.uid, scopeId);
        if (!check.allowed) {
          return res.status(403).json({ success: false, error: check.reason });
        }
      } else if (scopeType === 'chapter') {
        const check = await verifyChapterFinalAccess(req.user.uid, scopeId);
        if (!check.allowed) {
          return res.status(403).json({
            success: false,
            error: check.reason,
            missingCount: check.missingCount
          });
        }
      } else if (scopeType === 'course') {
        const check = await verifyCourseFinalAccess(req.user.uid, scopeId);
        if (!check.allowed) {
          return res.status(403).json({
            success: false,
            error: check.reason,
            missingCount: check.missingCount
          });
        }
      }
    }

    // 2. Fetch questions
    let queryFilter = { scopeType };
    if (scopeType === 'course') {
      queryFilter = { scopeType: 'course' };
    } else {
      queryFilter.scopeId = scopeId;
    }

    let questions = await Question.find(queryFilter).lean();

    // If chapter final has few direct questions, also pull representative subtopic questions
    if (scopeType === 'chapter' && questions.length < 5) {
      const subtopics = await Subtopic.find({ chapterId: scopeId });
      const subtopicIds = subtopics.map((s) => s._id);
      const subtopicQuestions = await Question.find({
        scopeType: 'subtopic',
        scopeId: { $in: subtopicIds }
      }).limit(10).lean();
      questions = [...questions, ...subtopicQuestions];
    }

    // If course final has few direct questions, sample from all chapters
    if (scopeType === 'course' && questions.length < 10) {
      const allQuestions = await Question.find().limit(20).lean();
      questions = allQuestions;
    }

    // Shuffle questions and options using unbiased Fisher-Yates randomization
    const randomizedQuestions = fisherYatesShuffle(questions).map(randomizeQuestionOptions);

    // For students: sanitize out answers & explanations to prevent cheating
    const isElevated = ['admin', 'faculty'].includes(req.user.role);
    const sanitizedQuestions = randomizedQuestions.map((q) => {
      if (isElevated) {
        return q;
      }
      const { answer, explanation, correctOptionId, ...studentView } = q;
      return studentView;
    });

    // Fetch scope title
    let scopeTitle = 'Assessment';
    if (scopeType === 'subtopic') {
      const sub = await Subtopic.findById(scopeId);
      if (sub) scopeTitle = sub.title;
    } else if (scopeType === 'chapter') {
      const ch = await Chapter.findById(scopeId);
      if (ch) scopeTitle = `Chapter ${ch.order}: ${ch.title} (Final Exam)`;
    } else if (scopeType === 'course') {
      scopeTitle = 'Comprehensive NCLEX Course Final';
    }

    return res.status(200).json({
      success: true,
      scopeType,
      scopeId,
      scopeTitle,
      passingPercentage: PASSING_PERCENTAGE,
      questions: sanitizedQuestions
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve assessment questions',
      details: error.message
    });
  }
};

// Submit assessment attempt with server-side validation and progress progression
export const submitAssessmentAttempt = async (req, res) => {
  try {
    const { scopeType, scopeId, answers, score, totalQuestions: reqTotal, percentage: reqPercentage, passed: reqPassed, topicTitle, timeSpentSeconds } = req.body;
    const studentId = req.user.uid || req.user.email || 'student';

    if (!scopeType || !scopeId || !Array.isArray(answers)) {
      return res.status(400).json({
        success: false,
        error: 'scopeType, scopeId, and answers array are required.'
      });
    }

    // 1. Verify gating on server only if scopeId is a valid ObjectId
    if (mongoose.Types.ObjectId.isValid(scopeId)) {
      if (scopeType === 'subtopic') {
        const check = await verifySubtopicAccess(studentId, scopeId);
        if (!check.allowed) {
          return res.status(403).json({ success: false, error: check.reason });
        }
      } else if (scopeType === 'chapter') {
        const check = await verifyChapterFinalAccess(studentId, scopeId);
        if (!check.allowed) {
          return res.status(403).json({ success: false, error: check.reason });
        }
      } else if (scopeType === 'course') {
        const check = await verifyCourseFinalAccess(studentId, scopeId);
        if (!check.allowed) {
          return res.status(403).json({ success: false, error: check.reason });
        }
      }
    }

    // 2. Fetch all relevant questions from database if they are valid ObjectIds
    const questionIds = answers.map((a) => a.questionId);
    const validQuestionObjectIds = questionIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    const questions = validQuestionObjectIds.length > 0 
      ? await Question.find({ _id: { $in: validQuestionObjectIds } }).lean() 
      : [];
    const questionMap = new Map(questions.map((q) => [q._id.toString(), q]));

    let correctCount = 0;
    let gradedOnServer = questions.length > 0;
    const evaluatedAnswers = answers.map((ans) => {
      const q = questionMap.get(String(ans.questionId));
      if (!q) {
        const official = gradeOfficialQuestion(ans.questionId, ans.selectedOption);
        if (official) {
          gradedOnServer = true;
          if (official.isCorrect) correctCount++;
          return official;
        }
        return {
          questionId: String(ans.questionId),
          selectedOption: typeof ans.selectedOption === 'number' ? ans.selectedOption : 0,
          correctOption: null,
          isCorrect: false
        };
      }

      // Authoritative server-side grading: support stable optionId or 0-based index
      const expectedOptionId = `opt_${String(q._id)}_${Number(q.answer)}`;
      const isCorrect = ans.selectedOptionId
        ? String(ans.selectedOptionId) === expectedOptionId
        : Number(ans.selectedOption) === Number(q.answer);
      if (isCorrect) correctCount++;

      return {
        questionId: String(q._id),
        selectedOption: ans.selectedOption,
        correctOption: q.answer,
        isCorrect,
        explanation: q.explanation,
        questionText: q.text,
        options: q.options
      };
    });

    const totalQuestions = Math.max(1, Number(reqTotal) || answers.length || 1);
    const finalScore = gradedOnServer ? correctCount : 0;
    const percentage = Number(((finalScore / totalQuestions) * 100).toFixed(1));
    const passed = percentage >= PASSING_PERCENTAGE;

    // 3. Store the attempt in MongoDB (strictly bind identity to verified req.user)
    const attempt = await Attempt.create({
      studentId: String(studentId),
      studentName: req.user.name || 'Nursing Student',
      studentEmail: req.user.email || '',
      scopeType,
      scopeId: String(scopeId),
      topicTitle: topicTitle || '',
      score: finalScore,
      totalQuestions,
      percentage,
      passed,
      timeSpentSeconds: timeSpentSeconds || 0,
      answers: evaluatedAnswers.map((a) => ({
        questionId: String(a.questionId),
        selectedOption: typeof a.selectedOption === 'number' ? a.selectedOption : 0,
        correctOption: a.correctOption,
        isCorrect: a.isCorrect
      })),
      timestamp: new Date()
    });

    // 4. If passed and valid ObjectId, advance progression state
    if (passed && mongoose.Types.ObjectId.isValid(scopeId)) {
      await handleAssessmentPassed(studentId, scopeType, scopeId);
    }

    await invalidateInstitutionCaches(req.user.collegeId || 'COLLEGE_001');

    return res.status(200).json({
      success: true,
      attemptId: attempt._id,
      score: finalScore,
      totalQuestions,
      percentage,
      passed,
      passingThreshold: PASSING_PERCENTAGE,
      feedback: passed
        ? 'Congratulations! You passed this assessment and unlocked the next phase.'
        : `Score is below ${PASSING_PERCENTAGE}%. Please review the clinical explanations below and try again.`,
      breakdown: evaluatedAnswers
    });
  } catch (error) {
    console.error('[Submit Assessment Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to submit assessment',
      details: error.message
    });
  }
};

// Get attempts history
export const getAttemptsHistory = async (req, res) => {
  try {
    const { studentId, scopeType, scopeId } = req.query;
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 250));
    const filter = {};

    if (req.user.role === 'student') {
      filter.studentId = req.user.uid;
    } else {
      if (req.user.role !== 'super_admin') {
        const institutionStudents = await User.find({
          role: 'student',
          collegeId: req.user.collegeId || 'COLLEGE_001'
        })
          .select('firebaseUid userId email _id')
          .lean();
        const allowedKeys = [];
        for (const s of institutionStudents) {
          if (s.firebaseUid) allowedKeys.push(String(s.firebaseUid));
          if (s.userId) allowedKeys.push(String(s.userId));
          if (s.email) allowedKeys.push(String(s.email).toLowerCase());
          allowedKeys.push(String(s._id));
        }
        filter.studentId = studentId
          ? (allowedKeys.includes(String(studentId)) ? String(studentId) : '__none__')
          : { $in: allowedKeys };
      } else if (studentId) {
        filter.studentId = studentId;
      }
    }

    if (scopeType) filter.scopeType = scopeType;
    if (scopeId) filter.scopeId = scopeId;

    const attempts = await Attempt.find(filter)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    // Batch-fetch student names and scope names to avoid N+1 queries
    const missingStudentIds = Array.from(new Set(
      attempts
        .filter((att) => (!att.studentName || att.studentName === 'Nursing Student') && att.studentId)
        .map((att) => att.studentId)
    ));
    const validObjectUserIds = missingStudentIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    const subtopicScopeIds = Array.from(new Set(
      attempts.filter((a) => a.scopeType === 'subtopic' && mongoose.Types.ObjectId.isValid(a.scopeId)).map((a) => a.scopeId)
    ));
    const chapterScopeIds = Array.from(new Set(
      attempts.filter((a) => a.scopeType === 'chapter' && mongoose.Types.ObjectId.isValid(a.scopeId)).map((a) => a.scopeId)
    ));

    const [users, subtopics, chapters] = await Promise.all([
      missingStudentIds.length > 0
        ? User.find({
            $or: [
              { firebaseUid: { $in: missingStudentIds } },
              { email: { $in: missingStudentIds } },
              ...(validObjectUserIds.length > 0 ? [{ _id: { $in: validObjectUserIds } }] : [])
            ]
          }).lean()
        : [],
      subtopicScopeIds.length > 0 ? Subtopic.find({ _id: { $in: subtopicScopeIds } }).lean() : [],
      chapterScopeIds.length > 0 ? Chapter.find({ _id: { $in: chapterScopeIds } }).lean() : []
    ]);

    const userByKey = new Map();
    users.forEach((u) => {
      if (u.firebaseUid) userByKey.set(u.firebaseUid, u);
      if (u.email) userByKey.set(u.email, u);
      userByKey.set(String(u._id), u);
    });
    const subtopicMap = new Map(subtopics.map((s) => [String(s._id), s]));
    const chapterMap = new Map(chapters.map((c) => [String(c._id), c]));

    const enhancedAttempts = attempts.map((att) => {
      let studentName = att.studentName || 'Nursing Student';
      let studentEmail = att.studentEmail || '';

      if ((!studentName || studentName === 'Nursing Student') && att.studentId) {
        const user = userByKey.get(att.studentId);
        if (user) {
          studentName = user.name || studentName;
          studentEmail = user.email || studentEmail;
        }
      }

      let scopeName = att.topicTitle || 'Assessment';
      if (mongoose.Types.ObjectId.isValid(att.scopeId)) {
        if (att.scopeType === 'subtopic') {
          const sub = subtopicMap.get(String(att.scopeId));
          if (sub) scopeName = sub.title;
        } else if (att.scopeType === 'chapter') {
          const ch = chapterMap.get(String(att.scopeId));
          if (ch) scopeName = `Chapter ${ch.order}: ${ch.title}`;
        } else if (att.scopeType === 'course') {
          scopeName = 'Comprehensive Course Final';
        }
      } else if (!att.topicTitle && att.scopeId) {
        scopeName = String(att.scopeId);
      }

      return {
        ...att,
        studentName,
        studentEmail,
        scopeName
      };
    });

    return res.status(200).json({
      success: true,
      count: enhancedAttempts.length,
      attempts: enhancedAttempts
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve assessment history',
      details: error.message
    });
  }
};

// Admin & Faculty: Add / Edit a question
export const upsertQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    const { scopeType, scopeId, text, options, answer, explanation, difficulty } = req.body;

    if (!scopeType || !scopeId || !text || !Array.isArray(options) || answer === undefined) {
      return res.status(400).json({
        success: false,
        error: 'scopeType, scopeId, text, options array, and answer index are required.'
      });
    }

    let question;
    if (id) {
      question = await Question.findByIdAndUpdate(
        id,
        { scopeType, scopeId, text, options, answer, explanation, difficulty },
        { new: true }
      );
    } else {
      question = await Question.create({
        scopeType,
        scopeId,
        text,
        options,
        answer,
        explanation,
        difficulty: difficulty || 'medium'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Question saved successfully.',
      question
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to save question',
      details: error.message
    });
  }
};

// Admin & Faculty: Delete a question
export const deleteQuestion = async (req, res) => {
  try {
    const { id } = req.params;
    await Question.findByIdAndDelete(id);
    return res.status(200).json({
      success: true,
      message: 'Question deleted successfully.'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete question',
      details: error.message
    });
  }
};

// Sync offline quiz attempts from client localStorage to MongoDB
export const syncOfflineAttempts = async (req, res) => {
  try {
    const { attempts = [] } = req.body;
    const studentId = req.user.uid || req.user.email || 'student';

    if (!Array.isArray(attempts) || attempts.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No offline attempts provided for synchronization',
        syncedCount: 0
      });
    }

    let syncedCount = 0;
    const boundedAttempts = attempts.slice(0, 50);
    for (const att of boundedAttempts) {
      const localId = att.id || att.localId || null;
      const scopeId = String(att.topicId || att.scopeId || 'general');
      const scopeType = ['subtopic', 'chapter', 'course'].includes(att.scopeType)
        ? att.scopeType
        : (scopeId.includes('grand-final') ? 'course' : 'chapter');

      // Check if this attempt is already recorded in MongoDB
      let existing = null;
      if (localId) {
        existing = await Attempt.findOne({ studentId, localId });
      }
      if (!existing && att.timestamp) {
        const timeWindowStart = new Date(new Date(att.timestamp).getTime() - 2000);
        const timeWindowEnd = new Date(new Date(att.timestamp).getTime() + 2000);
        existing = await Attempt.findOne({
          studentId,
          scopeId,
          timestamp: { $gte: timeWindowStart, $lte: timeWindowEnd }
        });
      }

      if (existing) {
        continue;
      }

      // Grade offline answers authoritatively on the server
      let serverScore = 0;
      const answers = Array.isArray(att.answers)
        ? att.answers.map((a, i) => {
            const qId = String(a.questionId || a.id || `q-${i}`);
            const selected = typeof a.selectedOption === 'number' ? a.selectedOption : (typeof a.studentAnswer === 'number' ? a.studentAnswer : 0);
            const official = gradeOfficialQuestion(qId, selected);
            if (official) {
              if (official.isCorrect) serverScore++;
              return {
                questionId: qId,
                selectedOption: selected,
                correctOption: official.correctOption,
                isCorrect: official.isCorrect
              };
            }
            return {
              questionId: qId,
              selectedOption: selected,
              correctOption: null,
              isCorrect: false
            };
          })
        : [];

      const totalQ = Math.max(1, Number(att.totalQuestions || answers.length || 1));
      const clampedScore = Math.min(totalQ, Math.max(0, serverScore));
      const computedPercentage = Number(((clampedScore / totalQ) * 100).toFixed(1));
      const computedPassed = computedPercentage >= PASSING_PERCENTAGE;

      await Attempt.create({
        studentId: String(studentId),
        localId,
        studentName: req.user.name || 'Nursing Student',
        studentEmail: req.user.email || '',
        scopeType,
        scopeId,
        topicTitle: att.topicTitle || scopeId,
        score: clampedScore,
        totalQuestions: totalQ,
        percentage: computedPercentage,
        passed: computedPassed,
        timeSpentSeconds: Math.max(0, Number(att.timeSpentSeconds || 0)),
        answers,
        timestamp: att.timestamp ? new Date(att.timestamp) : new Date()
      });

      syncedCount++;
    }

    return res.status(200).json({
      success: true,
      message: `Successfully synchronized ${syncedCount} offline quiz attempts to MongoDB`,
      syncedCount,
      totalSubmitted: attempts.length
    });
  } catch (error) {
    console.error('[Sync Offline Attempts Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to synchronize offline attempts',
      details: error.message
    });
  }
};
