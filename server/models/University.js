import mongoose from 'mongoose';

const universitySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    domain: { type: String, trim: true, lowercase: true, default: '' },
    description: { type: String, trim: true, maxlength: 600, default: '' },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    country: { type: String, trim: true, maxlength: 80, default: '' },
    logoUrl: { type: String, default: '' },
    inviteCode: { type: String, trim: true, uppercase: true, default: '' },
    isVerified: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

universitySchema.index({ name: 'text', domain: 'text', city: 'text' });

export default mongoose.model('University', universitySchema);
