import mongoose from 'mongoose';

export const PLAN_ENTITLEMENTS = {
  essentials: {
    curriculum: true,
    questionBank: true,
    lexiAi: false,
    advancedAnalytics: false,
    virtualLabs: false,
    clinicalLogbook: false,
    customBranding: false
  },
  intelligence: {
    curriculum: true,
    questionBank: true,
    lexiAi: true,
    advancedAnalytics: true,
    virtualLabs: false,
    clinicalLogbook: false,
    customBranding: false
  },
  clinical: {
    curriculum: true,
    questionBank: true,
    lexiAi: true,
    advancedAnalytics: true,
    virtualLabs: true,
    clinicalLogbook: true,
    customBranding: false
  },
  enterprise: {
    curriculum: true,
    questionBank: true,
    lexiAi: true,
    advancedAnalytics: true,
    virtualLabs: true,
    clinicalLogbook: true,
    customBranding: true
  }
};

const institutionSchema = new mongoose.Schema(
  {
    institutionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    plan: {
      type: String,
      enum: ['essentials', 'intelligence', 'clinical', 'enterprise'],
      default: 'clinical'
    },
    entitlements: {
      curriculum: { type: Boolean, default: true },
      questionBank: { type: Boolean, default: true },
      lexiAi: { type: Boolean, default: true },
      advancedAnalytics: { type: Boolean, default: true },
      virtualLabs: { type: Boolean, default: true },
      clinicalLogbook: { type: Boolean, default: true },
      customBranding: { type: Boolean, default: false }
    },
    programs: {
      type: [String],
      default: ['ANM', 'GNM', 'B.Sc. Nursing', 'Post Basic B.Sc. Nursing', 'M.Sc. Nursing']
    },
    departments: {
      type: [String],
      default: [
        'Anatomy & Physiology',
        'Nursing Foundations',
        'Medical-Surgical Nursing',
        'Community Health Nursing',
        'Child Health Nursing',
        'Mental Health Nursing',
        'Obstetrics & Gynaecological Nursing'
      ]
    },
    batches: {
      type: [String],
      default: ['2024-2028', '2025-2029', '2026-2030']
    },
    semesters: {
      type: [String],
      default: ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4', 'Sem 5', 'Sem 6', 'Sem 7', 'Sem 8']
    },
    branding: {
      logoUrl: { type: String, default: '' },
      primaryColor: { type: String, default: '#0f766e' },
      accentColor: { type: String, default: '#0ea5e9' },
      tagline: { type: String, default: 'Learn. Practice. Care.' }
    },
    poweredByGyaanLab: {
      type: Boolean,
      default: true
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active'
    }
  },
  { timestamps: true }
);

export const resolveEntitlements = (institutionDoc) => {
  const planDefaults = PLAN_ENTITLEMENTS[institutionDoc?.plan] || PLAN_ENTITLEMENTS.clinical;
  return { ...planDefaults, ...(institutionDoc?.entitlements || {}) };
};

export const Institution = mongoose.model('Institution', institutionSchema);
