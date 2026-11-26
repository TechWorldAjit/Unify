import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Call, Conversation, Message, User } from '../models/index.js';
import { COOKIE_NAME } from '../middleware/auth.js';
import { createAndEmitNotification } from '../services/notifications.js';

function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

export function initSocketServer(httpServer) {
  const allowedOrigins = new Set([
    env.clientUrl,
    `http://localhost:${env.port}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);

  const io = new Server(httpServer, {
    cors: {
      origin(origin, cb) {
        if (!origin || allowedOrigins.has(origin)) return cb(null, true);
        return cb(new Error('Origin not allowed for Socket.IO'));
      },
      credentials: true,
    },
    allowRequest(req, cb) {
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.has(origin)) {
        return cb('Origin not allowed', false);
      }
      cb(null, true);
    },
  });

  const onlineConnections = new Map(); // userId -> Set<socketId>

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const token = cookies[COOKIE_NAME] || socket.handshake.auth?.token;
      if (!token) return next(new Error('Unauthorized'));
      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.sub).select('fullName avatarUrl role university isVerified isSuspended privacySettings');
      if (!user || user.isSuspended) {
        return next(new Error('Unauthorized'));
      }
      socket.user = user;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const uid = String(socket.user._id);
    const uniId = String(socket.user.university);

    socket.join(`user:${uid}`);
    socket.join(`univ:${uniId}`);

    if (!onlineConnections.has(uid)) {
      onlineConnections.set(uid, new Set());
    }
    onlineConnections.get(uid).add(socket.id);

    try {
      const userConvs = await Conversation.find({ participants: socket.user._id }).select('_id').lean();
      for (const c of userConvs) {
        socket.join(`conv:${c._id}`);
      }
      await User.updateOne({ _id: uid }, { isOnline: true, lastSeenAt: new Date() });
    } catch {
      // Non-fatal transient DB lookup error
    }
    if (socket.user.privacySettings?.showOnlineStatus !== false) {
      io.to(`univ:${uniId}`).emit('presence:update', { userId: uid, isOnline: true });
    }

    socket.on('conversation:join', async (conversationId) => {
      if (!conversationId) return;
      const conv = await Conversation.findOne({ _id: conversationId, participants: socket.user._id }).select('_id').lean();
      if (conv) socket.join(`conv:${conv._id}`);
    });

    socket.on('typing:start', ({ conversationId }) => {
      if (!conversationId) return;
      socket.to(`conv:${conversationId}`).emit('typing:update', {
        conversationId,
        userId: uid,
        fullName: socket.user.fullName,
        isTyping: true,
      });
    });

    socket.on('typing:stop', ({ conversationId }) => {
      if (!conversationId) return;
      socket.to(`conv:${conversationId}`).emit('typing:update', {
        conversationId,
        userId: uid,
        fullName: socket.user.fullName,
        isTyping: false,
      });
    });

    // Real-time WebRTC Call Signaling & Call Persistence
    socket.on('call:initiate', async ({ conversationId, calleeIds = [], callType = 'voice' }, ack) => {
      try {
        const conv = await Conversation.findOne({
          _id: conversationId,
          university: socket.user.university,
          participants: socket.user._id,
        }).lean();
        if (!conv) return ack?.({ error: 'Conversation not found.' });

        const targetIds = (calleeIds.length ? calleeIds : conv.participants)
          .map(String)
          .filter((id) => id !== uid);

        const call = await Call.create({
          conversation: conv._id,
          caller: socket.user._id,
          callees: targetIds,
          university: socket.user.university,
          callType: callType === 'video' ? 'video' : 'voice',
          status: 'ringing',
          startedAt: new Date(),
        });

        for (const targetId of targetIds) {
          io.to(`user:${targetId}`).emit('call:incoming', {
            callId: call._id,
            conversationId: conv._id,
            callType: call.callType,
            caller: {
              _id: socket.user._id,
              fullName: socket.user.fullName,
              avatarUrl: socket.user.avatarUrl,
              role: socket.user.role,
            },
          });

          await createAndEmitNotification({
            recipientId: targetId,
            actorId: socket.user._id,
            universityId: socket.user.university,
            type: 'call',
            title: `Incoming ${call.callType} call from ${socket.user.fullName}`,
            body: 'Open Messages to answer.',
            link: `/messages?conversation=${conv._id}`,
            metadata: { callId: call._id, callType: call.callType },
          });
        }

        ack?.({ callId: call._id, call });
      } catch (err) {
        ack?.({ error: err.message });
      }
    });

    socket.on('call:accept', async ({ callId }) => {
      const call = await Call.findOneAndUpdate(
        { _id: callId, university: socket.user.university },
        { status: 'accepted', answeredAt: new Date() },
        { new: true }
      );
      if (!call) return;
      io.to(`user:${call.caller}`).emit('call:accepted', {
        callId: call._id,
        conversationId: call.conversation,
        acceptedBy: { _id: uid, fullName: socket.user.fullName, avatarUrl: socket.user.avatarUrl },
      });
    });

    socket.on('call:reject', async ({ callId }) => {
      const call = await Call.findOneAndUpdate(
        { _id: callId, university: socket.user.university },
        { status: 'rejected', endedAt: new Date() },
        { new: true }
      );
      if (!call) return;
      io.to(`user:${call.caller}`).emit('call:rejected', {
        callId: call._id,
        rejectedBy: uid,
      });
    });

    socket.on('call:end', async ({ callId }) => {
      const call = await Call.findOne({ _id: callId, university: socket.user.university });
      if (!call) return;
      const endedAt = new Date();
      const durationSeconds = call.answeredAt
        ? Math.max(0, Math.round((endedAt.getTime() - call.answeredAt.getTime()) / 1000))
        : 0;
      call.status = call.answeredAt ? 'ended' : 'missed';
      call.endedAt = endedAt;
      call.durationSeconds = durationSeconds;
      await call.save();

      // Log call summary inside conversation thread
      const logMsg = await Message.create({
        conversation: call.conversation,
        sender: call.caller,
        university: call.university,
        type: 'call_log',
        content:
          call.status === 'ended'
            ? `${call.callType === 'video' ? 'Video' : 'Voice'} call • ${Math.floor(durationSeconds / 60)}m ${durationSeconds % 60}s`
            : `Missed ${call.callType} call`,
        readBy: [{ user: call.caller, readAt: endedAt }],
      });
      const hydratedLog = await Message.findById(logMsg._id).populate('sender', 'fullName avatarUrl role').lean();
      io.to(`conv:${call.conversation}`).emit('message:new', hydratedLog);

      const allParties = [String(call.caller), ...call.callees.map(String)];
      for (const p of allParties) {
        io.to(`user:${p}`).emit('call:ended', { callId: call._id, durationSeconds, status: call.status });
      }
    });

    socket.on('call:offer', ({ targetUserId, callId, sdp }) => {
      if (!targetUserId) return;
      io.to(`user:${targetUserId}`).emit('call:offer', { callId, fromUserId: uid, sdp });
    });

    socket.on('call:answer', ({ targetUserId, callId, sdp }) => {
      if (!targetUserId) return;
      io.to(`user:${targetUserId}`).emit('call:answer', { callId, fromUserId: uid, sdp });
    });

    socket.on('call:ice_candidate', ({ targetUserId, callId, candidate }) => {
      if (!targetUserId) return;
      io.to(`user:${targetUserId}`).emit('call:ice_candidate', { callId, fromUserId: uid, candidate });
    });

    socket.on('disconnect', async () => {
      const set = onlineConnections.get(uid);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineConnections.delete(uid);
          const lastSeenAt = new Date();
          try {
            await User.updateOne({ _id: uid }, { isOnline: false, lastSeenAt });
          } catch {
            // Non-fatal transient DB update error
          }
          if (socket.user.privacySettings?.showOnlineStatus !== false) {
            io.to(`univ:${uniId}`).emit('presence:update', { userId: uid, isOnline: false, lastSeenAt });
          }
        }
      }
    });
  });

  return io;
}
