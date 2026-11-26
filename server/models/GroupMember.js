import mongoose from 'mongoose';

const groupMemberSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true },
    role: { type: String, enum: ['admin', 'moderator', 'member'], default: 'member' },
    status: { type: String, enum: ['active', 'pending', 'invited'], default: 'active' },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

groupMemberSchema.index({ group: 1, user: 1 }, { unique: true });
groupMemberSchema.index({ group: 1, status: 1 });

export default mongoose.model('GroupMember', groupMemberSchema);
