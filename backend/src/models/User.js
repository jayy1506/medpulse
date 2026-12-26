import crypto from 'crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      index: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    password: {
      type: String,
      minlength: 6,
      select: false
    },
    role: {
      type: String,
      enum: ['super_admin', 'admin', 'principal', 'hod', 'faculty', 'clinical_instructor', 'student'],
      default: 'student',
      index: true
    },
    department: {
      type: String,
      trim: true,
      default: ''
    },
    nursingProgram: {
      type: String,
      trim: true,
      default: ''
    },
    enrollmentNumber: {
      type: String,
      trim: true,
      sparse: true,
      index: true
    },
    batch: {
      type: String,
      trim: true,
      default: ''
    },
    facultyId: {
      type: String,
      trim: true,
      sparse: true,
      index: true
    },
    designation: {
      type: String,
      trim: true,
      default: ''
    },
    assignedBatches: {
      type: [String],
      default: []
    },
    academicYear: {
      type: String,
      trim: true,
      default: ''
    },
    semester: {
      type: String,
      trim: true,
      default: ''
    },
    permissions: {
      type: [String],
      default: []
    },
    allowedSubjects: {
      type: [String],
      default: []
    },
    collegeId: {
      type: String,
      default: 'COLLEGE_001'
    },
    firebaseUid: {
      type: String,
      sparse: true,
      index: true
    },
    accountStatus: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
      index: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    status: {
      type: String,
      enum: ['active', 'disabled'],
      default: 'active'
    },
    mustChangePassword: {
      type: Boolean,
      default: false
    },
    isDefaultPassword: {
      type: Boolean,
      default: false
    },
    temporaryPasswordExpiresAt: {
      type: Date,
      default: null
    },
    passwordChangedAt: {
      type: Date,
      default: null
    },
    passwordResetAt: {
      type: Date,
      default: null
    },
    resetBy: {
      type: String,
      default: ''
    },
    passwordResetTokenHash: {
      type: String,
      select: false,
      default: null
    },
    passwordResetTokenExpiresAt: {
      type: Date,
      default: null
    },
    syncStatus: {
      type: String,
      enum: ['synced', 'pending', 'failed', 'mongodb_only'],
      default: 'synced',
      index: true
    },
    syncError: {
      type: String,
      default: ''
    },
    lastSyncedAt: {
      type: Date,
      default: null
    },
    sessionVersion: {
      type: Number,
      default: 1
    },
    lastLoginAt: {
      type: Date,
      default: null
    },
    createdBy: {
      type: String,
      default: 'system'
    }
  },
  {
    timestamps: true
  }
);

// Fast compound indexes for admin user listing and filtering
userSchema.index({ role: 1, status: 1 });
userSchema.index({ role: 1, accountStatus: 1 });
userSchema.index({ nursingProgram: 1, batch: 1 });
userSchema.index({ createdAt: -1 });

// Synchronize status fields, generate userId, and hash password before saving
userSchema.pre('save', async function () {
  if (!this.userId) {
    this.userId = `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }
  if (!this.username && this.email) {
    this.username = this.email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  }
  if (this.isModified('accountStatus')) {
    this.isActive = this.accountStatus === 'active';
    this.status = this.accountStatus === 'active' ? 'active' : 'disabled';
  } else if (this.isModified('status') || this.isModified('isActive')) {
    const active = this.isActive && this.status === 'active';
    if (!active && this.accountStatus === 'active') {
      this.accountStatus = 'inactive';
    } else if (active) {
      this.accountStatus = 'active';
    }
  }
  if (this.isModified('mustChangePassword')) {
    this.isDefaultPassword = Boolean(this.mustChangePassword);
  } else if (this.isModified('isDefaultPassword')) {
    this.mustChangePassword = Boolean(this.isDefaultPassword);
  }
  if (!this.isModified('password') || !this.password) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Compare password helper (supports bcrypt hash and direct fallback)
userSchema.methods.matchPassword = async function (enteredPassword) {
  if (!this.password) return false;
  if (this.password === enteredPassword) return true;
  try {
    return await bcrypt.compare(enteredPassword, this.password);
  } catch (_e) {
    return this.password === enteredPassword;
  }
};

// Sanitize user object (exclude password)
userSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
  }
});

userSchema.index({ collegeId: 1, role: 1 });
userSchema.index({ collegeId: 1, accountStatus: 1 });
userSchema.index({ collegeId: 1, enrollmentNumber: 1 }, { sparse: true });

export const User = mongoose.model('User', userSchema);
export default User;
