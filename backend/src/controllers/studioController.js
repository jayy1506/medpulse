import mongoose from 'mongoose';
import { CurriculumDraft } from '../models/CurriculumDraft.js';
import { Question } from '../models/Question.js';
import { Chapter } from '../models/Chapter.js';
import { User } from '../models/User.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { generateGeminiContent } from '../services/geminiClient.js';
import { getCohortCompetencyReport } from '../services/competencyService.js';

const VALID_DRAFT_TYPES = ['question', 'model_answer', 'flashcard', 'summary'];
const VALID_PROGRAMS = ['ANM', 'GNM', 'B.Sc. Nursing', 'Post Basic B.Sc. Nursing', 'M.Sc. Nursing'];

const extractJsonObject = (rawText = '') => {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return null;
  }
  try {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  } catch {
    return null;
  }
};

const buildDraftPrompt = ({ draftType, subject, topic, difficulty, marks, sourceText }) => {
  const contextLine = sourceText ? `Reference Excerpt:\n${sourceText.slice(0, 2000)}\n` : '';
  if (draftType === 'question') {
    return [
      `You are a nursing education professor creating an NCLEX/B.Sc. Nursing MCQ draft for faculty review.`,
      `Subject: ${subject}`,
      `Topic: ${topic}`,
      `Difficulty: ${difficulty || 'medium'}`,
      contextLine,
      `Return ONLY valid JSON with this exact schema:`,
      `{"text":"question stem","options":["option A","option B","option C","option D"],"answer":0,"explanation":"concise clinical rationale","difficulty":"${difficulty || 'medium'}"}`
    ].join('\n');
  }
  if (draftType === 'flashcard') {
    return [
      `You are a nursing education professor creating a high-yield study flashcard draft for faculty review.`,
      `Subject: ${subject}`,
      `Topic: ${topic}`,
      contextLine,
      `Return ONLY valid JSON with this exact schema:`,
      `{"front":"concise clinical prompt or question","back":"accurate nursing answer and key clinical pearl"}`
    ].join('\n');
  }
  if (draftType === 'model_answer') {
    return [
      `You are a nursing examination evaluator creating an academic model answer draft for faculty review.`,
      `Subject: ${subject}`,
      `Topic/Question: ${topic}`,
      `Allocated Marks: ${marks || 5}`,
      contextLine,
      `Return ONLY valid JSON with this exact schema:`,
      `{"content":"structured markdown model answer calibrated to ${marks || 5} marks","marks":${Number(marks) || 5}}`
    ].join('\n');
  }
  return [
    `You are a nursing professor creating a structured chapter summary draft for faculty review.`,
    `Subject: ${subject}`,
    `Topic: ${topic}`,
    contextLine,
    `Return ONLY valid JSON with this exact schema:`,
    `{"content":"concise structured markdown summary with learning objectives and clinical takeaways"}`
  ].join('\n');
};

const validateDraftPayload = (draftType, parsed) => {
  if (!parsed || typeof parsed !== 'object') return false;
  if (draftType === 'question') {
    return (
      typeof parsed.text === 'string' &&
      parsed.text.trim().length > 5 &&
      Array.isArray(parsed.options) &&
      parsed.options.length >= 2 &&
      Number.isInteger(parsed.answer) &&
      parsed.answer >= 0 &&
      parsed.answer < parsed.options.length
    );
  }
  if (draftType === 'flashcard') {
    return typeof parsed.front === 'string' && parsed.front.trim().length > 0 &&
      typeof parsed.back === 'string' && parsed.back.trim().length > 0;
  }
  return typeof parsed.content === 'string' && parsed.content.trim().length > 10;
};

const getAllowedSubjectsForActor = async (actor) => {
  if (!actor || actor.role === 'admin' || actor.role === 'super_admin') return [];
  const userDoc = await User.findOne({
    $or: [{ firebaseUid: actor.uid }, { userId: actor.uid }, { email: actor.email }]
  })
    .select('allowedSubjects')
    .lean();
  return Array.isArray(userDoc?.allowedSubjects) ? userDoc.allowedSubjects.filter(Boolean) : [];
};

const canFacultyAccessSubject = (actor, allowedSubjects, subject, createdByUid) => {
  if (actor.role === 'admin' || actor.role === 'super_admin') return true;
  if (createdByUid && createdByUid === actor.uid) return true;
  if (!allowedSubjects || allowedSubjects.length === 0) return true;
  return allowedSubjects.some((s) => s.toLowerCase() === String(subject || '').toLowerCase());
};

/**
 * GET /api/studio/overview
 * Returns assigned subjects, draft counts, and cohort summary for MedPulse Studio.
 */
export const getStudioOverview = async (req, res) => {
  try {
    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    const institutionId = req.user.role === 'super_admin' ? null : (req.user.collegeId || 'COLLEGE_001');
    const tenantFilter = institutionId ? { institutionId } : {};
    const subjectFilter = allowedSubjects.length > 0 ? { ...tenantFilter, subject: { $in: allowedSubjects } } : tenantFilter;

    const [pendingCount, approvedCount, publishedCount, rejectedCount, chapterCount, cohort] = await Promise.all([
      CurriculumDraft.countDocuments({ ...subjectFilter, status: 'pending_review' }),
      CurriculumDraft.countDocuments({ ...subjectFilter, status: 'approved' }),
      CurriculumDraft.countDocuments({ ...subjectFilter, status: 'published' }),
      CurriculumDraft.countDocuments({ ...subjectFilter, status: 'rejected' }),
      Chapter.countDocuments(),
      getCohortCompetencyReport(institutionId)
    ]);

    return res.status(200).json({
      success: true,
      overview: {
        assignedSubjects: allowedSubjects,
        chapterCount,
        draftCounts: {
          pending_review: pendingCount,
          approved: approvedCount,
          published: publishedCount,
          rejected: rejectedCount
        },
        cohortSummary: {
          totalStudentsWithActivity: cohort?.totalStudents ?? 0,
          averageAccuracyPercent: cohort?.averageCohortAccuracy ?? 0,
          totalAttemptsEvaluated: cohort?.totalAttemptsAnalyzed ?? 0
        }
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load MedPulse Studio overview', details: error.message });
  }
};

/**
 * GET /api/studio/drafts
 * Lists AI-generated and faculty-authored drafts in the review queue.
 */
export const listDrafts = async (req, res) => {
  try {
    const { status, draftType, subject, program, limit = 30 } = req.query;
    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    const filter = {};

    if (req.user.role !== 'super_admin') {
      filter.institutionId = req.user.collegeId || 'COLLEGE_001';
    }
    if (status && ['pending_review', 'approved', 'published', 'rejected'].includes(status)) {
      filter.status = status;
    }
    if (draftType && VALID_DRAFT_TYPES.includes(draftType)) {
      filter.draftType = draftType;
    }
    if (subject) {
      filter.subject = subject;
    }
    if (program && VALID_PROGRAMS.includes(program)) {
      filter.program = program;
    }
    if (req.user.role === 'faculty' && allowedSubjects.length > 0) {
      filter.$or = [{ subject: { $in: allowedSubjects } }, { 'createdBy.uid': req.user.uid }];
    }

    const parsedLimit = Math.min(Math.max(Number(limit) || 30, 1), 50);
    const drafts = await CurriculumDraft.find(filter).sort({ createdAt: -1 }).limit(parsedLimit).lean();

    return res.status(200).json({ success: true, drafts });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to list studio drafts', details: error.message });
  }
};

/**
 * POST /api/studio/drafts/generate
 * Generates a structured AI draft that always enters pending_review before publication.
 */
export const generateAiDraft = async (req, res) => {
  try {
    const { draftType = 'question', subject = 'Biochemistry', program = 'B.Sc. Nursing', topic, scopeType = 'chapter', scopeId = null, difficulty = 'medium', marks = 5, sourceText = '' } = req.body || {};

    if (!VALID_DRAFT_TYPES.includes(draftType)) {
      return res.status(400).json({ success: false, error: 'Invalid draftType.' });
    }
    if (!topic || String(topic).trim().length < 3) {
      return res.status(400).json({ success: false, error: 'Topic must be at least 3 characters.' });
    }

    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    if (!canFacultyAccessSubject(req.user, allowedSubjects, subject, req.user.uid)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Subject is outside your assigned faculty scope.' });
    }

    const prompt = buildDraftPrompt({ draftType, subject, topic: String(topic).trim(), difficulty, marks, sourceText });
    const aiResult = await generateGeminiContent({ prompt, temperature: 0.25, maxOutputTokens: 900 });
    if (!aiResult || !aiResult.text) {
      return res.status(503).json({ success: false, error: 'AI draft generation is temporarily unavailable. Please try again.' });
    }

    const parsed = extractJsonObject(aiResult.text);
    if (!validateDraftPayload(draftType, parsed)) {
      return res.status(502).json({ success: false, error: 'AI returned an invalid draft structure. Please retry.' });
    }

    const draft = await CurriculumDraft.create({
      institutionId: req.user.collegeId || 'COLLEGE_001',
      program: VALID_PROGRAMS.includes(program) ? program : 'B.Sc. Nursing',
      draftType,
      status: 'pending_review',
      subject: String(subject).trim(),
      scopeType,
      scopeId: scopeId && mongoose.Types.ObjectId.isValid(scopeId) ? scopeId : null,
      title: String(topic).trim().slice(0, 140),
      sourceExcerpt: String(sourceText || '').slice(0, 2000),
      payload: parsed,
      aiGenerated: true,
      aiModel: aiResult.model || 'gemini',
      createdBy: {
        uid: req.user.uid,
        name: req.user.name || req.user.email || 'Faculty',
        email: req.user.email || '',
        role: req.user.role
      }
    });

    return res.status(201).json({ success: true, draft });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to generate AI draft', details: error.message });
  }
};

/**
 * PATCH /api/studio/drafts/:id/review
 * Explicit faculty/admin review gate: approve, publish (to Question bank for MCQs), or reject.
 */
export const reviewDraft = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, reviewNotes = '', payload } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid draft ID.' });
    }
    if (!['approve', 'publish', 'reject'].includes(action)) {
      return res.status(400).json({ success: false, error: 'Action must be approve, publish, or reject.' });
    }

    const draft = await CurriculumDraft.findById(id);
    if (!draft) {
      return res.status(404).json({ success: false, error: 'Draft not found.' });
    }
    if (req.user.role !== 'super_admin' && (draft.institutionId || 'COLLEGE_001') !== (req.user.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution draft review denied.' });
    }

    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    if (!canFacultyAccessSubject(req.user, allowedSubjects, draft.subject, draft.createdBy?.uid)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Draft is outside your assigned subject scope.' });
    }

    if (payload && typeof payload === 'object') {
      if (!validateDraftPayload(draft.draftType, payload)) {
        return res.status(400).json({ success: false, error: 'Updated draft payload is invalid.' });
      }
      draft.payload = payload;
    }

    if (action === 'publish' && draft.draftType === 'question') {
      let targetScopeId = draft.scopeId;
      if (!targetScopeId) {
        const firstChapter = await Chapter.findOne().sort({ order: 1 }).select('_id').lean();
        targetScopeId = firstChapter?._id || new mongoose.Types.ObjectId();
      }
      const createdQuestion = await Question.create({
        scopeType: draft.scopeType || 'chapter',
        scopeId: targetScopeId,
        text: draft.payload.text,
        options: draft.payload.options,
        answer: Number(draft.payload.answer),
        explanation: draft.payload.explanation || '',
        difficulty: ['easy', 'medium', 'hard'].includes(draft.payload.difficulty) ? draft.payload.difficulty : 'medium'
      });
      draft.publishedQuestionId = createdQuestion._id;
    }

    draft.status = action === 'reject' ? 'rejected' : action === 'publish' ? 'published' : 'approved';
    draft.reviewedBy = {
      uid: req.user.uid,
      name: req.user.name || req.user.email || 'Reviewer',
      email: req.user.email || '',
      reviewedAt: new Date(),
      reviewNotes: String(reviewNotes || '').slice(0, 500)
    };
    await draft.save();

    await AdminAuditLog.create({
      adminId: req.user.uid,
      adminEmail: req.user.email || '',
      targetUserId: draft._id.toString(),
      action: `STUDIO_DRAFT_${draft.status.toUpperCase()}`,
      updatedValues: { draftType: draft.draftType, subject: draft.subject, status: draft.status },
      result: 'success',
      ipAddress: req.ip || ''
    }).catch(() => {});

    return res.status(200).json({ success: true, draft });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to review draft', details: error.message });
  }
};

/**
 * DELETE /api/studio/drafts/:id
 * Allows draft creator or admin to remove an unpublished draft.
 */
export const deleteDraft = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid draft ID.' });
    }
    const draft = await CurriculumDraft.findById(id);
    if (!draft) {
      return res.status(404).json({ success: false, error: 'Draft not found.' });
    }
    if (req.user.role !== 'super_admin' && (draft.institutionId || 'COLLEGE_001') !== (req.user.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution draft deletion denied.' });
    }

    const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
    if (!isAdmin && draft.createdBy?.uid !== req.user.uid) {
      return res.status(403).json({ success: false, error: 'Forbidden: Only the draft author or an administrator can delete this draft.' });
    }
    if (draft.status === 'published') {
      return res.status(400).json({ success: false, error: 'Published drafts cannot be deleted from the review queue.' });
    }

    await CurriculumDraft.deleteOne({ _id: id });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to delete draft', details: error.message });
  }
};
