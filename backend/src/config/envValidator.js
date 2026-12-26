/**
 * Startup Environment Validator
 * Validates required production environment variables without printing secret values.
 */
export const validateProductionEnv = () => {
  const isProd = process.env.NODE_ENV === 'production';
  const missing = [];
  const warnings = [];

  if (process.env.ALLOW_DEV_AUTH === 'true' || process.env.MOCK_AUTH === 'true') {
    throw new Error('FATAL: ALLOW_DEV_AUTH and MOCK_AUTH are strictly forbidden in production.');
  }

  if (isProd) {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
      missing.push('JWT_SECRET (>= 32 chars)');
    }
    if (!process.env.MONGODB_URI) {
      missing.push('MONGODB_URI');
    }
    if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
      warnings.push('UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set (distributed cache & rate-limit degraded)');
    }
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
      warnings.push('FIREBASE_SERVICE_ACCOUNT not set (Firebase Admin user provisioning disabled)');
    }
    if (!process.env.CLIENT_URL && !process.env.RENDER_EXTERNAL_URL) {
      warnings.push('CLIENT_URL not set (required for decoupled Cloudflare Pages CORS)');
    }
  }

  return {
    ok: missing.length === 0,
    missing,
    warnings
  };
};
