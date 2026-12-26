import { getCached, setCached, deleteCached } from './redisCacheService.js';

const localVersionMap = new Map();

const versionKey = (institutionId = 'COLLEGE_001') =>
  `data_version:inst:${String(institutionId || 'COLLEGE_001')}`;

/**
 * Returns the current monotonic cache-version token for an institution.
 * Used in cache keys so mutations invalidate all derived views atomically without KEYS/SCAN.
 */
export const getInstitutionCacheVersion = async (institutionId = 'COLLEGE_001') => {
  const key = versionKey(institutionId);
  const cached = await getCached(key);
  if (cached !== null && cached !== undefined) {
    return String(cached);
  }
  return String(localVersionMap.get(key) || '1');
};

/**
 * Bumps the institution cache version and clears targeted user caches after mutations
 * (enrollment, assessment submission, clinical approval, feedback, account status change).
 */
export const invalidateInstitutionCaches = async (institutionId = 'COLLEGE_001', extraKeys = []) => {
  const key = versionKey(institutionId);
  const nextVer = String(Date.now());
  localVersionMap.set(key, nextVer);
  await Promise.all([
    setCached(key, nextVer, 60 * 60 * 24),
    ...extraKeys.filter(Boolean).map((k) => deleteCached(k))
  ]);
  return nextVer;
};
