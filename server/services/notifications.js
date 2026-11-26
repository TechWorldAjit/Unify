import { Notification, User } from '../models/index.js';

let ioInstance = null;

export function bindNotificationIO(io) {
  ioInstance = io;
}

const PREF_KEY_BY_TYPE = {
  message: 'messages',
  group_invite: 'groups',
  group_request: 'groups',
  group_post: 'groups',
  like: 'likesAndComments',
  comment: 'likesAndComments',
  announcement: 'announcements',
  call: 'calls',
  university_update: 'universityUpdates',
  follow: 'likesAndComments',
};

export async function createAndEmitNotification({
  recipientId,
  actorId = null,
  universityId,
  type,
  title,
  body = '',
  link = '/',
  metadata = {},
}) {
  if (!recipientId || (actorId && String(recipientId) === String(actorId))) {
    return null;
  }

  const recipient = await User.findById(recipientId).select('notificationPreferences university').lean();
  if (!recipient || String(recipient.university) !== String(universityId)) {
    return null;
  }

  const prefKey = PREF_KEY_BY_TYPE[type];
  if (prefKey && recipient.notificationPreferences && recipient.notificationPreferences[prefKey] === false) {
    return null;
  }

  const notification = await Notification.create({
    recipient: recipientId,
    actor: actorId,
    university: universityId,
    type,
    title,
    body,
    link,
    metadata,
  });

  const populated = await Notification.findById(notification._id)
    .populate('actor', 'fullName avatarUrl role department')
    .lean();

  if (ioInstance) {
    ioInstance.to(`user:${recipientId}`).emit('notification:new', populated);
  }
  return populated;
}

export async function notifyUniversityMembers({
  universityId,
  actorId,
  department = 'All Departments',
  type,
  title,
  body,
  link,
  metadata = {},
}) {
  const filter = {
    university: universityId,
    isVerified: true,
    isSuspended: false,
    _id: { $ne: actorId },
  };
  if (department && department !== 'All Departments') {
    filter.department = department;
  }
  const members = await User.find(filter).select('_id notificationPreferences').lean();
  const prefKey = PREF_KEY_BY_TYPE[type];
  const eligibleIds = members
    .filter((m) => !prefKey || !m.notificationPreferences || m.notificationPreferences[prefKey] !== false)
    .map((m) => m._id);

  if (eligibleIds.length === 0) return [];

  const docs = eligibleIds.map((rid) => ({
    recipient: rid,
    actor: actorId,
    university: universityId,
    type,
    title,
    body,
    link,
    metadata,
  }));

  const inserted = await Notification.insertMany(docs);
  if (ioInstance) {
    const actor = actorId ? await User.findById(actorId).select('fullName avatarUrl role department').lean() : null;
    for (const item of inserted) {
      ioInstance.to(`user:${item.recipient}`).emit('notification:new', {
        ...item.toObject(),
        actor,
      });
    }
  }
  return inserted;
}
