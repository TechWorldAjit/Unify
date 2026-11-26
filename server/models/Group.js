import mongoose from 'mongoose';

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    category: {
      type: String,
      enum: ['Department', 'Course', 'Club', 'Events', 'Placements', 'Projects', 'General'],
      default: 'General',
    },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    visibility: { type: String, enum: ['public', 'private'], default: 'public' },
    coverUrl: { type: String, default: '' },
    coverPublicId: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', default: null },
    membersCount: { type: Number, default: 1, min: 0 },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

groupSchema.index({ university: 1, slug: 1 }, { unique: true });
groupSchema.index({ name: 'text', description: 'text', category: 'text' });

export default mongoose.model('Group', groupSchema);
