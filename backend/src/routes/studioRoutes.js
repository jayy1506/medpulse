import express from 'express';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';
import { requireEntitlement } from '../middleware/entitlementGuard.js';
import {
  getStudioOverview,
  listDrafts,
  generateAiDraft,
  reviewDraft,
  deleteDraft
} from '../controllers/studioController.js';

const router = express.Router();

router.use(verifyFirebaseToken, requireEntitlement('curriculum'), requireRole(['faculty', 'admin']));

router.get('/overview', getStudioOverview);
router.get('/drafts', listDrafts);
router.post('/drafts/generate', generateAiDraft);
router.patch('/drafts/:id/review', reviewDraft);
router.delete('/drafts/:id', deleteDraft);

export default router;
