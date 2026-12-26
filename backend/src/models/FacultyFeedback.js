import mongoose from 'mongoose';

const facultyFeedbackSchema = new mongoose.Schema(
  {
    institutionId: {
      type: String,
      required: true,
      default: 'COLLEGE_001',
      index: true
    },
    studentId: {
      type: String, // Canonical student identifier (firebaseUid || userId || _id)
      required: true,
      index: true
    },
    studentMongoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    facultyId: {
      type: String,
      required: true
    },
    facultyName: {
      type: String,
      required: true
    },
    facultyRole: {
      type: String,
      default: 'faculty'
    },
    subject: {
      type: String,
      trim: true,
      default: 'General'
    },
    category: {
      type: String,
      enum: ['feedback', 'remediation', 'commendation', 'follow_up'],
      default: 'feedback'
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000
    },
    recommendedTopic: {
      type: String,
      trim: true,
      default: ''
    },
    followUpDate: {
      type: Date,
      default: null
    },
    sharedWithStudent: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true }
);

facultyFeedbackSchema.index({ institutionId: 1, studentId: 1, createdAt: -1 });

export const FacultyFeedback = mongoose.model('FacultyFeedback', facultyFeedbackSchema);
