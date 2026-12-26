import {
  listConversations,
  getConversation,
  createConversation,
  updateConversationTitle,
  deleteConversation
} from '../services/dbSqlite.js';

const getRequesterId = (req) => req.user?.uid || String(req.user?._id || req.user?.id || '');
const isOwnerOrAdmin = (conv, req) => {
  if (!conv) return false;
  if (req.user?.role === 'admin') return true;
  const requesterId = getRequesterId(req);
  if (!conv.user_id) return true; // Legacy rows created prior to user_id migration
  return conv.user_id === requesterId;
};

export const handleGetConversations = (req, res) => {
  try {
    const userId = req.user?.role === 'admin' ? null : getRequesterId(req);
    const list = listConversations(userId);
    res.json({ success: true, conversations: list });
  } catch (err) {
    console.error('[ConversationController] list error:', err);
    res.status(500).json({ success: false, error: 'Failed to retrieve conversations.' });
  }
};

export const handleGetConversationById = (req, res) => {
  const { id } = req.params;
  try {
    const conv = getConversation(id);
    if (!conv) {
      return res.status(404).json({ success: false, error: 'Conversation not found.' });
    }
    if (!isOwnerOrAdmin(conv, req)) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not own this conversation.' });
    }
    res.json({ success: true, conversation: conv });
  } catch (err) {
    console.error('[ConversationController] getById error:', err);
    res.status(500).json({ success: false, error: 'Failed to retrieve conversation details.' });
  }
};

export const handleCreateConversation = (req, res) => {
  const { id, title } = req.body;
  const convId = id || `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const userId = getRequesterId(req) || null;
  try {
    const created = createConversation(convId, title || 'New chat', '', userId);
    res.status(201).json({ success: true, conversation: created });
  } catch (err) {
    console.error('[ConversationController] create error:', err);
    res.status(500).json({ success: false, error: 'Failed to create conversation.' });
  }
};

export const handleRenameConversation = (req, res) => {
  const { id } = req.params;
  const { title } = req.body;

  if (!title || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ success: false, error: 'Title is required and must be a non-empty string.' });
  }

  try {
    const existing = getConversation(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Conversation not found.' });
    }
    if (!isOwnerOrAdmin(existing, req)) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not own this conversation.' });
    }
    const updated = updateConversationTitle(id, title.trim());
    res.json({ success: true, conversation: updated });
  } catch (err) {
    console.error('[ConversationController] rename error:', err);
    res.status(500).json({ success: false, error: 'Failed to rename conversation.' });
  }
};

export const handleDeleteConversation = (req, res) => {
  const { id } = req.params;
  try {
    const existing = getConversation(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Conversation not found or already deleted.' });
    }
    if (!isOwnerOrAdmin(existing, req)) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not own this conversation.' });
    }
    deleteConversation(id);
    res.json({ success: true, message: 'Conversation deleted successfully.' });
  } catch (err) {
    console.error('[ConversationController] delete error:', err);
    res.status(500).json({ success: false, error: 'Failed to delete conversation.' });
  }
};
