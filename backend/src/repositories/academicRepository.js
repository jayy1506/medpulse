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

export const countCurriculumChapters = () => Chapter.countDocuments();

export const findCohortAcademicActivityBatch = async (studentKeys = []) => {
  if (!Array.isArray(studentKeys) || studentKeys.length === 0) {
    return [[], [], [], []];
  }
  return Promise.all([
    Attempt.find({ studentId: { $in: studentKeys } }).sort({ timestamp: -1 }).lean(),
    Progress.find({ studentId: { $in: studentKeys } }).lean(),
    ClinicalLog.find({ studentId: { $in: studentKeys } }).lean(),
    VideoProgress.find({ studentId: { $in: studentKeys } }).lean()
  ]);
};

export const findStudentFullAcademicRecords = async (studentKeys = [], studentMongoId = null, institutionId = 'COLLEGE_001') => {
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
    Progress.find({ studentId: { $in: studentKeys } }).lean(),
    Attempt.find({ studentId: { $in: studentKeys } }).sort({ timestamp: -1 }).lean(),
    ClinicalLog.find({ studentId: { $in: studentKeys } }).sort({ createdAt: -1 }).lean(),
    ClinicalPosting.find({ studentId: { $in: studentKeys } }).sort({ startDate: -1 }).lean(),
    VideoProgress.find({ studentId: { $in: studentKeys } }).sort({ lastWatchedAt: -1 }).lean(),
    VideoLecture.find({ status: 'published' }).lean(),
    FacultyFeedback.find({
      institutionId,
      $or: [
        { studentId: { $in: studentKeys } },
        ...(studentMongoId ? [{ studentMongoId }] : [])
      ]
    })
      .sort({ createdAt: -1 })
      .lean(),
    NovaChatLog.aggregate([
      { $match: { userId: { $in: studentKeys } } },
      { $group: { _id: '$subject', count: { $sum: 1 }, lastUsed: { $max: '$createdAt' } } }
    ]).catch(() => [])
  ]);

  return {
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
  };
};

export const createFacultyFeedbackRecord = (doc) => FacultyFeedback.create(doc);
