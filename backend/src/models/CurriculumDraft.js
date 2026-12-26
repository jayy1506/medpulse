import mongoose from 'mongoose';

const curriculumDraftSchema = new mongoose.Schema(
  {
    institutionId: {
      type: String,
      required: true,
      default: 'COLLEGE_001',
      index: true
    },
    program: {
      type: String,
      enum: ['ANM', 'GNM', 'B.Sc. Nursing', 'Post Basic B.Sc. Nursing', 'M.Sc. Nursing', ''],
      default: 'B.Sc. Nursing',
      index: true
    },
    draftType: {
      type: String,
      enum: ['question', 'model_answer', 'flashcard', 'summary'],
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ['pending_review', 'approved', 'published', 'rejected'],
      default: 'pending_review',
      index: true
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    scopeType: {
      type: String,
      enum: ['subtopic', 'chapter', 'course'],
      default: 'chapter'
    },
    scopeId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    sourceExcerpt: {
      type: String,
      default: ''
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    aiGenerated: {
      type: Boolean,
      default: true
    },
    aiModel: {
      type: String,
      default: ''
    },
    createdBy: {
      uid: { type: String, required: true, index: true },
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      role: { type: String, default: 'faculty' }
    },
    reviewedBy: {
      uid: { type: String, default: '' },
      name: { type: String, default: '' },
      email: { type: String, default: '' },
      reviewedAt: { type: Date, default: null },
      reviewNotes: { type: String, default: '' }
    },
    publishedQuestionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      default: null
    }
  },
  {
    timestamps: true
  }
);

curriculumDraftSchema.index({ institutionId: 1, status: 1, createdAt: -1 });
curriculumDraftSchema.index({ status: 1, createdAt: -1 });
curriculumDraftSchema.index({ 'createdBy.uid': 1, status: 1 });

export const CurriculumDraft = mongoose.model('CurriculumDraft', curriculumDraftSchema);
