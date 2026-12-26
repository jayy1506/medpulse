import crypto from 'crypto';
import { getCached, setCached } from '../services/redisCacheService.js';

const jobRegistry = new Map();

/**
 * Enqueue a background job with idempotency protection and exponential-backoff retries.
 * Safe when Redis is unavailable (falls back to in-process state tracking).
 */
export const enqueueBackgroundJob = async ({
  jobType,
  idempotencyKey = null,
  payload = {},
  handler,
  maxAttempts = 3,
  baseDelayMs = 150
}) => {
  if (typeof handler !== 'function') {
    throw new Error('Job handler function is required.');
  }

  const key =
    idempotencyKey ||
    `${jobType}:${crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)}`;
  const cacheKey = `bg_job:${key}`;

  // Duplicate prevention
  const existing = jobRegistry.get(key) || (await getCached(cacheKey));
  if (existing && (existing.status === 'completed' || existing.status === 'running')) {
    return { deduplicated: true, job: existing };
  }

  const jobRecord = {
    id: key,
    jobType,
    status: 'running',
    attempts: 0,
    maxAttempts,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    result: null,
    lastError: null
  };
  jobRegistry.set(key, jobRecord);
  await setCached(cacheKey, jobRecord, 3600);

  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    jobRecord.attempts = attempt;
    jobRecord.updatedAt = new Date().toISOString();
    try {
      const result = await handler(payload);
      jobRecord.status = 'completed';
      jobRecord.result = result ?? { ok: true };
      jobRecord.lastError = null;
      jobRecord.updatedAt = new Date().toISOString();
      jobRegistry.set(key, jobRecord);
      await setCached(cacheKey, jobRecord, 3600);
      return { deduplicated: false, job: jobRecord };
    } catch (err) {
      lastError = err;
      jobRecord.lastError = err.message || 'Job execution failed';
      if (attempt < maxAttempts) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  jobRecord.status = 'failed';
  jobRecord.updatedAt = new Date().toISOString();
  jobRegistry.set(key, jobRecord);
  await setCached(cacheKey, jobRecord, 3600);
  throw lastError;
};

export const getBackgroundJobStatus = async (jobId) => {
  return jobRegistry.get(jobId) || (await getCached(`bg_job:${jobId}`)) || null;
};
