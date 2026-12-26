import express from 'express';
import multer from 'multer';
import {
  handleNovaChatStream,
  handleNovaModelAnswer,
  handleGetNovaHealth,
  handleListNovaConversations,
  handleDeleteNovaConversation,
  handleNovaContentUpload,
  handleListNovaContent,
  handleDeleteNovaContent,
  handleReindexNovaContent,
  handleGetNovaLogs
} from '../controllers/novaChatController.js';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { requireEntitlement } from '../middleware/entitlementGuard.js';
import { aiRateLimiter, ragDailyQuotaLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Multer in-memory storage for content uploads (10 MB limit with type whitelist)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024 // 10 MB
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/pdf',
      'text/plain',
      'text/markdown',
      'application/octet-stream'
    ];
    const allowedExtensions = ['.pdf', '.txt', '.md'];
    const isAllowedExt = allowedExtensions.some(ext =>
      file.originalname.toLowerCase().endsWith(ext)
    );

    if (allowedMimes.includes(file.mimetype) || isAllowedExt) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PDF, TXT, and MD files are permitted.'));
    }
  }
});

// Middleware to resolve authenticated user or fall back to student study session
const resolveNovaUser = async (req, res, next) => {
  try {
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1].trim();
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (token) {
      const mockRes = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json() { return this; }
      };
      await verifyFirebaseToken(req, mockRes, () => {});
    }
  } catch {}

  if (!req.user || !req.user.uid) {
    if (process.env.NODE_ENV === 'production') {
      return res.status(401).json({
        success: false,
        error: 'Authentication required to access Nova AI in production.'
      });
    }
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    req.user = {
      uid: `anon_${String(clientIp).replace(/[^a-zA-Z0-9._:-]/g, '_')}`,
      email: 'student@medpulse.edu',
      name: 'Nursing Student',
      role: 'student'
    };
  }
  return next();
};

// 0. Provider Health Check
router.get('/health', handleGetNovaHealth);

// 1. Streaming Chat SSE endpoint (rate-limited and daily-quota-capped by UID or IP)
router.post('/chat', resolveNovaUser, requireEntitlement('lexiAi'), aiRateLimiter, ragDailyQuotaLimiter, handleNovaChatStream);

// 1b. Dedicated EEQB Model Answer SSE endpoint (Redis + MongoDB cached)
router.post('/model-answer', resolveNovaUser, requireEntitlement('lexiAi'), aiRateLimiter, ragDailyQuotaLimiter, handleNovaModelAnswer);

// 1c. Persistent user-isolated NOVA conversation history (MongoDB + Redis)
router.get('/conversations', verifyFirebaseToken, handleListNovaConversations);
router.delete('/conversations/:id', verifyFirebaseToken, handleDeleteNovaConversation);

// 2. Chat history / audit logs (Requires authentication & elevated role)
router.get('/logs', verifyFirebaseToken, requireRole(['admin', 'faculty']), handleGetNovaLogs);

// 3. Content Ingestion endpoints: Strictly restricted to Admin and Faculty
router.post(
  '/content/upload',
  verifyFirebaseToken,
  requireRole(['admin', 'faculty']),
  upload.single('file'),
  handleNovaContentUpload
);

router.get('/content', verifyFirebaseToken, requireRole(['admin', 'faculty']), handleListNovaContent);

router.delete(
  '/content/:identifier',
  verifyFirebaseToken,
  requireRole(['admin', 'faculty']),
  handleDeleteNovaContent
);

router.post(
  '/content/reindex',
  verifyFirebaseToken,
  requireRole(['admin', 'faculty']),
  handleReindexNovaContent
);

export default router;
