import mongoose from 'mongoose';

const videoLectureSchema = new mongoose.Schema(
  {
    institutionId: {
      type: String,
      required: true,
      default: 'COLLEGE_001',
      index: true
    },
    programId: {
      type: String,
      enum: ['ANM', 'GNM', 'B.Sc. Nursing', 'Post Basic B.Sc. Nursing', 'M.Sc. Nursing'],
      default: 'B.Sc. Nursing',
      index: true
    },
    subjectId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true
    },
    moduleId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    topicId: {
      type: String,
      default: '',
      trim: true,
      index: true
    },
    youtubeVideoId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    originalUrl: {
      type: String,
      required: true,
      trim: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    channel: {
      type: String,
      default: '',
      trim: true
    },
    duration: {
      type: String,
      default: ''
    },
    durationSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    thumbnailUrl: {
      type: String,
      default: ''
    },
    language: {
      type: String,
      enum: ['en', 'hi', 'hinglish', 'other'],
      default: 'en'
    },
    description: {
      type: String,
      default: '',
      trim: true
    },
    displayOrder: {
      type: Number,
      default: 1,
      min: 0
    },
    verificationStatus: {
      type: String,
      enum: ['verified', 'unavailable', 'embed_disabled', 'quota_exceeded', 'pending_verification'],
      default: 'pending_verification',
      index: true
    },
    verificationNote: {
      type: String,
      default: ''
    },
    lastVerifiedAt: {
      type: Date,
      default: null
    },
    approvalStatus: {
      type: String,
      enum: ['pending_review', 'approved', 'rejected'],
      default: 'pending_review',
      index: true
    },
    isPublished: {
      type: Boolean,
      default: false,
      index: true
    },
    createdBy: {
      uid: { type: String, default: '' },
      name: { type: String, default: '' },
      role: { type: String, default: '' }
    },
    approvedBy: {
      uid: { type: String, default: '' },
      name: { type: String, default: '' },
      role: { type: String, default: '' },
      approvedAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

videoLectureSchema.index({ institutionId: 1, subjectId: 1, moduleId: 1, displayOrder: 1 });
videoLectureSchema.index({ institutionId: 1, moduleId: 1, youtubeVideoId: 1 });

export const VideoLecture = mongoose.model('VideoLecture', videoLectureSchema);
