import mongoose from 'mongoose';

const aiMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'model'], required: true },
    content: { type: String, required: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const aiConversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    mode: {
      type: String,
      enum: ['chat', 'study_assistant', 'summarizer', 'quiz_generator', 'writing_assistant'],
      default: 'chat',
    },
    title: { type: String, trim: true, maxlength: 160, default: 'New AI Session' },
    messages: { type: [aiMessageSchema], default: [] },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

aiConversationSchema.index({ user: 1, lastUsedAt: -1 });

export default mongoose.model('AIConversation', aiConversationSchema);
