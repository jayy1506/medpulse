import mongoose from 'mongoose';

const novaMessageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    citations: { type: [mongoose.Schema.Types.Mixed], default: [] },
    isModelAnswer: { type: Boolean, default: false },
    timestamp: { type: Number, default: () => Date.now() }
  },
  { _id: false }
);

const novaConversationSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    userId: {
      type: String,
      required: true,
      index: true
    },
    title: {
      type: String,
      default: 'New chat',
      trim: true
    },
    subject: {
      type: String,
      default: 'All'
    },
    modelAnswerContext: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    messages: {
      type: [novaMessageSchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

novaConversationSchema.index({ userId: 1, updatedAt: -1 });

export const NovaConversation = mongoose.model('NovaConversation', novaConversationSchema);
export default NovaConversation;
