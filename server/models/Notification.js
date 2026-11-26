import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    university: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true, index: true },
    type: {
      type: String,
      enum: [
        'message',
        'group_invite',
        'group_request',
        'like',
        'comment',
        'announcement',
        'group_post',
        'call',
        'follow',
        'university_update',
      ],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, trim: true, maxlength: 400, default: '' },
    link: { type: String, default: '/' },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
