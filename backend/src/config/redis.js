import { Redis } from '@upstash/redis';
import dotenv from 'dotenv';

dotenv.config();

const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

let redisCircuitOpenUntil = 0;

export const isRedisCircuitOpen = () => Date.now() < redisCircuitOpenUntil;

export const markRedisUnavailable = (cooldownMs = 30000) => {
  redisCircuitOpenUntil = Date.now() + cooldownMs;
};

const createDisconnectedRedisStub = () => ({
  isConfigured: false,
  async ping() {
    throw new Error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not configured.');
  },
  async get() { return null; },
  async set() { return null; },
  async del() { return 0; },
  async incr() { return 1; },
  async expire() { return 0; },
  async ttl() { return -2; }
});

export const isRedisConfigured = Boolean(url && token);

if (!isRedisConfigured && process.env.NODE_ENV === 'production') {
  console.error('[Upstash Redis] CRITICAL: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured in production.');
}

// Fast-fail fetch wrapper (1500ms timeout + 30s circuit breaker) to prevent 16s API stalls
const fastRedisFetch = async (input, init = {}) => {
  if (isRedisCircuitOpen()) {
    throw new Error('Upstash Redis circuit open');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const resp = await fetch(input, { ...init, signal: controller.signal });
    return resp;
  } catch (err) {
    markRedisUnavailable(30000);
    throw err;
  } finally {
    clearTimeout(timeout);
  }
};

export const redis = isRedisConfigured
  ? new Redis({
    url,
    token,
    retry: { retries: 0 },
    fetch: fastRedisFetch
  })
  : createDisconnectedRedisStub();

/**
 * Healthcheck ping for Upstash Redis
 */
export const checkRedisConnection = async () => {
  if (!isRedisConfigured) {
    return { status: 'not_configured', error: 'UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set' };
  }
  try {
    const pong = await redis.ping();
    console.log(`[Upstash Redis] Connected successfully (Ping: ${pong})`);
    return { status: 'connected', ping: pong };
  } catch (err) {
    console.warn(`[Upstash Redis] Connection check warning: ${err.message}`);
    return { status: 'unavailable', error: err.message };
  }
};

export default redis;
