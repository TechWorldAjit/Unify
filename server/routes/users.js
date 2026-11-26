import express from 'express';
import { z } from 'zod';
import { Follow, GroupMember, Post, Resource, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { deleteFromCloudinary, uploadBufferToCloudinary } from '../services/cloudinary.js';
import { createAndEmitNotification } from '../services/notifications.js';
import { parsePagination, sanitizeUser } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth());

router.get('/directory', async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 24 });
    const q = (req.query.q || '').toString().trim();
    const role = (req.query.role || '').toString().trim();
    const department = (req.query.department || '').toString().trim();

    const filter = {
      university: req.universityId,
      isVerified: true,
      isSuspended: false,
    };
    if (role && ['student', 'teacher', 'admin'].includes(role)) {
      filter.role = role;
    }
    if (department && department !== 'all') {
      filter.department = new RegExp(`^${department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: rx }, { department: rx }, { courseOrDesignation: rx }, { email: rx }];
    }

    const [users, total, followingDocs] = await Promise.all([
      User.find(filter)
        .select('fullName role isUniversityAdmin department courseOrDesignation avatarUrl bio isOnline lastSeenAt followersCount followingCount privacySettings adminVerified')
        .sort({ isOnline: -1, fullName: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
      Follow.find({ follower: req.user._id }).select('following').lean(),
    ]);

    const followingSet = new Set(followingDocs.map((f) => String(f.following)));
    const items = users.map((u) => ({
      ...u,
      isOnline: u.privacySettings?.showOnlineStatus === false ? false : u.isOnline,
      isFollowing: followingSet.has(String(u._id)),
    }));

    res.json({ users: items, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    next(err);
  }
});

router.put('/me', (req, res, next) => {
  uploadSingle('avatar', 8 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100).optional(),
      department: z.string().trim().min(2).max(120).optional(),
      courseOrDesignation: z.string().trim().min(2).max(120).optional(),
      bio: z.string().trim().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update.' });
    }

    const user = await User.findById(req.user._id).populate('university', 'name slug domain city country inviteCode');
    const updates = parsed.data;
    if (updates.fullName !== undefined) user.fullName = updates.fullName;
    if (updates.department !== undefined) user.department = updates.department;
    if (updates.courseOrDesignation !== undefined) user.courseOrDesignation = updates.courseOrDesignation;
    if (updates.bio !== undefined) user.bio = updates.bio;

    if (req.file) {
      const uploaded = await uploadBufferToCloudinary(req.file, { folder: `unify/${req.universityId}/avatars` });
      if (user.avatarPublicId) {
        await deleteFromCloudinary(user.avatarPublicId, 'image');
      }
      user.avatarUrl = uploaded.url;
      user.avatarPublicId = uploaded.publicId;
    }

    await user.save();
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.put('/me/settings', async (req, res, next) => {
  try {
    const schema = z.object({
      privacySettings: z
        .object({
          profileVisibility: z.enum(['university', 'connections']).optional(),
          showOnlineStatus: z.boolean().optional(),
          allowDirectMessages: z.enum(['everyone', 'connections']).optional(),
        })
        .optional(),
      notificationPreferences: z
        .object({
          messages: z.boolean().optional(),
          groups: z.boolean().optional(),
          likesAndComments: z.boolean().optional(),
          announcements: z.boolean().optional(),
          calls: z.boolean().optional(),
          universityUpdates: z.boolean().optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid settings payload.' });
    }

    const user = await User.findById(req.user._id).populate('university', 'name slug domain city country inviteCode');
    if (parsed.data.privacySettings) {
      user.privacySettings = { ...user.privacySettings.toObject(), ...parsed.data.privacySettings };
    }
    if (parsed.data.notificationPreferences) {
      user.notificationPreferences = {
        ...user.notificationPreferences.toObject(),
        ...parsed.data.notificationPreferences,
      };
    }
    await user.save();
    res.json({ user: sanitizeUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const target = await User.findOne({
      _id: req.params.id,
      university: req.universityId,
      isSuspended: false,
    })
      .populate('university', 'name slug city country')
      .lean();

    if (!target) {
      return res.status(404).json({ error: 'User not found in your university community.' });
    }

    const isSelf = String(target._id) === String(req.user._id);
    const followEdge = isSelf
      ? null
      : await Follow.findOne({ follower: req.user._id, following: target._id }).lean();
    const isFollowing = Boolean(followEdge);

    const isRestricted =
      !isSelf && target.privacySettings?.profileVisibility === 'connections' && !isFollowing;

    const cleanProfile = sanitizeUser(target);
    if (!isSelf && target.privacySettings?.showOnlineStatus === false) {
      cleanProfile.isOnline = false;
    }

    if (isRestricted) {
      return res.json({
        user: cleanProfile,
        isFollowing,
        restricted: true,
        posts: [],
        resources: [],
        groups: [],
      });
    }

    const [posts, resources, memberships] = await Promise.all([
      Post.find({ author: target._id, university: req.universityId, group: null, isRemoved: false })
        .populate('author', 'fullName avatarUrl role department courseOrDesignation isUniversityAdmin adminVerified')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      Resource.find({ uploader: target._id, university: req.universityId, isRemoved: false })
        .populate('uploader', 'fullName avatarUrl role department')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
      GroupMember.find({ user: target._id, university: req.universityId, status: 'active' })
        .populate('group', 'name slug category visibility membersCount coverUrl description')
        .lean(),
    ]);

    res.json({
      user: cleanProfile,
      isFollowing,
      restricted: false,
      posts,
      resources,
      groups: memberships.map((m) => ({ ...m.group, memberRole: m.role })).filter((g) => g && g._id),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/follow', async (req, res, next) => {
  try {
    const targetId = req.params.id;
    if (String(targetId) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot follow yourself.' });
    }
    const target = await User.findOne({
      _id: targetId,
      university: req.universityId,
      isVerified: true,
      isSuspended: false,
    });
    if (!target) {
      return res.status(404).json({ error: 'User not found in your university.' });
    }

    const existing = await Follow.findOne({ follower: req.user._id, following: targetId });
    let following;
    if (existing) {
      await existing.deleteOne();
      await Promise.all([
        User.updateOne({ _id: req.user._id, followingCount: { $gt: 0 } }, { $inc: { followingCount: -1 } }),
        User.updateOne({ _id: targetId, followersCount: { $gt: 0 } }, { $inc: { followersCount: -1 } }),
      ]);
      following = false;
    } else {
      await Follow.create({ follower: req.user._id, following: targetId, university: req.universityId });
      await Promise.all([
        User.updateOne({ _id: req.user._id }, { $inc: { followingCount: 1 } }),
        User.updateOne({ _id: targetId }, { $inc: { followersCount: 1 } }),
      ]);
      following = true;
      await createAndEmitNotification({
        recipientId: targetId,
        actorId: req.user._id,
        universityId: req.universityId,
        type: 'follow',
        title: `${req.user.fullName} started following you`,
        body: `${req.user.department} • ${req.user.courseOrDesignation}`,
        link: `/profile/${req.user._id}`,
      });
    }

    const updatedTarget = await User.findById(targetId).select('followersCount').lean();
    res.json({ isFollowing: following, followersCount: updatedTarget?.followersCount ?? 0 });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/connections', async (req, res, next) => {
  try {
    const target = await User.findOne({ _id: req.params.id, university: req.universityId }).select('_id').lean();
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const [followers, following] = await Promise.all([
      Follow.find({ following: target._id, university: req.universityId })
        .populate('follower', 'fullName avatarUrl role department courseOrDesignation')
        .lean(),
      Follow.find({ follower: target._id, university: req.universityId })
        .populate('following', 'fullName avatarUrl role department courseOrDesignation')
        .lean(),
    ]);

    res.json({
      followers: followers.map((f) => f.follower).filter(Boolean),
      following: following.map((f) => f.following).filter(Boolean),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
