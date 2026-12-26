import mongoose from 'mongoose';
import { VideoLecture } from '../models/VideoLecture.js';
import { VideoProgress } from '../models/VideoProgress.js';
import { User } from '../models/User.js';
import { AdminAuditLog } from '../models/AdminAuditLog.js';
import { verifyYouTubeVideo, extractYouTubeVideoId } from '../services/youtubeVerificationService.js';
import { seedVerifiedCandidateLectures } from '../seed/seedLectures.js';

const ELEVATED_LECTURE_ROLES = ['faculty', 'hod', 'principal', 'admin', 'super_admin'];
const PUBLISHER_ROLES = ['hod', 'principal', 'admin', 'super_admin'];

const getAllowedSubjectsForActor = async (actor) => {
  if (!actor || ['admin', 'super_admin', 'principal', 'hod'].includes(actor.role)) return [];
  const userDoc = await User.findOne({
    $or: [{ firebaseUid: actor.uid }, { userId: actor.uid }, { email: actor.email }]
  })
    .select('allowedSubjects')
    .lean();
  return Array.isArray(userDoc?.allowedSubjects) ? userDoc.allowedSubjects.filter(Boolean) : [];
};

const canManageSubject = (actor, allowedSubjects, subjectId) => {
  if (['admin', 'super_admin', 'principal', 'hod'].includes(actor?.role)) return true;
  if (!allowedSubjects || allowedSubjects.length === 0) return true;
  return allowedSubjects.some((s) => s.toLowerCase() === String(subjectId || '').toLowerCase());
};

export const listLectures = async (req, res) => {
  try {
    const isElevated = ELEVATED_LECTURE_ROLES.includes(req.user?.role);
    const { subjectId, moduleId, topicId, programId, language, approvalStatus, includeUnpublished } = req.query;

    const filter = {};
    if (req.user?.role !== 'super_admin') {
      filter.institutionId = req.user?.collegeId || 'COLLEGE_001';
    }
    if (subjectId) filter.subjectId = String(subjectId).toLowerCase().trim();
    if (moduleId) filter.moduleId = String(moduleId).trim();
    if (topicId) filter.topicId = String(topicId).trim();
    if (programId) filter.programId = String(programId).trim();
    if (language) filter.language = String(language).trim();

    if (!isElevated || includeUnpublished !== 'true') {
      filter.isPublished = true;
      filter.approvalStatus = 'approved';
    } else if (approvalStatus && ['pending_review', 'approved', 'rejected'].includes(approvalStatus)) {
      filter.approvalStatus = approvalStatus;
    }

    const lectures = await VideoLecture.find(filter)
      .sort({ displayOrder: 1, createdAt: 1 })
      .limit(200)
      .lean();

    const studentId = String(req.user?.uid || req.user?._id || '');
    const progressDocs = studentId && lectures.length > 0
      ? await VideoProgress.find({
        studentId,
        lectureId: { $in: lectures.map((l) => l._id) }
      }).lean()
      : [];

    const progressMap = new Map(progressDocs.map((p) => [String(p.lectureId), p]));
    const enriched = lectures.map((lec) => {
      const prog = progressMap.get(String(lec._id));
      return {
        ...lec,
        progress: prog
          ? {
            watchedSeconds: prog.watchedSeconds || 0,
            lastPositionSeconds: prog.lastPositionSeconds || 0,
            completed: Boolean(prog.completed),
            completedAt: prog.completedAt || null
          }
          : { watchedSeconds: 0, lastPositionSeconds: 0, completed: false, completedAt: null }
      };
    });

    return res.status(200).json({ success: true, lectures: enriched });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to load video lectures', details: error.message });
  }
};

export const validateLectureUrl = async (req, res) => {
  try {
    const { url, moduleId } = req.body || {};
    if (!url) {
      return res.status(400).json({ success: false, error: 'YouTube URL or video ID is required.' });
    }
    const result = await verifyYouTubeVideo(url);
    let duplicateInModule = false;
    if (result.videoId && moduleId) {
      const existing = await VideoLecture.findOne({
        institutionId: req.user?.collegeId || 'COLLEGE_001',
        moduleId: String(moduleId).trim(),
        youtubeVideoId: result.videoId
      }).select('_id title').lean();
      duplicateInModule = Boolean(existing);
    }
    return res.status(200).json({ success: true, verification: result, duplicateInModule });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to validate YouTube URL', details: error.message });
  }
};

export const createLecture = async (req, res) => {
  try {
    const {
      url,
      programId = 'B.Sc. Nursing',
      subjectId,
      moduleId,
      topicId = '',
      title,
      channel,
      language = 'en',
      description = '',
      displayOrder = 1
    } = req.body || {};

    if (!url || !subjectId || !moduleId) {
      return res.status(400).json({ success: false, error: 'url, subjectId, and moduleId are required.' });
    }

    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    if (!canManageSubject(req.user, allowedSubjects, subjectId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Subject is outside your assigned faculty scope.' });
    }

    const videoId = extractYouTubeVideoId(url);
    if (!videoId) {
      return res.status(400).json({ success: false, error: 'Invalid YouTube URL or 11-character video ID.' });
    }

    const institutionId = req.user?.collegeId || 'COLLEGE_001';
    const duplicate = await VideoLecture.findOne({
      institutionId,
      moduleId: String(moduleId).trim(),
      youtubeVideoId: videoId
    }).lean();
    if (duplicate) {
      return res.status(409).json({
        success: false,
        error: `Duplicate lecture: Video '${videoId}' is already assigned to module '${moduleId}'.`
      });
    }

    const verification = await verifyYouTubeVideo(url);
    if (verification.verificationStatus === 'unavailable' || verification.verificationStatus === 'embed_disabled') {
      return res.status(422).json({
        success: false,
        error: `Video cannot be added (${verification.verificationStatus}): ${verification.verificationNote}`,
        verification
      });
    }

    const resolvedTitle = String(title || verification.title || '').trim();
    if (!resolvedTitle) {
      return res.status(400).json({
        success: false,
        error: 'Title is required when automatic YouTube metadata verification is unavailable offline.'
      });
    }

    const lecture = await VideoLecture.create({
      institutionId,
      programId,
      subjectId: String(subjectId).toLowerCase().trim(),
      moduleId: String(moduleId).trim(),
      topicId: String(topicId).trim(),
      youtubeVideoId: videoId,
      originalUrl: verification.originalUrl || `https://www.youtube.com/watch?v=${videoId}`,
      title: resolvedTitle,
      channel: String(channel || verification.channel || '').trim(),
      duration: verification.duration || '',
      durationSeconds: verification.durationSeconds || 0,
      thumbnailUrl: verification.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      language: ['en', 'hi', 'hinglish', 'other'].includes(language) ? language : (verification.language || 'en'),
      description: String(description).trim(),
      displayOrder: Number(displayOrder) || 1,
      verificationStatus: verification.verificationStatus,
      verificationNote: verification.verificationNote || '',
      lastVerifiedAt: verification.lastVerifiedAt || new Date(),
      approvalStatus: 'pending_review',
      isPublished: false,
      createdBy: {
        uid: String(req.user.uid || req.user._id || ''),
        name: req.user.name || req.user.email || 'Faculty',
        role: req.user.role
      }
    });

    return res.status(201).json({ success: true, lecture });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to add lecture', details: error.message });
  }
};

export const updateLecture = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid lecture ID.' });
    }
    const lecture = await VideoLecture.findById(id);
    if (!lecture) {
      return res.status(404).json({ success: false, error: 'Lecture not found.' });
    }
    if (req.user?.role !== 'super_admin' && lecture.institutionId !== (req.user?.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution lecture modification denied.' });
    }

    const allowedSubjects = await getAllowedSubjectsForActor(req.user);
    if (!canManageSubject(req.user, allowedSubjects, lecture.subjectId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Lecture subject is outside your assigned scope.' });
    }

    const {
      url,
      title,
      description,
      displayOrder,
      language,
      moduleId,
      topicId,
      approvalStatus,
      isPublished,
      reverify
    } = req.body || {};

    if (url && extractYouTubeVideoId(url) !== lecture.youtubeVideoId) {
      const verification = await verifyYouTubeVideo(url);
      if (!verification.videoId || verification.verificationStatus === 'unavailable' || verification.verificationStatus === 'embed_disabled') {
        return res.status(422).json({
          success: false,
          error: `Replacement video invalid (${verification.verificationStatus}): ${verification.verificationNote || verification.error}`
        });
      }
      lecture.youtubeVideoId = verification.videoId;
      lecture.originalUrl = verification.originalUrl;
      lecture.thumbnailUrl = verification.thumbnailUrl || `https://i.ytimg.com/vi/${verification.videoId}/hqdefault.jpg`;
      if (verification.duration) lecture.duration = verification.duration;
      if (verification.durationSeconds) lecture.durationSeconds = verification.durationSeconds;
      if (verification.channel) lecture.channel = verification.channel;
      if (!title && verification.title) lecture.title = verification.title;
      lecture.verificationStatus = verification.verificationStatus;
      lecture.verificationNote = verification.verificationNote || '';
      lecture.lastVerifiedAt = verification.lastVerifiedAt || new Date();
    } else if (reverify) {
      const verification = await verifyYouTubeVideo(lecture.youtubeVideoId);
      lecture.verificationStatus = verification.verificationStatus;
      lecture.verificationNote = verification.verificationNote || '';
      lecture.lastVerifiedAt = verification.lastVerifiedAt || new Date();
      if (verification.duration) lecture.duration = verification.duration;
      if (verification.durationSeconds) lecture.durationSeconds = verification.durationSeconds;
    }

    if (title !== undefined) lecture.title = String(title).trim();
    if (description !== undefined) lecture.description = String(description).trim();
    if (displayOrder !== undefined) lecture.displayOrder = Number(displayOrder) || 1;
    if (moduleId !== undefined && String(moduleId).trim()) lecture.moduleId = String(moduleId).trim();
    if (topicId !== undefined) lecture.topicId = String(topicId).trim();
    if (language && ['en', 'hi', 'hinglish', 'other'].includes(language)) lecture.language = language;

    if (approvalStatus && ['pending_review', 'approved', 'rejected'].includes(approvalStatus)) {
      if (!PUBLISHER_ROLES.includes(req.user?.role)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Only HOD, Principal, or Admin can approve or reject lectures.'
        });
      }
      lecture.approvalStatus = approvalStatus;
      if (approvalStatus === 'approved') {
        lecture.approvedBy = {
          uid: String(req.user.uid || req.user._id || ''),
          name: req.user.name || req.user.email || 'Reviewer',
          role: req.user.role,
          approvedAt: new Date()
        };
      } else {
        lecture.isPublished = false;
      }
    }

    if (typeof isPublished === 'boolean') {
      if (!PUBLISHER_ROLES.includes(req.user?.role)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Only HOD, Principal, or Admin can publish or unpublish lectures.'
        });
      }
      if (isPublished && lecture.approvalStatus !== 'approved') {
        return res.status(400).json({ success: false, error: 'Lecture must be approved before publishing.' });
      }
      lecture.isPublished = isPublished;
    }

    await lecture.save();
    await AdminAuditLog.create({
      actorId: String(req.user.uid || req.user._id || ''),
      actorEmail: req.user.email || '',
      actorRole: req.user.role,
      action: 'lecture_updated',
      targetUserId: String(lecture._id),
      details: { moduleId: lecture.moduleId, approvalStatus: lecture.approvalStatus, isPublished: lecture.isPublished }
    }).catch(() => {});

    return res.status(200).json({ success: true, lecture });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to update lecture', details: error.message });
  }
};

export const deleteLecture = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid lecture ID.' });
    }
    const lecture = await VideoLecture.findById(id);
    if (!lecture) {
      return res.status(404).json({ success: false, error: 'Lecture not found.' });
    }
    if (req.user?.role !== 'super_admin' && lecture.institutionId !== (req.user?.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution lecture deletion denied.' });
    }
    if (!PUBLISHER_ROLES.includes(req.user?.role) && lecture.createdBy?.uid !== String(req.user?.uid || '')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Only the author or an administrator can delete this lecture.' });
    }
    await VideoLecture.deleteOne({ _id: id });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to delete lecture', details: error.message });
  }
};

/**
 * Tracks student watch progress & resume position.
 * Never marks completed=true merely from opening a lecture; requires explicitComplete=true.
 */
export const recordVideoProgress = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid lecture ID.' });
    }
    const lecture = await VideoLecture.findById(id).lean();
    if (!lecture) {
      return res.status(404).json({ success: false, error: 'Lecture not found.' });
    }
    if (req.user?.role !== 'super_admin' && lecture.institutionId !== (req.user?.collegeId || 'COLLEGE_001')) {
      return res.status(403).json({ success: false, error: 'Forbidden: Cross-institution lecture access denied.' });
    }

    const { watchedSeconds = 0, lastPositionSeconds = 0, durationSeconds = 0, explicitComplete = false } = req.body || {};
    const studentId = String(req.user.uid || req.user._id);

    const existing = await VideoProgress.findOne({ studentId, lectureId: id });
    const nextCompleted = Boolean(existing?.completed || explicitComplete === true);

    const progress = await VideoProgress.findOneAndUpdate(
      { studentId, lectureId: id },
      {
        $set: {
          institutionId: lecture.institutionId,
          youtubeVideoId: lecture.youtubeVideoId,
          moduleId: lecture.moduleId,
          watchedSeconds: Math.max(Number(existing?.watchedSeconds || 0), Math.max(0, Number(watchedSeconds) || 0)),
          lastPositionSeconds: Math.max(0, Number(lastPositionSeconds) || 0),
          durationSeconds: Math.max(Number(lecture.durationSeconds || 0), Math.max(0, Number(durationSeconds) || 0)),
          completed: nextCompleted,
          completedAt: nextCompleted ? (existing?.completedAt || new Date()) : null,
          lastWatchedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({ success: true, progress });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to save video progress', details: error.message });
  }
};

export const getCoverageSummary = async (req, res) => {
  try {
    const match = req.user?.role === 'super_admin'
      ? {}
      : { institutionId: req.user?.collegeId || 'COLLEGE_001' };

    const byModule = await VideoLecture.aggregate([
      { $match: match },
      {
        $group: {
          _id: { subjectId: '$subjectId', moduleId: '$moduleId' },
          total: { $sum: 1 },
          published: { $sum: { $cond: [{ $and: ['$isPublished', { $eq: ['$approvalStatus', 'approved'] }] }, 1, 0] } },
          verified: { $sum: { $cond: [{ $eq: ['$verificationStatus', 'verified'] }, 1, 0] } },
          unavailable: { $sum: { $cond: [{ $in: ['$verificationStatus', ['unavailable', 'embed_disabled']] }, 1, 0] } }
        }
      }
    ]);

    return res.status(200).json({ success: true, coverage: byModule });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to compute lecture coverage', details: error.message });
  }
};

export const seedCatalogLectures = async (req, res) => {
  try {
    const institutionId = req.user?.collegeId || 'COLLEGE_001';
    const results = await seedVerifiedCandidateLectures({ institutionId });
    return res.status(200).json({ success: true, results });
  } catch (error) {
    return res.status(500).json({ success: false, error: 'Failed to seed verified lectures', details: error.message });
  }
};
