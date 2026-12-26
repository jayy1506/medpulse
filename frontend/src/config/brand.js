/**
 * Centralized GyaanLab MedPulse Brand & Product Identity Configuration.
 * Single source of truth for parent brand, product naming, AI assistant,
 * workspace labels, and GyaanLab Heritage Design System tokens.
 */
export const BRAND_CONFIG = {
  parentBrand: 'GyaanLab',
  parentTagline: 'House of Intelligent Learning',
  productName: 'GyaanLab MedPulse',
  shortProductName: 'MedPulse',
  productPositioning: 'School of Nursing Intelligence',
  productTagline: 'Learn. Practice. Care.',
  productId: 'medpulse',

  ai: {
    name: 'Lexi',
    fullName: 'Lexi Intelligence',
    description: 'Your personal nursing education companion',
    subtitle: 'Understand concepts. Practice clinical scenarios. Prepare for examinations.',
    placeholder: 'Ask Lexi anything about your course...',
    disclaimer:
      'Lexi Intelligence is an educational AI assistant for GyaanLab MedPulse and is not a licensed medical professional or a substitute for supervised clinical judgment.'
  },

  workspaces: {
    student: 'Student Workspace',
    faculty: 'Faculty Studio',
    admin: 'Institution Command Center',
    principal: 'Institution Command Center',
    hod: 'Faculty Studio',
    clinical_instructor: 'Clinical Portfolio',
    virtualLab: 'Clinical Simulation Studio',
    clinicalLogbook: 'Clinical Portfolio',
    skillsPassport: 'GyaanLab Skills Passport',
    quiz: 'Assessment Studio',
    library: 'Knowledge Library',
    analytics: 'Learning Intelligence'
  },

  palette: {
    heritageForest: '#12352E',
    heritageForestHover: '#0D2822',
    heritageGold: '#C7B58A',
    warmIvory: '#F5F3ED',
    charcoal: '#202522',
    white: '#FFFFFF',
    softSage: '#EBF2EF'
  }
};

export default BRAND_CONFIG;
