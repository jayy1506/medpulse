import express from 'express';
import {
  upload,
  handleUploadDocument,
  handleListDocuments,
  handleDeleteDocument,
  handleSearchDocuments
} from '../controllers/documentController.js';
import { verifyFirebaseToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/roleGuard.js';

const router = express.Router();

// Require authentication for all document operations
router.use(verifyFirebaseToken);

// POST /api/documents - Upload & Index PDF, TXT, or MD (Admin & Faculty only)
router.post('/', requireRole(['admin', 'faculty']), upload.single('document'), handleUploadDocument);

// GET /api/documents - List all indexed documents
router.get('/', handleListDocuments);

// DELETE /api/documents/:id - Delete a document & its chunks (Admin & Faculty only)
router.delete('/:id', requireRole(['admin', 'faculty']), handleDeleteDocument);

// POST /api/documents/search - Direct search endpoint
router.post('/search', handleSearchDocuments);

export default router;
