import mongoose from 'mongoose';

const videoProgressSchema = new mongoose.Schema(
  {
    institutionId: {
      type: String,
      required: true,
      default: 'COLLEGE_001',
      index: true
    },
    studentId: {
      type: String,
      required: true,
      index: true
    },
    lectureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VideoLecture',
      required: true,
      index: true
    },
    youtubeVideoId: {
      type: String,
      required: true,
      trim: true
    },
    moduleId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    watchedSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    durationSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    lastPositionSeconds: {
      type: Number,
      default: 0,
      min: 0
    },
    completed: {
      type: Boolean,
      default: false
    },
    completedAt: {
      type: Date,
      default: null
    },
    lastWatchedAt: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);

videoProgressSchema.index({ studentId: 1, lectureId: 1 }, { unique: true });

export const VideoProgress = mongoose.model('VideoProgress', videoProgressSchema);
