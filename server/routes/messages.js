import express from 'express';
import { z } from 'zod';
import { Call, Conversation, Follow, Message, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { createAndEmitNotification } from '../services/notifications.js';
import { parsePagination } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth());

let ioRef = null;
export function bindMessageIO(io) {
  ioRef = io;
}

function maskOnlineStatus(userDoc, selfId) {
  if (!userDoc) return userDoc;
  if (String(userDoc._id) === String(selfId)) return userDoc;
  if (userDoc.privacySettings?.showOnlineStatus === false) {
    return { ...userDoc, isOnline: false };
  }
  return userDoc;
}

router.get('/conversations', async (req, res, next) => {
  try {
    const conversations = await Conversation.find({
      university: req.universityId,
      participants: req.user._id,
    })
      .populate('participants', 'fullName avatarUrl role department courseOrDesignation isOnline lastSeenAt privacySettings')
      .populate('group', 'name slug coverUrl category visibility')
      .populate({
        path: 'lastMessage',
        populate: { path: 'sender', select: 'fullName' },
      })
      .sort({ lastMessageAt: -1 })
      .lean();

    const uid = String(req.user._id);
    const formatted = conversations.map((c) => {
      const unreadMap = c.unreadCounts || {};
      const unreadCount = typeof unreadMap.get === 'function' ? unreadMap.get(uid) || 0 : unreadMap[uid] || 0;
      return {
        ...c,
        participants: (c.participants || []).map((p) => maskOnlineStatus(p, req.user._id)),
        unreadCount,
      };
    });

    res.json({ conversations: formatted });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations/direct', async (req, res, next) => {
  try {
    const recipientId = (req.body.recipientId || '').toString().trim();
    if (!recipientId) return res.status(400).json({ error: 'recipientId is required.' });
    if (String(recipientId) === String(req.user._id)) {
      return res.status(400).json({ error: 'Cannot start a direct conversation with yourself.' });
    }

    const recipient = await User.findOne({
      _id: recipientId,
      university: req.universityId,
      isVerified: true,
      isSuspended: false,
    });
    if (!recipient) return res.status(404).json({ error: 'Recipient not found in your university.' });

    if (recipient.privacySettings?.allowDirectMessages === 'connections') {
      const connected = await Follow.findOne({
        $or: [
          { follower: req.user._id, following: recipient._id },
          { follower: recipient._id, following: req.user._id },
        ],
      });
      if (!connected) {
        return res.status(403).json({
          error: `${recipient.fullName} only accepts direct messages from connections.`,
        });
      }
    }

    let conversation = await Conversation.findOne({
      type: 'direct',
      university: req.universityId,
      participants: { $all: [req.user._id, recipient._id], $size: 2 },
    });

    if (!conversation) {
      conversation = await Conversation.create({
        type: 'direct',
        university: req.universityId,
        participants: [req.user._id, recipient._id],
      });
    }

    const hydrated = await Conversation.findById(conversation._id)
      .populate('participants', 'fullName avatarUrl role department courseOrDesignation isOnline lastSeenAt privacySettings')
      .populate({
        path: 'lastMessage',
        populate: { path: 'sender', select: 'fullName' },
      })
      .lean();

    res.json({
      conversation: {
        ...hydrated,
        participants: (hydrated.participants || []).map((p) => maskOnlineStatus(p, req.user._id)),
        unreadCount: 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    if (!q) return res.json({ messages: [] });

    const myConvs = await Conversation.find({
      university: req.universityId,
      participants: req.user._id,
    })
      .select('_id')
      .lean();
    const convIds = myConvs.map((c) => c._id);

    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const messages = await Message.find({
      conversation: { $in: convIds },
      isDeleted: false,
      content: rx,
    })
      .populate('sender', 'fullName avatarUrl role')
      .populate('conversation', 'type title')
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();

    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      university: req.universityId,
      participants: req.user._id,
    });
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 40, maxLimit: 80 });
    const q = (req.query.q || '').toString().trim();

    const filter = { conversation: conv._id, isDeleted: false };
    if (q) {
      filter.content = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    }

    const [messagesDesc, total] = await Promise.all([
      Message.find(filter)
        .populate('sender', 'fullName avatarUrl role department')
        .populate({
          path: 'replyTo',
          select: 'content type sender attachment',
          populate: { path: 'sender', select: 'fullName' },
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Message.countDocuments(filter),
    ]);

    res.json({
      messages: messagesDesc.reverse(),
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations/:id/messages', (req, res, next) => {
  uploadSingle('file', 25 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      university: req.universityId,
      participants: req.user._id,
    });
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

    const schema = z.object({
      content: z.string().trim().max(5000).optional().default(''),
      type: z.enum(['text', 'image', 'video', 'document', 'voice']).optional(),
      replyToId: z.string().trim().optional().default(''),
      durationSec: z.coerce.number().min(0).max(3600).optional().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid message payload.' });
    }

    const { content, replyToId, durationSec } = parsed.data;
    let msgType = parsed.data.type || 'text';
    let attachment = undefined;

    if (req.file) {
      const uploaded = await uploadBufferToCloudinary(req.file, {
        folder: `unify/${req.universityId}/messages`,
      });
      attachment = { ...uploaded, durationSec };
      if (!parsed.data.type) {
        if (req.file.mimetype.startsWith('image/')) msgType = 'image';
        else if (req.file.mimetype.startsWith('video/')) msgType = 'video';
        else if (req.file.mimetype.startsWith('audio/')) msgType = 'voice';
        else msgType = 'document';
      }
    }

    if (!content && !attachment) {
      return res.status(400).json({ error: 'Message text or attachment is required.' });
    }

    const message = await Message.create({
      conversation: conv._id,
      sender: req.user._id,
      university: req.universityId,
      type: msgType,
      content,
      attachment,
      replyTo: replyToId || null,
      readBy: [{ user: req.user._id, readAt: new Date() }],
    });

    conv.lastMessage = message._id;
    conv.lastMessageAt = message.createdAt;
    const uid = String(req.user._id);
    for (const pId of conv.participants) {
      const key = String(pId);
      if (key !== uid) {
        const current = conv.unreadCounts.get(key) || 0;
        conv.unreadCounts.set(key, current + 1);
      }
    }
    await conv.save();

    const populated = await Message.findById(message._id)
      .populate('sender', 'fullName avatarUrl role department')
      .populate({
        path: 'replyTo',
        select: 'content type sender attachment',
        populate: { path: 'sender', select: 'fullName' },
      })
      .lean();

    if (ioRef) {
      ioRef.to(`conv:${conv._id}`).emit('message:new', populated);
      for (const pId of conv.participants) {
        ioRef.to(`user:${pId}`).emit('conversation:updated', {
          conversationId: conv._id,
          lastMessage: populated,
          lastMessageAt: conv.lastMessageAt,
        });
      }
    }

    const preview =
      content ||
      (msgType === 'voice' ? 'Sent a voice message' : msgType === 'image' ? 'Sent an image' : msgType === 'video' ? 'Sent a video' : 'Sent a document');

    await Promise.all(
      conv.participants
        .filter((p) => String(p) !== uid)
        .map((recipientId) =>
          createAndEmitNotification({
            recipientId,
            actorId: req.user._id,
            universityId: req.universityId,
            type: 'message',
            title: conv.type === 'group' ? `${req.user.fullName} in ${conv.title || 'Group'}` : `New message from ${req.user.fullName}`,
            body: preview.slice(0, 120),
            link: `/messages?conversation=${conv._id}`,
            metadata: { conversationId: conv._id, messageId: message._id },
          })
        )
    );

    res.status(201).json({ message: populated });
  } catch (err) {
    next(err);
  }
});

router.post('/conversations/:id/read', async (req, res, next) => {
  try {
    const conv = await Conversation.findOne({
      _id: req.params.id,
      university: req.universityId,
      participants: req.user._id,
    });
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

    const now = new Date();
    await Message.updateMany(
      {
        conversation: conv._id,
        'readBy.user': { $ne: req.user._id },
      },
      { $push: { readBy: { user: req.user._id, readAt: now } } }
    );

    conv.unreadCounts.set(String(req.user._id), 0);
    await conv.save();

    if (ioRef) {
      ioRef.to(`conv:${conv._id}`).emit('message:read_receipt', {
        conversationId: conv._id,
        userId: req.user._id,
        readAt: now,
      });
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:messageId/react', async (req, res, next) => {
  try {
    const emoji = (req.body.emoji || '').toString().trim().slice(0, 12);
    if (emoji !== '👍') return res.status(400).json({ error: 'Only like reaction (👍) is supported.' });

    const message = await Message.findOne({ _id: req.params.messageId, university: req.universityId });
    if (!message) return res.status(404).json({ error: 'Message not found.' });

    const conv = await Conversation.findOne({ _id: message.conversation, participants: req.user._id });
    if (!conv) return res.status(403).json({ error: 'Access denied.' });

    const existingIdx = message.reactions.findIndex(
      (r) => String(r.user) === String(req.user._id) && r.emoji === emoji
    );
    if (existingIdx >= 0) {
      message.reactions.splice(existingIdx, 1);
    } else {
      message.reactions.push({ user: req.user._id, emoji });
    }
    await message.save();

    if (ioRef) {
      ioRef.to(`conv:${conv._id}`).emit('message:reaction_update', {
        conversationId: conv._id,
        messageId: message._id,
        reactions: message.reactions,
      });
    }

    res.json({ reactions: message.reactions });
  } catch (err) {
    next(err);
  }
});

router.delete('/:messageId', async (req, res, next) => {
  try {
    const message = await Message.findOne({ _id: req.params.messageId, university: req.universityId });
    if (!message) return res.status(404).json({ error: 'Message not found.' });
    if (String(message.sender) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only delete your own messages.' });
    }
    message.isDeleted = true;
    message.content = '';
    await message.save();

    if (ioRef) {
      ioRef.to(`conv:${message.conversation}`).emit('message:deleted', {
        conversationId: message.conversation,
        messageId: message._id,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/calls/history', async (req, res, next) => {
  try {
    const calls = await Call.find({
      university: req.universityId,
      $or: [{ caller: req.user._id }, { callees: req.user._id }],
    })
      .populate('caller', 'fullName avatarUrl role department')
      .populate('callees', 'fullName avatarUrl role department')
      .populate('conversation', 'type title')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ calls });
  } catch (err) {
    next(err);
  }
});

export default router;
