import crypto from 'crypto';
import mongoose from 'mongoose';
import { classifyScope, CANNED_REPLIES, evaluateOfflineHeuristics } from '../services/novaScopeService.js';
import { retrieveCurriculumChunks } from '../services/novaRetrievalService.js';
import { streamAiChat, getAiProvidersHealth } from '../services/geminiClient.js';
import { NovaChatLog } from '../models/NovaChatLog.js';
import { NovaConversation } from '../models/NovaConversation.js';
import { ModelAnswer } from '../models/ModelAnswer.js';
import { getCached, setCached, getOrSetCache, deleteCached } from '../services/redisCacheService.js';
import { getStudentCompetencyReport } from '../services/competencyService.js';
import {
  indexUploadedCurriculumFile,
  listIndexedCurriculumMaterials,
  deleteCurriculumContent,
  seedCanonicalCurriculum
} from '../services/novaContentService.js';

const MODEL_ANSWER_PROMPT_VERSION = 'v1';
const inFlightModelAnswers = new Map();

export const NOVA_PEDAGOGICAL_MODES = {
  teach_me: 'Teach Me: Explain step-by-step from foundational nursing concepts to clinical application with clear headings.',
  simplify: 'Simplify: Use plain, easy-to-memorize English, short bullet points, and everyday clinical analogies.',
  quiz_me: 'Quiz Me: Ask 2-3 NCLEX-style formative check questions on the topic and wait or provide brief answer keys at the bottom.',
  viva_practice: 'Viva Practice: Act as a nursing practical examiner asking focused viva-voce questions with expected concise responses.',
  revision: 'Revision: Condense into high-yield rapid-revision bullet points, mnemonics, and exam keywords.',
  clinical_case: 'Clinical Case: Frame the concept around a synthetic educational patient scenario (Assessment, Diagnosis, Planning, Intervention, Evaluation).',
  exam_preparation: 'Exam Preparation: Structure for university theory exams with definition, classification, pathophysiology, and nursing management.',
  socratic: 'Socratic Learning: Guide the student with probing clinical reasoning questions rather than giving everything away at once.',
  sbar_practice: 'SBAR Practice: Organize clinical communication into Situation, Background, Assessment, and Recommendation.',
  flashcards: 'Flashcard Generation: Output 4-6 concise Front/Back active-recall flashcards.'
};

export const buildModeInstruction = (mode = 'teach_me') => {
  const key = String(mode || 'teach_me').toLowerCase();
  return NOVA_PEDAGOGICAL_MODES[key] || NOVA_PEDAGOGICAL_MODES.teach_me;
};

export const buildMarksGuidance = (marks = 5) => {
  const m = Number(marks) || 5;
  if (m <= 2) {
    return '2 marks: Provide a concise, high-yield definition and 2-4 crisp bulleted key points (approx. 60-100 words).';
  }
  if (m <= 3) {
    return '3 marks: Provide a clear definition with a short explanation and 4-5 relevant examination points (approx. 100-150 words).';
  }
  if (m <= 5) {
    return '5 marks: Provide a structured explanation with clear headings, key points, clinical relevance, and an ASCII/text flowchart or comparison table where applicable (approx. 250-350 words).';
  }
  if (m <= 10) {
    return '10 marks: Provide a detailed university-level answer with definition, introduction, classification, pathophysiology/mechanism, clinical features, nursing management/interventions, ASCII diagram/table, and exam keywords (approx. 500-750 words).';
  }
  return '15 marks: Provide a comprehensive long-form university examination answer covering all relevant sections (definition, introduction, classification, causes, risk factors, pathophysiology, signs & symptoms, diagnostic evaluation, medical & nursing management, prevention, ASCII flowchart/table, clinical example, keywords, and conclusion).';
};

export const buildModelAnswerCacheKey = ({ questionId, marks, subject, unit, modelVersion }) => {
  const raw = `${questionId}|${marks}|${subject}|${unit}|${MODEL_ANSWER_PROMPT_VERSION}|${modelVersion}`;
  return `eeqb_model_answer:${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32)}`;
};

export const buildModelAnswerPrompt = ({ question, subject, unit, marks }) => {
  const marksGuidance = buildMarksGuidance(marks);
  return `Act as an experienced nursing professor and university examination evaluator.

Question: ${question}

Subject: ${subject}

Unit: ${unit}

Marks: ${marks}

Marking Depth Requirement: ${marksGuidance}

Generate an accurate, university-level, examination-oriented model answer for a nursing student.
Adjust the answer length and depth strictly according to the allocated marks.

Include the following wherever academically relevant (skip sections that do not apply to this specific question or mark allocation):
- Definition
- Introduction
- Classification
- Causes
- Risk factors
- Signs and symptoms
- Pathophysiology
- Diagnostic evaluation
- Treatment and management
- Nursing management
- Nursing interventions
- Prevention
- Diagrams and flowcharts (use clean Markdown tables or ASCII/Mermaid-style text flowcharts)
- Tables and comparisons
- Clinical examples
- Important examination keywords
- Conclusion

Use simple, understandable English while maintaining correct medical terminology.
Do not include unnecessary sections or fabricate clinical facts, references, or drug dosages. Clearly distinguish educational examination content from patient-specific medical advice.`;
};

const logNovaChat = (student, fields) => {
  if (!student?.uid) return;
  NovaChatLog.create({
    userId: student.uid || String(student.id || student._id),
    userEmail: student.email || '',
    role: student.role || 'student',
    subject: fields.subject || 'All',
    chapter: fields.chapter || '',
    query: fields.query,
    scope: fields.scope,
    response: fields.response,
    retrievedChunkIds: fields.retrievedChunkIds || [],
    citations: fields.citations || [],
    latencyMs: fields.latencyMs
  }).catch((err) => console.warn('[NovaChatLog Error]:', err.message));
};

const initSSE = (res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (res.flushHeaders) res.flushHeaders();
  return (data) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    }
  };
};

export const NOVA_STUDY_SYSTEM_PROMPT = `You are Lexi (Lexi Intelligence), the educational nursing AI assistant for GyaanLab MedPulse (School of Nursing Intelligence).
Your role is to help nursing students master Anatomy, Physiology, Clinical Biochemistry, Applied Nutrition, and BSc Nursing examination topics.

CORE RULES:
1. When Verified Course Excerpts are provided below, prioritize them as your primary source and cite them at the end (Subject, Chapter, Section, Page).
2. If no excerpts match or they are partial, answer accurately using established nursing and medical educational knowledge.
3. Never hallucinate facts, references, statistics, lab ranges, or clinical guidelines. If reliable information is unavailable or uncertain, state that clearly.
4. If the user's question is genuinely ambiguous or underspecified, ask a concise clarifying question before giving a broad answer.
5. Match answer length and detail to the question. Avoid unnecessary introductions, filler, and repetitive explanations.
6. Stay strictly within the current conversation context. Never mention external model providers.
7. Never present yourself as a licensed medical professional or provide unsupervised real-world clinical decision-making.`;

/**
 * Streaming SSE Chat Endpoint for Nova
 * POST /api/nova/chat
 * Body: { messages?: Array<{role, content}>, query?: string, subject?: string, chapter?: string, allChapters?: boolean }
 */
const persistConversationTurn = async ({
  userId,
  conversationId,
  title,
  subject,
  modelAnswerContext,
  userText,
  assistantText,
  citations = [],
  isModelAnswer = false
}) => {
  if (!userId || !conversationId || mongoose.connection.readyState !== 1) return;
  try {
    const now = Date.now();
    const newMsgs = [
      { id: `msg_u_${now}`, role: 'user', content: userText, timestamp: now },
      { id: `msg_a_${now}`, role: 'assistant', content: assistantText, citations, isModelAnswer, timestamp: now + 1 }
    ];
    await NovaConversation.findOneAndUpdate(
      { conversationId, userId },
      {
        $setOnInsert: {
          conversationId,
          userId,
          title: title || userText.slice(0, 40),
          subject: subject || 'All',
          modelAnswerContext: modelAnswerContext || null
        },
        $push: { messages: { $each: newMsgs } }
      },
      { upsert: true, new: true }
    );
    await deleteCached(`nova_convs:${userId}`);
  } catch (err) {
    console.warn('[NovaConversation Persist Warning]:', err.message);
  }
};

export const handleGetNovaHealth = (req, res) => {
  return res.status(200).json({
    success: true,
    providers: getAiProvidersHealth()
  });
};

export const handleListNovaConversations = async (req, res) => {
  try {
    const userId = String(req.user?.uid || req.user?._id || req.user?.id || '');
    if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (mongoose.connection.readyState !== 1) return res.status(200).json({ success: true, conversations: [] });

    const conversations = await getOrSetCache(
      `nova_convs:${userId}`,
      async () =>
        NovaConversation.find({ userId })
          .sort({ updatedAt: -1 })
          .limit(40)
          .select('conversationId title subject modelAnswerContext messages updatedAt createdAt')
          .lean(),
      60
    );
    return res.status(200).json({ success: true, conversations });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const handleDeleteNovaConversation = async (req, res) => {
  try {
    const userId = String(req.user?.uid || req.user?._id || req.user?.id || '');
    if (!userId) return res.status(401).json({ success: false, error: 'Unauthorized' });
    if (mongoose.connection.readyState === 1) {
      await NovaConversation.deleteOne({ conversationId: req.params.id, userId });
      await deleteCached(`nova_convs:${userId}`);
    }
    return res.status(200).json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const handleNovaChatStream = async (req, res) => {
  const startTime = Date.now();
  const student = req.user;

  // 1. Authentication Guard (Verified by middleware)
  if (!student || !student.uid) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Authentication required.'
    });
  }

    const {
      messages,
      query: directQuery,
      conversationId = '',
      subject = 'All',
      chapter = '',
      allChapters = false,
      modelAnswerContext = null,
      mode = 'teach_me',
      language = 'en'
    } = req.body;

  // Extract student query
  let userQuery = (directQuery || '').trim();
  if (!userQuery && Array.isArray(messages) && messages.length > 0) {
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    userQuery = lastUserMsg?.content?.trim() || '';
  }

  if (!userQuery) {
    return res.status(400).json({
      success: false,
      error: 'Query or messages array with at least one user message is required.'
    });
  }

  // Set SSE Headers
  const sendSSE = initSSE(res);

  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    sendSSE({ status: 'Lexi is analyzing your question...' });

    // 2. Scope Gate (always run injection/medical safety heuristics; allow EEQB follow-ups)
    const heuristicCheck = evaluateOfflineHeuristics(userQuery);
    if (heuristicCheck === 'out_of_scope' || heuristicCheck === 'unsafe_personal_medical') {
      const cannedReply = CANNED_REPLIES[heuristicCheck];
      sendSSE({ token: cannedReply });
      sendSSE({
        done: true,
        scope: heuristicCheck,
        fullText: cannedReply,
        citations: [],
        specialNotice: true
      });
      return res.end();
    }

    const scopeResult = modelAnswerContext?.question
      ? { scope: 'in_scope', cannedReply: null }
      : await classifyScope(userQuery);
    const scope = scopeResult.scope;

    // Handle anything other than in_scope immediately with exact required replies
    if (scope !== 'in_scope') {
      const cannedReply = scopeResult.cannedReply || CANNED_REPLIES[scope] || CANNED_REPLIES.out_of_scope;
      sendSSE({ token: cannedReply });

      // Persist to MongoDB ChatLog
      logNovaChat(student, {
        subject,
        chapter,
        query: userQuery,
        scope,
        response: cannedReply,
        latencyMs: Date.now() - startTime
      });

      sendSSE({
        done: true,
        scope,
        fullText: cannedReply,
        citations: [],
        specialNotice: scope === 'out_of_scope' || scope === 'unsafe_personal_medical'
      });
      return res.end();
    }

    // 3. Retrieval Engine (supports ADAPTIVE_RAG_ENABLED feature flag with K = 0,3,5,8,15)
    sendSSE({ status: 'Lexi is searching course material...' });

    const adaptiveEnabled = process.env.ADAPTIVE_RAG_ENABLED === 'true';
    const retrievalQuery = modelAnswerContext?.question ? `${modelAnswerContext.question} ${userQuery}` : userQuery;
    const baseTopK = adaptiveEnabled
      ? (userQuery.trim().split(/\s+/).length <= 3 ? 3 : modelAnswerContext ? 8 : 5)
      : 4;

    let retrievalResult = await retrieveCurriculumChunks({
      query: retrievalQuery,
      subject: modelAnswerContext?.subject || subject,
      chapter: modelAnswerContext?.unit || chapter,
      allChapters: Boolean(allChapters) || Boolean(modelAnswerContext) || true,
      topK: baseTopK,
      minSimilarity: 0.22
    });

    if (adaptiveEnabled && (!retrievalResult.chunks?.length || (retrievalResult.chunks[0]?.score ?? 0) < 0.3)) {
      retrievalResult = await retrieveCurriculumChunks({
        query: retrievalQuery,
        subject: 'All',
        chapter: '',
        allChapters: true,
        topK: 15,
        minSimilarity: 0.15
      });
    }

    // 4. Answer Generation: Assemble strict prompt and stream
    sendSSE({ status: 'Lexi is generating your clinical explanation...' });

    const contextFormatted = (retrievalResult.chunks || [])
      .map((c, i) => `[Source ${i + 1} | ${c.subject} - Chapter: ${c.chapter} | Section: ${c.subtopic || 'General'} | Page ${c.pageNumber}]\n${c.text}`)
      .join('\n\n');

    const recentHistory = Array.isArray(messages)
      ? messages
          .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim())
          .slice(-6)
          .map((m) => `${m.role === 'user' ? 'Student' : 'Nova'}: ${m.content.trim().slice(0, 1800)}`)
          .join('\n\n')
      : '';

    const eeqbHeader = modelAnswerContext?.question
      ? `ACTIVE EEQB EXAMINATION CONTEXT:
- Subject: ${modelAnswerContext.subject || subject}
- Unit: ${modelAnswerContext.unit || chapter || 'General'}
- Marks: ${modelAnswerContext.marks || 5}
- Original Question: ${modelAnswerContext.question}
`
      : '';

    let weakTopicsLine = '';
    if (student?.role === 'student' && student?.uid) {
      try {
        const comp = await getStudentCompetencyReport(student.uid);
        if (comp?.weakTopics?.length > 0) {
          weakTopicsLine = `STUDENT LEARNING CONTEXT (Weak Topics to reinforce if relevant): ${comp.weakTopics
            .slice(0, 3)
            .map((t) => `${t.topic} (${t.averageAccuracy}%)`)
            .join(', ')}\n\n`;
        }
      } catch {
        // Non-blocking personalization
      }
    }

    const langMap = {
      en: 'Respond in clear academic English.',
      hi: 'Respond in clear Hindi (Devanagari) while keeping essential medical/nursing terms in English in parentheses.',
      hinglish: 'Respond in natural Hinglish (conversational Hindi-English mix) while keeping accurate medical/nursing terminology.'
    };
    const languageDirective = langMap[String(language || 'en').toLowerCase()] || langMap.en;
    const modeDirective = `PEDAGOGICAL MODE: ${buildModeInstruction(mode)}\nLANGUAGE: ${languageDirective}`;
    const promptWithContext = `${eeqbHeader}${weakTopicsLine}${contextFormatted ? `VERIFIED COURSE EXCERPTS:\n${contextFormatted}\n\n` : ''}${recentHistory ? `RECENT CONVERSATION HISTORY:\n${recentHistory}\n\n` : ''}STUDENT FOLLOW-UP / QUESTION:
${userQuery}`;

    let fullAnswer = '';
    const geminiResult = await streamAiChat({
      messages: [{ role: 'user', content: promptWithContext }],
      systemPrompt: `${NOVA_STUDY_SYSTEM_PROMPT}\n\n${modeDirective}`,
      temperature: 0.2,
      query: userQuery,
      marks: modelAnswerContext?.marks || 0,
      isModelAnswer: Boolean(modelAnswerContext),
      signal: abortController.signal,
      onToken: (token) => {
        fullAnswer += token;
        sendSSE({ token });
      }
    });

    const finalAnswer = fullAnswer || geminiResult.text || '';
    const latencyMs = Date.now() - startTime;

    // 5. Citations & Logging
    const chunkIds = retrievalResult.chunks.map(c => c.chunkId || String(c._id));

    if (student?.uid) {
      logNovaChat(student, {
        subject,
        chapter,
        query: userQuery,
        scope: 'in_scope',
        response: finalAnswer,
        retrievedChunkIds: chunkIds,
        citations: retrievalResult.citations,
        latencyMs
      });
      if (conversationId) {
        persistConversationTurn({
          userId: String(student.uid),
          conversationId,
          title: userQuery.slice(0, 40),
          subject,
          modelAnswerContext,
          userText: userQuery,
          assistantText: finalAnswer,
          citations: retrievalResult.citations
        });
      }
    }

    sendSSE({
      done: true,
      scope: 'in_scope',
      fullText: finalAnswer,
      citations: retrievalResult.citations,
      model: geminiResult.model || 'gemini-3.5-flash',
      provider: geminiResult.provider || 'gemini'
    });

    res.end();
  } catch (err) {
    if (abortController.signal.aborted) return;
    console.error('[Nova Chat Error]:', err);

    if (!res.writableEnded) {
      sendSSE({ error: 'Connection interrupted. Please click Retry to ask Nova again.' });
      res.end();
    }
  }
};

/**
 * Dedicated EEQB Model Answer SSE Generator with Redis + MongoDB Caching & Deduplication
 * POST /api/nova/model-answer
 */
export const handleNovaModelAnswer = async (req, res) => {
  const startTime = Date.now();
  const student = req.user;

  if (!student || !student.uid) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Authentication required.'
    });
  }

  const {
    questionId,
    question,
    subject = 'Nursing',
    unit = 'General',
    marks = 5,
    forceRefresh = false
  } = req.body || {};

  if (!question || typeof question !== 'string' || !question.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Question text is required to generate a model answer.'
    });
  }

  const cleanQuestion = question.trim().slice(0, 1200);
  const cleanSubject = String(subject || 'Nursing').trim().slice(0, 120);
  const cleanUnit = String(unit || 'General').trim().slice(0, 160);
  const numericMarks = Math.min(20, Math.max(1, Number(marks) || 5));
  const cleanQuestionId = String(questionId || `eeqb_${crypto.createHash('sha1').update(cleanQuestion).digest('hex').slice(0, 12)}`);

  // Prompt injection guard on question text
  if (evaluateOfflineHeuristics(cleanQuestion) === 'out_of_scope') {
    return res.status(400).json({
      success: false,
      error: 'Invalid EEQB question content detected.'
    });
  }

  const modelVersion = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  const cacheKey = buildModelAnswerCacheKey({
    questionId: cleanQuestionId,
    marks: numericMarks,
    subject: cleanSubject,
    unit: cleanUnit,
    modelVersion
  });

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  if (res.flushHeaders) res.flushHeaders();

  const sendSSE = (data) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    }
  };

  const abortController = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  try {
    // 1. Redis Cache Check (unless forceRefresh)
    if (!forceRefresh) {
      sendSSE({ status: 'Checking cached verified model answer...' });
      let cachedEntry = await getCached(cacheKey);

      // 2. MongoDB Permanent Store Fallback
      if (!cachedEntry && mongoose.connection?.readyState === 1) {
        const dbDoc = await ModelAnswer.findOne({ cacheKey }).lean();
        if (dbDoc && dbDoc.answerText) {
          cachedEntry = {
            answerText: dbDoc.answerText,
            citations: dbDoc.citations || [],
            model: dbDoc.modelVersion || modelVersion
          };
          await setCached(cacheKey, cachedEntry, 60 * 60 * 24 * 7);
          ModelAnswer.updateOne({ _id: dbDoc._id }, { $inc: { hitCount: 1 } }).catch(() => {});
        }
      }

      if (cachedEntry && cachedEntry.answerText) {
        sendSSE({ token: cachedEntry.answerText });
        sendSSE({
          done: true,
          scope: 'in_scope',
          cached: true,
          fullText: cachedEntry.answerText,
          citations: cachedEntry.citations || [],
          model: cachedEntry.model || modelVersion
        });
        return res.end();
      }
    }

    // 3. Grounding Retrieval (non-blocking enrichment)
    sendSSE({ status: `Generating ${numericMarks}-mark model answer for ${cleanSubject}...` });

    const retrievalResult = await retrieveCurriculumChunks({
      query: cleanQuestion,
      subject: cleanSubject,
      chapter: cleanUnit,
      allChapters: true,
      topK: 4,
      minSimilarity: 0.25
    }).catch(() => ({ found: false, chunks: [], citations: [] }));

    const contextFormatted = (retrievalResult.chunks || [])
      .map((c, i) => `[Source ${i + 1} | ${c.subject} - ${c.chapter} | Page ${c.pageNumber}]\n${c.text}`)
      .join('\n\n');

    const examinerPrompt = `${buildModelAnswerPrompt({
      question: cleanQuestion,
      subject: cleanSubject,
      unit: cleanUnit,
      marks: numericMarks
    })}

${contextFormatted ? `MEDPULSE APPROVED COURSE EXCERPTS (GROUNDING):\n${contextFormatted}` : ''}`;

    // 4. Deduplicate concurrent in-flight generation for the same key
    let generationPromise = !forceRefresh ? inFlightModelAnswers.get(cacheKey) : null;
    let streamedDirectly = false;

    if (!generationPromise) {
      streamedDirectly = true;
      generationPromise = (async () => {
        let fullAnswer = '';
        const geminiResult = await streamAiChat({
          messages: [{ role: 'user', content: examinerPrompt }],
          systemPrompt: 'You are an experienced nursing professor and university examination evaluator for MedPulse. Generate accurate, structured, marks-calibrated nursing model answers.',
          temperature: 0.2,
          query: cleanQuestion,
          marks: numericMarks,
          isModelAnswer: true,
          signal: abortController.signal,
          onToken: (token) => {
            fullAnswer += token;
            sendSSE({ token });
          }
        });
        const finalAnswer = (fullAnswer || geminiResult.text || '').trim();
        return {
          answerText: finalAnswer,
          citations: retrievalResult.citations || [],
          model: geminiResult.model || modelVersion
        };
      })();

      if (!forceRefresh) {
        inFlightModelAnswers.set(cacheKey, generationPromise);
      }
    }

    let generated;
    try {
      generated = await generationPromise;
    } finally {
      inFlightModelAnswers.delete(cacheKey);
    }

    if (!generated || !generated.answerText || generated.answerText.length < 20) {
      throw new Error('Incomplete model answer received from AI provider.');
    }

    if (!streamedDirectly) {
      sendSSE({ token: generated.answerText });
    }

    // 5. Persist complete answer to Redis & MongoDB (never cache failures)
    await setCached(cacheKey, generated, 60 * 60 * 24 * 7);

    if (mongoose.connection?.readyState === 1) {
      ModelAnswer.findOneAndUpdate(
        { cacheKey },
        {
          $set: {
            cacheKey,
            questionId: cleanQuestionId,
            questionText: cleanQuestion,
            subject: cleanSubject,
            unit: cleanUnit,
            marks: numericMarks,
            promptVersion: MODEL_ANSWER_PROMPT_VERSION,
            modelVersion: generated.model,
            answerText: generated.answerText,
            citations: generated.citations
          },
          $inc: { hitCount: 1 }
        },
        { upsert: true }
      ).catch((err) => console.warn('[ModelAnswer Save Warn]:', err.message));
    }

    NovaChatLog.create({
      userId: student.uid || String(student.id || student._id),
      userEmail: student.email || '',
      role: student.role || 'student',
      subject: cleanSubject,
      chapter: cleanUnit,
      query: `[EEQB ${numericMarks}M] ${cleanQuestion}`,
      scope: 'in_scope',
      response: generated.answerText,
      citations: generated.citations,
      latencyMs: Date.now() - startTime
    }).catch(() => {});

    sendSSE({
      done: true,
      scope: 'in_scope',
      cached: false,
      fullText: generated.answerText,
      citations: generated.citations,
      model: generated.model
    });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) return;
    console.error('[Nova Model Answer Error]:', err);
    if (!res.writableEnded) {
      sendSSE({ error: 'Unable to generate model answer right now. Your question is preserved — please click Retry.' });
      res.end();
    }
  }
};

/**
 * Content Ingestion Endpoint (Admin & Faculty Only)
 * POST /api/nova/content/upload
 */
export const handleNovaContentUpload = async (req, res) => {
  try {
    const file = req.file;
    const { subject, chapter, subtopic, pageNumber } = req.body;

    if (!file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded. Please upload a PDF, TXT, or MD document.'
      });
    }

    if (!subject || !chapter) {
      return res.status(400).json({
        success: false,
        error: 'Subject and chapter are required metadata for curriculum indexing.'
      });
    }

    const result = await indexUploadedCurriculumFile({
      file,
      subject,
      chapter,
      subtopic: subtopic || '',
      pageNumber: parseInt(pageNumber, 10) || 1
    });

    return res.status(201).json({
      success: true,
      message: `Successfully indexed ${result.chunkCount} course chunks for ${subject}: ${chapter}.`,
      data: result
    });
  } catch (err) {
    console.error('[Nova Content Upload Error]:', err);
    return res.status(500).json({
      success: false,
      error: 'Failed to ingest course content.',
      details: err.message
    });
  }
};

/**
 * List Indexed Curriculum Content
 * GET /api/nova/content
 */
export const handleListNovaContent = async (req, res) => {
  try {
    const materials = await listIndexedCurriculumMaterials();
    return res.status(200).json({
      success: true,
      count: materials.length,
      materials
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to list curriculum content.',
      details: err.message
    });
  }
};

/**
 * Delete Indexed Curriculum Content
 * DELETE /api/nova/content/:identifier
 */
export const handleDeleteNovaContent = async (req, res) => {
  try {
    const { identifier } = req.params;
    const result = await deleteCurriculumContent(identifier);
    return res.status(200).json({
      success: true,
      ...result
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to delete curriculum content.',
      details: err.message
    });
  }
};

/**
 * Reindex / Seed Canonical Curriculum
 * POST /api/nova/content/reindex
 */
export const handleReindexNovaContent = async (req, res) => {
  try {
    const result = await seedCanonicalCurriculum();
    return res.status(200).json({
      success: true,
      message: 'Canonical nursing curriculum successfully indexed.',
      ...result
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to reindex curriculum.',
      details: err.message
    });
  }
};

/**
 * Student / Faculty Chat Audit Logs
 * GET /api/nova/logs
 */
export const handleGetNovaLogs = async (req, res) => {
  try {
    const user = req.user;
    const filter = {};

    // Students only view their own logs; admin & faculty can view all
    if (user.role === 'student') {
      filter.userId = user.uid || String(user.id || user._id);
    } else if (req.query.userId) {
      filter.userId = req.query.userId;
    }

    if (req.query.scope) {
      filter.scope = req.query.scope;
    }

    const logs = await NovaChatLog.find(filter)
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();

    return res.status(200).json({
      success: true,
      count: logs.length,
      logs
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Failed to fetch Nova chat logs.',
      details: err.message
    });
  }
};
