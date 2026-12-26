import mongoose from 'mongoose';

const clinicalPostingSchema = new mongoose.Schema(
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
    ward: {
      type: String,
      default: '',
      trim: true
    },
    hospitalName: {
      type: String,
      default: '',
      trim: true
    },
    instructorId: {
      type: String,
      default: ''
    },
    instructorName: {
      type: String,
      default: '',
      trim: true
    },
    startDate: {
      type: Date,
      default: Date.now
    },
    endDate: {
      type: Date,
      default: null
    },
    requiredHours: {
      type: Number,
      default: 24,
      min: 1,
      max: 1000
    },
    attendanceStatus: {
      type: String,
      enum: ['scheduled', 'present', 'absent', 'completed'],
      default: 'scheduled'
    },
    status: {
      type: String,
      enum: ['upcoming', 'in_progress', 'completed'],
      default: 'in_progress',
      index: true
    }
  },
  { timestamps: true }
);

clinicalPostingSchema.index({ institutionId: 1, studentId: 1, createdAt: -1 });

export const ClinicalPosting = mongoose.model('ClinicalPosting', clinicalPostingSchema);
