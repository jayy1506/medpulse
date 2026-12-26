import mongoose from 'mongoose';

const adminAuditLogSchema = new mongoose.Schema(
  {
    adminId: {
      type: String,
      required: true,
      index: true
    },
    adminEmail: {
      type: String,
      default: ''
    },
    targetUserId: {
      type: String,
      default: '',
      index: true
    },
    targetEmail: {
      type: String,
      default: ''
    },
    action: {
      type: String,
      required: true,
      index: true
    },
    previousValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    updatedValues: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    result: {
      type: String,
      enum: ['success', 'failure'],
      default: 'success'
    },
    reason: {
      type: String,
      default: ''
    },
    ipAddress: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

adminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog = mongoose.model('AdminAuditLog', adminAuditLogSchema);
export default AdminAuditLog;
