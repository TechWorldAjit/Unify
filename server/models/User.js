import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'teacher', 'admin'], required: true, default: 'student' },
    isUniversityAdmin: { type: Boolean, default: false },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    department: { type: String, required: true, trim: true, maxlength: 120 },
    courseOrDesignation: { type: String, required: true, trim: true, maxlength: 120 },
    bio: { type: String, trim: true, maxlength: 400, default: '' },
    avatarUrl: { type: String, default: '' },
    avatarPublicId: { type: String, default: '' },

    isVerified: { type: Boolean, default: false },
    adminVerified: { type: Boolean, default: false },
    verificationCodeHash: { type: String, select: false, default: null },
    verificationExpires: { type: Date, select: false, default: null },
    resetTokenHash: { type: String, select: false, default: null },
    resetTokenExpires: { type: Date, select: false, default: null },

    isSuspended: { type: Boolean, default: false },
    suspensionReason: { type: String, trim: true, maxlength: 300, default: '' },

    isOnline: { type: Boolean, default: false },
    lastSeenAt: { type: Date, default: Date.now },

    followersCount: { type: Number, default: 0, min: 0 },
    followingCount: { type: Number, default: 0, min: 0 },

    privacySettings: {
      profileVisibility: { type: String, enum: ['university', 'connections'], default: 'university' },
      showOnlineStatus: { type: Boolean, default: true },
      allowDirectMessages: { type: String, enum: ['everyone', 'connections'], default: 'everyone' },
    },

    notificationPreferences: {
      messages: { type: Boolean, default: true },
      groups: { type: Boolean, default: true },
      likesAndComments: { type: Boolean, default: true },
      announcements: { type: Boolean, default: true },
      calls: { type: Boolean, default: true },
      universityUpdates: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

userSchema.index({ university: 1, role: 1, isVerified: 1 });
userSchema.index({ fullName: 'text', department: 'text', courseOrDesignation: 'text' });

export default mongoose.model('User', userSchema);
