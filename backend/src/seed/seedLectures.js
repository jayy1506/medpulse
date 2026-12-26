import { VideoLecture } from '../models/VideoLecture.js';
import { verifyYouTubeVideo } from '../services/youtubeVerificationService.js';

export const VERIFIED_CANDIDATE_LECTURES = [
  {
    url: 'https://www.youtube.com/watch?v=-6zD6em2oGk',
    subjectId: 'anatomy',
    moduleId: 'anatomy-unit-1',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Anatomical directional terms, regional terms, movement terms, and body planes.'
  },
  {
    url: 'https://www.youtube.com/watch?v=SYu5E77IMAk',
    subjectId: 'anatomy',
    moduleId: 'anatomy-unit-2',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Lung anatomy, alveoli structure, and gas exchange in respiration.'
  },
  {
    url: 'https://www.youtube.com/watch?v=4it-uI9e_I8',
    subjectId: 'anatomy',
    moduleId: 'anatomy-unit-3',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Gastrointestinal tract anatomy and development overview.'
  },
  {
    url: 'https://www.youtube.com/watch?v=J3YTxBreXe4',
    subjectId: 'anatomy',
    moduleId: 'anatomy-unit-4',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Cardiovascular anatomy: blood flow through heart chambers and valves.'
  },
  {
    url: 'https://www.youtube.com/watch?v=OxIl1r3N-hk',
    subjectId: 'anatomy',
    moduleId: 'anatomy-unit-5',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Endocrine system clinical nursing correlation: SIADH vs Diabetes Insipidus.'
  },
  {
    url: 'https://www.youtube.com/watch?v=JpGuSxDQ8js',
    subjectId: 'physiology',
    moduleId: 'physiology-unit-1',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Vital signs assessment: temperature, pulse, respiration, blood pressure, and SpO2.'
  },
  {
    url: 'https://www.youtube.com/watch?v=RnWVCE9KdR8',
    subjectId: 'physiology',
    moduleId: 'physiology-unit-2',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Respiratory tract half-head anatomy and airway physiology.'
  },
  {
    url: 'https://www.youtube.com/watch?v=J3YTxBreXe4',
    subjectId: 'physiology',
    moduleId: 'physiology-unit-4',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Circulatory physiology & cardiac blood flow pathway.'
  },
  {
    url: 'https://www.youtube.com/watch?v=v4PHCwvkH24',
    subjectId: 'physiology',
    moduleId: 'physiology-unit-5',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Blood transfusion nursing procedure, reaction types, and clinical monitoring.'
  },
  {
    url: 'https://www.youtube.com/watch?v=rwZIT_N75Bs',
    subjectId: 'physiology',
    moduleId: 'physiology-unit-9',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Renal physiology: glomerular filtration, reabsorption, and secretion.'
  },
  {
    url: 'https://www.youtube.com/watch?v=VbP4TEHFdy0',
    subjectId: 'biochemistry',
    moduleId: 'unit-5-acid-base',
    programId: 'B.Sc. Nursing',
    language: 'en',
    displayOrder: 1,
    description: 'Arterial Blood Gases (ABG) & acid-base balance using ROME method.'
  },
  {
    url: 'https://www.youtube.com/watch?v=040baVswZ_o',
    subjectId: 'nutrition',
    moduleId: 'unit-1-intro-nutrition',
    programId: 'B.Sc. Nursing',
    language: 'hi',
    displayOrder: 1,
    description: 'Classification of nutrients: macronutrients and micronutrients.'
  },
  {
    url: 'https://www.youtube.com/watch?v=pkqTxckySzA',
    subjectId: 'nutrition',
    moduleId: 'unit-6-nutritional-deficiencies',
    programId: 'B.Sc. Nursing',
    language: 'hinglish',
    displayOrder: 1,
    description: 'Nutritional deficiency disorders for B.Sc. Nursing.'
  }
];

/**
 * Idempotent seeder: verifies each candidate lecture and inserts it as pending_review
 * (requiring explicit faculty approval before publishing) without overwriting existing records.
 */
export const seedVerifiedCandidateLectures = async ({ institutionId = 'COLLEGE_001' } = {}) => {
  const results = [];
  for (const item of VERIFIED_CANDIDATE_LECTURES) {
    const verification = await verifyYouTubeVideo(item.url);
    if (!verification.videoId) {
      results.push({ url: item.url, status: 'skipped_invalid' });
      continue;
    }

    const existing = await VideoLecture.findOne({
      institutionId,
      moduleId: item.moduleId,
      youtubeVideoId: verification.videoId
    }).lean();

    if (existing) {
      results.push({ videoId: verification.videoId, moduleId: item.moduleId, status: 'already_exists' });
      continue;
    }

    await VideoLecture.create({
      institutionId,
      programId: item.programId,
      subjectId: item.subjectId,
      moduleId: item.moduleId,
      youtubeVideoId: verification.videoId,
      originalUrl: verification.originalUrl,
      title: verification.title || item.description,
      channel: verification.channel || '',
      duration: verification.duration || '',
      durationSeconds: verification.durationSeconds || 0,
      thumbnailUrl: verification.thumbnailUrl || `https://i.ytimg.com/vi/${verification.videoId}/hqdefault.jpg`,
      language: item.language,
      description: item.description,
      displayOrder: item.displayOrder,
      verificationStatus: verification.verificationStatus,
      verificationNote: verification.verificationNote || '',
      lastVerifiedAt: verification.lastVerifiedAt || new Date(),
      approvalStatus: 'pending_review',
      isPublished: false,
      createdBy: { uid: 'system_seed', name: 'Curriculum Curation Seed', role: 'admin' }
    });

    results.push({ videoId: verification.videoId, moduleId: item.moduleId, status: 'inserted_pending_review' });
  }
  return results;
};
