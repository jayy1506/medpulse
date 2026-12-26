import mongoose from 'mongoose';

const clinicalLogSchema = new mongoose.Schema(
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
    studentName: {
      type: String,
      default: '',
      trim: true
    },
    department: {
      type: String,
      required: true,
      trim: true
    },
    postingLocation: {
      type: String,
      default: '',
      trim: true
    },
    logType: {
      type: String,
      enum: ['posting', 'procedure', 'case_study', 'reflection'],
      default: 'procedure'
    },
    procedureName: {
      type: String,
      required: true,
      trim: true
    },
    supervisionLevel: {
      type: String,
      enum: ['observed', 'assisted', 'performed_supervised'],
      default: 'observed'
    },
    hours: {
      type: Number,
      default: 1,
      min: 0.5,
      max: 24
    },
    reflection: {
      type: String,
      default: '',
      trim: true
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'needs_revision'],
      default: 'pending',
      index: true
    },
    verifiedBy: {
      uid: { type: String, default: '' },
      name: { type: String, default: '' },
      role: { type: String, default: '' },
      verifiedAt: { type: Date, default: null },
      feedback: { type: String, default: '' }
    }
  },
  { timestamps: true }
);

clinicalLogSchema.index({ institutionId: 1, studentId: 1, createdAt: -1 });
clinicalLogSchema.index({ institutionId: 1, studentId: 1, status: 1 });

export const ClinicalLog = mongoose.model('ClinicalLog', clinicalLogSchema);
