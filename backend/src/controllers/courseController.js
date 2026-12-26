import { Course } from '../models/Course.js';
import { Chapter } from '../models/Chapter.js';
import { Subtopic } from '../models/Subtopic.js';
import { Progress } from '../models/Progress.js';
import { indexSubtopicContent, parseSections } from '../services/ragService.js';
import { ensureStudentProgressInitialized } from '../services/gatingService.js';
import { getOrSetCache, deleteCached } from '../services/redisCacheService.js';

// Get course hierarchy with student progression status (Redis cache-aside)
export const getFullCourseHierarchy = async (req, res) => {
  try {
    const baseHierarchy = await getOrSetCache(
      'curriculum:hierarchy_base',
      async () => {
        const course = await Course.findOne().lean();
        if (!course) return null;
        const chapters = await Chapter.find({ courseId: course._id }).sort({ order: 1 }).lean();
        const chapterIds = chapters.map((c) => c._id);
        const subtopics = await Subtopic.find({ chapterId: { $in: chapterIds } }).sort({ order: 1 }).lean();
        return { course, chapters, subtopics };
      },
      900
    );

    if (!baseHierarchy || !baseHierarchy.course) {
      return res.status(404).json({ success: false, error: 'No course found.' });
    }

    const { course, chapters, subtopics } = baseHierarchy;
    let studentProgressMap = {};

    // If student, calculate their unlock/completion states via per-student cache
    if (req.user && req.user.role === 'student') {
      await ensureStudentProgressInitialized(req.user.uid);
      const progressRecords = await getOrSetCache(
        `student_progress:${req.user.uid}`,
        () => Progress.find({ studentId: req.user.uid }).lean(),
        120
      );

      (progressRecords || []).forEach((p) => {
        const key = p.subtopicId ? `${p.chapterId}_${p.subtopicId}` : `${p.chapterId}_final`;
        studentProgressMap[key] = p.status;
      });
    }

    // Assemble structure
    const chaptersWithSubtopics = chapters.map((ch, chIdx) => {
      const chSubtopics = subtopics
        .filter((s) => s.chapterId.toString() === ch._id.toString())
        .map((s, sIdx) => {
          let status = 'unlocked'; // Default for admin/faculty
          if (req.user && req.user.role === 'student') {
            const key = `${ch._id}_${s._id}`;
            status = studentProgressMap[key] || (chIdx === 0 && sIdx === 0 ? 'in-progress' : 'locked');
          }
          return {
            ...s,
            status
          };
        });

      let finalExamStatus = 'unlocked';
      if (req.user && req.user.role === 'student') {
        const key = `${ch._id}_final`;
        const allSubsCompleted = chSubtopics.every((s) => s.status === 'completed');
        finalExamStatus = studentProgressMap[key] || (allSubsCompleted ? 'in-progress' : 'locked');
      }

      return {
        ...ch,
        subtopics: chSubtopics,
        finalExamStatus
      };
    });

    return res.status(200).json({
      success: true,
      course,
      chapters: chaptersWithSubtopics
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve course hierarchy',
      details: error.message
    });
  }
};

// Get single chapter details with its subtopics
export const getChapterById = async (req, res) => {
  try {
    const { id } = req.params;
    const chapter = await Chapter.findById(id).lean();
    if (!chapter) {
      return res.status(404).json({ success: false, error: 'Chapter not found' });
    }

    const subtopics = await Subtopic.find({ chapterId: id }).sort({ order: 1 }).lean();

    return res.status(200).json({
      success: true,
      chapter: {
        ...chapter,
        subtopics
      }
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve chapter',
      details: error.message
    });
  }
};

// Get single subtopic
export const getSubtopicById = async (req, res) => {
  try {
    const { id } = req.params;
    const subtopic = await Subtopic.findById(id).lean();
    if (!subtopic) {
      return res.status(404).json({ success: false, error: 'Subtopic not found' });
    }

    const chapter = await Chapter.findById(subtopic.chapterId).lean();

    return res.status(200).json({
      success: true,
      subtopic,
      chapter
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to retrieve subtopic',
      details: error.message
    });
  }
};

// Admin/Faculty: Create or update a subtopic
export const upsertSubtopic = async (req, res) => {
  try {
    const { id } = req.params; // If present, update; else create
    const { chapterId, order, title, contentBody, summary, clinicalPearls } = req.body;

    if (!title || !contentBody || !chapterId) {
      return res.status(400).json({
        success: false,
        error: 'title, contentBody, and chapterId are required.'
      });
    }

    let subtopic;
    if (id) {
      subtopic = await Subtopic.findByIdAndUpdate(
        id,
        { chapterId, order, title, contentBody, summary, clinicalPearls },
        { new: true, runValidators: true }
      );
    } else {
      const maxOrderSub = await Subtopic.findOne({ chapterId }).sort({ order: -1 });
      const nextOrder = order || (maxOrderSub ? maxOrderSub.order + 1 : 1);

      subtopic = await Subtopic.create({
        chapterId,
        order: nextOrder,
        title,
        contentBody,
        summary,
        clinicalPearls: clinicalPearls || []
      });
    }

    // Automatically trigger vector indexing for RAG chatbot
    try {
      await indexSubtopicContent(chapterId, subtopic._id, title, contentBody);
      console.log(`[RAG Indexer] Re-indexed chunks for subtopic: ${title}`);
    } catch (embErr) {
      console.warn(`[RAG Indexer] Warning while indexing: ${embErr.message}`);
    }

    // Invalidate cached curriculum hierarchy
    await deleteCached('curriculum:hierarchy_base');

    return res.status(200).json({
      success: true,
      message: 'Subtopic saved and re-indexed into RAG vector store successfully.',
      subtopic
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to save subtopic',
      details: error.message
    });
  }
};

// Admin/Faculty: Create or update chapter
export const upsertChapter = async (req, res) => {
  try {
    const { id } = req.params;
    const { courseId, order, title, description, estimatedHours } = req.body;

    let chapter;
    if (id) {
      chapter = await Chapter.findByIdAndUpdate(
        id,
        { order, title, description, estimatedHours },
        { new: true }
      );
    } else {
      const parentCourse = courseId ? await Course.findById(courseId) : await Course.findOne();
      const count = await Chapter.countDocuments();
      chapter = await Chapter.create({
        courseId: parentCourse._id,
        order: order || count + 1,
        title,
        description,
        estimatedHours: estimatedHours || 4
      });
    }

    await deleteCached('curriculum:hierarchy_base');

    return res.status(200).json({
      success: true,
      message: 'Chapter saved successfully',
      chapter
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: 'Failed to save chapter',
      details: error.message
    });
  }
};

// Admin/Faculty: Upload material, section-chunk, embed, and index automatically
export const uploadAndIndexContent = async (req, res) => {
  try {
    const { chapterId, title, contentBody, summary, clinicalPearls } = req.body;

    if (!chapterId || !title || !contentBody) {
      return res.status(400).json({
        success: false,
        error: 'chapterId, title, and contentBody are required.'
      });
    }

    const chapter = await Chapter.findById(chapterId);
    if (!chapter) {
      return res.status(404).json({
        success: false,
        error: `Chapter not found with ID ${chapterId}`
      });
    }

    // 1. Calculate next order in chapter
    const lastSubtopic = await Subtopic.findOne({ chapterId }).sort({ order: -1 });
    const order = lastSubtopic ? lastSubtopic.order + 1 : 1;

    // 2. Create Subtopic document in database
    const subtopic = await Subtopic.create({
      chapterId,
      order,
      title: title.trim(),
      contentBody: contentBody.trim(),
      summary: summary || `Clinical study material on ${title.trim()}`,
      clinicalPearls: Array.isArray(clinicalPearls)
        ? clinicalPearls
        : (clinicalPearls ? [clinicalPearls] : [])
    });

    // 3. Run Section-Aware Chunking, Embedding & Indexing Pipeline
    const parsedSections = parseSections(title, contentBody);
    await indexSubtopicContent(chapterId, subtopic._id, title, contentBody);

    return res.status(201).json({
      success: true,
      message: `Successfully ingested "${title}". Created and indexed ${parsedSections.length} section-aware chunks into vector store.`,
      subtopic,
      pipelineStats: {
        chapterId: chapter._id,
        chapterTitle: chapter.title,
        chapterOrder: chapter.order,
        subtopicId: subtopic._id,
        subtopicTitle: subtopic.title,
        chunksIndexed: parsedSections.length,
        sections: parsedSections.map((s) => s.sectionTitle)
      }
    });
  } catch (error) {
    console.error('[Upload & Index Content Pipeline Error]:', error);
    return res.status(500).json({
      success: false,
      error: 'Content upload and indexing pipeline failed',
      details: error.message
    });
  }
};
