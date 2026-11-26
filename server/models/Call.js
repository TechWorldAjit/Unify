import mongoose from 'mongoose';

const callSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    caller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    callees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }],
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    callType: { type: String, enum: ['voice', 'video'], required: true, default: 'voice' },
    status: {
      type: String,
      enum: ['ringing', 'accepted', 'rejected', 'missed', 'ended'],
      default: 'ringing',
    },
    startedAt: { type: Date, default: Date.now },
    answeredAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

callSchema.index({ university: 1, caller: 1, createdAt: -1 });
callSchema.index({ university: 1, callees: 1, createdAt: -1 });

export default mongoose.model('Call', callSchema);
