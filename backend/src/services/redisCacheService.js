import crypto from 'crypto';
import { redis, isRedisCircuitOpen, markRedisUnavailable } from '../config/redis.js';

// Bounded local fast in-memory L1 cache (microsecond lookup)
const MAX_L1_ENTRIES = 2000;
const l1Cache = new Map();
const inFlightRequests = new Map();
let isReadOnlyWarned = false;

const setL1 = (key, value, ttlSeconds) => {
  if (l1Cache.size >= MAX_L1_ENTRIES && !l1Cache.has(key)) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey !== undefined) l1Cache.delete(oldestKey);
  }
  l1Cache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000
  });
};

const getEnvPrefix = () => {
  const ns = (process.env.REDIS_KEY_PREFIX || process.env.NODE_ENV || 'development').trim().toLowerCase();
  return `medpulse:${ns}:`;
};

const nsKey = (key) => {
  const prefix = getEnvPrefix();
  return String(key).startsWith(prefix) ? String(key) : `${prefix}${key}`;
};

const hashTokenKey = (token) =>
  `revoked_session:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;

/**
 * Get value from Upstash Redis cache (with L1 memory fallback)
 */
export const getCached = async (key) => {
  const scopedKey = nsKey(key);
  // 1. Check L1 local cache first
  const localItem = l1Cache.get(scopedKey);
  if (localItem) {
    if (Date.now() < localItem.expiresAt) {
      return localItem.value;
    }
    l1Cache.delete(scopedKey);
  }

  // 2. Check Upstash Redis (skip immediately if circuit is open)
  if (isRedisCircuitOpen()) {
    return null;
  }
  try {
    const redisVal = await redis.get(scopedKey);
    if (redisVal) {
      let parsed = redisVal;
      if (typeof redisVal === 'string' && (redisVal.startsWith('{') || redisVal.startsWith('['))) {
        try {
          parsed = JSON.parse(redisVal);
        } catch {}
      }
      setL1(scopedKey, parsed, 300);
      return parsed;
    }
  } catch {
    markRedisUnavailable(30000);
  }

  return null;
};

/**
 * Set value in Upstash Redis cache (with L1 memory fallback)
 * @param {string} key - Cache key
 * @param {any} value - Cache payload
 * @param {number} ttlSeconds - Expiration time in seconds (default: 7 days)
 */
export const setCached = async (key, value, ttlSeconds = 60 * 60 * 24 * 7) => {
  const scopedKey = nsKey(key);
  // 1. Always store in fast bounded L1 cache
  setL1(scopedKey, value, ttlSeconds);

  // 2. Store in Upstash Redis Cloud
  if (isRedisCircuitOpen()) return;
  try {
    const serialized = typeof value === 'object' ? JSON.stringify(value) : value;
    await redis.set(scopedKey, serialized, { ex: ttlSeconds });
  } catch (err) {
    if (err.message && err.message.includes('NOPERM') && !isReadOnlyWarned) {
      isReadOnlyWarned = true;
      console.log(
        '[Upstash Redis Cache] Note: The configured UPSTASH_REDIS_REST_TOKEN has read permissions. Cached items are served via high-speed memory cache. To enable cloud write persistence, supply your Primary (Read-Write) Upstash token.'
      );
    } else {
      markRedisUnavailable(30000);
    }
  }
};

/**
 * Delete a key from cache
 */
export const deleteCached = async (key) => {
  const scopedKey = nsKey(key);
  l1Cache.delete(scopedKey);
  if (isRedisCircuitOpen()) return;
  try {
    await redis.del(scopedKey);
  } catch {
    markRedisUnavailable(30000);
  }
};

/**
 * Stampede-protected Cache-Aside helper.
 * Deduplicates concurrent cache misses for the same key.
 */
export const getOrSetCache = async (key, fetcher, ttlSeconds = 300) => {
  const cached = await getCached(key);
  if (cached !== null && cached !== undefined) {
    return cached;
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const promise = (async () => {
    try {
      const fresh = await fetcher();
      if (fresh !== null && fresh !== undefined) {
        await setCached(key, fresh, ttlSeconds);
      }
      return fresh;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, promise);
  return promise;
};

/**
 * Revoke a session token in Redis + L1 memory
 */
export const revokeToken = async (token, ttlSeconds = 60 * 60 * 24 * 7) => {
  if (!token) return;
  await setCached(hashTokenKey(token), { revoked: true, revokedAt: Date.now() }, ttlSeconds);
};

/**
 * Check if a session token has been revoked
 */
export const isTokenRevoked = async (token) => {
  if (!token) return false;
  const entry = await getCached(hashTokenKey(token));
  return Boolean(entry && entry.revoked);
};

/**
 * Clear all cached items in L1 memory
 */
export const clearLocalCache = () => {
  l1Cache.clear();
};

export default {
  getCached,
  setCached,
  deleteCached,
  getOrSetCache,
  revokeToken,
  isTokenRevoked,
  clearLocalCache
};
