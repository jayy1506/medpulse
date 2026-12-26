import mongoose from 'mongoose';

const modelAnswerSchema = new mongoose.Schema(
  {
    cacheKey: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    questionId: {
      type: String,
      required: true,
      index: true
    },
    questionText: {
      type: String,
      required: true
    },
    subject: {
      type: String,
      required: true,
      index: true
    },
    unit: {
      type: String,
      default: 'General'
    },
    marks: {
      type: Number,
      required: true,
      index: true
    },
    promptVersion: {
      type: String,
      default: 'v1'
    },
    modelVersion: {
      type: String,
      default: 'gemini-3.5-flash'
    },
    answerText: {
      type: String,
      required: true
    },
    citations: {
      type: Array,
      default: []
    },
    hitCount: {
      type: Number,
      default: 1
    }
  },
  {
    timestamps: true
  }
);

modelAnswerSchema.index({ questionId: 1, marks: 1, promptVersion: 1 });

export const ModelAnswer = mongoose.model('ModelAnswer', modelAnswerSchema);
export default ModelAnswer;
