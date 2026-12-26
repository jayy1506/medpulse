import express from 'express';
import {
  handleAIQuery,
  checkMemorySimilarity,
  getStats,
  getEntries,
  clearCache
} from '../controllers/aiMemoryController.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';

const router = express.Router();

// Require cryptographic authentication for all AI memory endpoints
router.use(verifyFirebaseToken);

// Query AI with Token-Saving Memory Cache (protected by Upstash Rate Limiter)
router.post('/query', aiRateLimiter, handleAIQuery);

// Check if a query would hit memory cache
router.get('/check-similarity', checkMemorySimilarity);

// Get real-time stats on tokens saved and memory hits
router.get('/stats', getStats);

// Inspect cached memory queries (Admin & Faculty only)
router.get('/entries', requireRole(['admin', 'faculty']), getEntries);

// Reset memory cache (Admin & Faculty only)
router.post('/clear', requireRole(['admin', 'faculty']), clearCache);

export default router;
