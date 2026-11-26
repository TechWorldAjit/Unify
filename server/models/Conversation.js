import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['direct', 'group'], required: true, default: 'direct' },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
    title: { type: String, trim: true, maxlength: 120, default: '' },
    lastMessage: { type: mongoose.Schema.Types.ObjectId, ref: 'Message', default: null },
    lastMessageAt: { type: Date, default: Date.now },
    unreadCounts: { type: Map, of: Number, default: {} },
  },
  { timestamps: true }
);

conversationSchema.index({ university: 1, participants: 1, lastMessageAt: -1 });
conversationSchema.index({ group: 1 });

export default mongoose.model('Conversation', conversationSchema);
