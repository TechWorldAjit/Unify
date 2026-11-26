import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    content: { type: String, required: true, trim: true, maxlength: 5000 },
    priority: { type: String, enum: ['normal', 'important', 'urgent'], default: 'normal' },
    department: { type: String, trim: true, maxlength: 120, default: 'All Departments' },
    attachments: [
      {
        url: { type: String, required: true },
        publicId: { type: String, default: '' },
        resourceType: { type: String, default: 'raw' },
        mimeType: { type: String, default: '' },
        originalName: { type: String, default: '' },
        bytes: { type: Number, default: 0 },
      },
    ],
    linkedPost: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', default: null },
    isPinned: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

announcementSchema.index({ university: 1, isActive: 1, isPinned: -1, createdAt: -1 });

export default mongoose.model('Announcement', announcementSchema);
