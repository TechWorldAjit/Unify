import mongoose from 'mongoose';

const resourceSchema = new mongoose.Schema(
  {
    uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', default: null, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, maxlength: 1200, default: '' },
    category: {
      type: String,
      enum: ['notes', 'assignment', 'study_material', 'presentation', 'paper'],
      default: 'notes',
    },
    department: { type: String, required: true, trim: true, maxlength: 120 },
    course: { type: String, required: true, trim: true, maxlength: 120 },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    semester: { type: String, required: true, trim: true, maxlength: 40 },
    file: {
      url: { type: String, required: true },
      publicId: { type: String, default: '' },
      resourceType: { type: String, default: 'raw' },
      format: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      originalName: { type: String, required: true },
      bytes: { type: Number, default: 0 },
    },
    likesCount: { type: Number, default: 0, min: 0 },
    downloadsCount: { type: Number, default: 0, min: 0 },
    bookmarkedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    isRemoved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

resourceSchema.index({ university: 1, department: 1, course: 1, semester: 1, createdAt: -1 });
resourceSchema.index({ title: 'text', description: 'text', subject: 'text', course: 'text', department: 'text' });

export default mongoose.model('Resource', resourceSchema);
