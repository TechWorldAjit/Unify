import mongoose from 'mongoose';

const mediaSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, default: '' },
    resourceType: { type: String, enum: ['image', 'video', 'raw'], default: 'image' },
    format: { type: String, default: '' },
    mimeType: { type: String, default: '' },
    originalName: { type: String, default: '' },
    bytes: { type: Number, default: 0 },
  },
  { _id: false }
);

const postSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null, index: true },
    content: { type: String, trim: true, maxlength: 4000, default: '' },
    media: { type: [mediaSchema], default: [] },
    postType: { type: String, enum: ['post', 'announcement', 'shared'], default: 'post' },
    sharedPost: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', default: null },
    announcementMeta: {
      title: { type: String, trim: true, maxlength: 180, default: '' },
      priority: { type: String, enum: ['normal', 'important', 'urgent'], default: 'normal' },
      department: { type: String, trim: true, maxlength: 120, default: 'All Departments' },
    },
    savedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    likesCount: { type: Number, default: 0, min: 0 },
    commentsCount: { type: Number, default: 0, min: 0 },
    sharesCount: { type: Number, default: 0, min: 0 },
    isPinned: { type: Boolean, default: false },
    isRemoved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

postSchema.index({ university: 1, group: 1, isRemoved: 1, createdAt: -1 });
postSchema.index({ university: 1, postType: 1, createdAt: -1 });
postSchema.index({ savedBy: 1 });
postSchema.index({ content: 'text', 'announcementMeta.title': 'text' });

export default mongoose.model('Post', postSchema);
