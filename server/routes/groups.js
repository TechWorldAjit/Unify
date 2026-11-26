import express from 'express';
import { z } from 'zod';
import { Conversation, Group, GroupMember, Post, Resource, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { createAndEmitNotification } from '../services/notifications.js';
import { slugify } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth());

async function getMembership(groupId, userId) {
  return GroupMember.findOne({ group: groupId, user: userId }).lean();
}

router.get('/', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    const category = (req.query.category || '').toString().trim();
    const mine = req.query.mine === 'true';

    const myMemberships = await GroupMember.find({
      user: req.user._id,
      university: req.universityId,
    }).lean();
    const membershipMap = new Map(myMemberships.map((m) => [String(m.group), m]));

    const filter = { university: req.universityId, isArchived: false };
    if (category && category !== 'all') {
      filter.category = category;
    }
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { description: rx }, { category: rx }];
    }
    if (mine) {
      const activeGroupIds = myMemberships.filter((m) => m.status === 'active').map((m) => m.group);
      filter._id = { $in: activeGroupIds };
    }

    const groups = await Group.find(filter)
      .populate('createdBy', 'fullName avatarUrl role')
      .sort({ membersCount: -1, createdAt: -1 })
      .limit(60)
      .lean();

    const enriched = groups.map((g) => {
      const mem = membershipMap.get(String(g._id));
      return {
        ...g,
        membershipStatus: mem ? mem.status : 'none',
        memberRole: mem ? mem.role : null,
      };
    });

    res.json({ groups: enriched });
  } catch (err) {
    next(err);
  }
});

router.post('/', (req, res, next) => {
  uploadSingle('cover', 8 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      description: z.string().trim().max(1000).optional().default(''),
      category: z
        .enum(['Department', 'Course', 'Club', 'Events', 'Placements', 'Projects', 'General'])
        .optional()
        .default('General'),
      visibility: z.enum(['public', 'private']).optional().default('public'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid group payload.' });
    }
    const { name, description, category, visibility } = parsed.data;
    let slug = slugify(name);
    if (!slug) slug = `group-${Date.now()}`;
    const existingSlug = await Group.findOne({ university: req.universityId, slug });
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    let coverUrl = '';
    let coverPublicId = '';
    if (req.file) {
      const uploaded = await uploadBufferToCloudinary(req.file, { folder: `unify/${req.universityId}/groups` });
      coverUrl = uploaded.url;
      coverPublicId = uploaded.publicId;
    }

    const group = await Group.create({
      name,
      slug,
      description,
      category,
      visibility,
      coverUrl,
      coverPublicId,
      university: req.universityId,
      createdBy: req.user._id,
      membersCount: 1,
    });

    const conv = await Conversation.create({
      type: 'group',
      university: req.universityId,
      participants: [req.user._id],
      group: group._id,
      title: name,
    });

    group.conversation = conv._id;
    await group.save();

    await GroupMember.create({
      group: group._id,
      user: req.user._id,
      university: req.universityId,
      role: 'admin',
      status: 'active',
    });

    res.status(201).json({
      group: {
        ...group.toObject(),
        membershipStatus: 'active',
        memberRole: 'admin',
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId, isArchived: false })
      .populate('createdBy', 'fullName avatarUrl role department')
      .lean();
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const membership = await getMembership(group._id, req.user._id);
    const isActiveMember = membership?.status === 'active';
    const isGroupAdmin = membership?.status === 'active' && ['admin', 'moderator'].includes(membership.role);

    if (group.visibility === 'private' && !isActiveMember) {
      return res.json({
        group: { ...group, membershipStatus: membership?.status || 'none', memberRole: membership?.role || null },
        locked: true,
        members: [],
        pendingRequests: [],
        posts: [],
        resources: [],
      });
    }

    const [members, pendingRequests, posts, resources] = await Promise.all([
      GroupMember.find({ group: group._id, status: 'active' })
        .populate('user', 'fullName avatarUrl role department courseOrDesignation isOnline')
        .sort({ role: 1, createdAt: 1 })
        .lean(),
      isGroupAdmin
        ? GroupMember.find({ group: group._id, status: 'pending' })
            .populate('user', 'fullName avatarUrl role department courseOrDesignation')
            .lean()
        : Promise.resolve([]),
      Post.find({ group: group._id, university: req.universityId, isRemoved: false })
        .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
        .sort({ isPinned: -1, createdAt: -1 })
        .limit(40)
        .lean(),
      Resource.find({ group: group._id, university: req.universityId, isRemoved: false })
        .populate('uploader', 'fullName avatarUrl role department')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    res.json({
      group: {
        ...group,
        membershipStatus: membership?.status || 'none',
        memberRole: membership?.role || null,
      },
      locked: false,
      members,
      pendingRequests,
      posts,
      resources,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/join', async (req, res, next) => {
  try {
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId, isArchived: false });
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const existing = await GroupMember.findOne({ group: group._id, user: req.user._id });
    if (existing && existing.status === 'active') {
      return res.json({ status: 'active', membersCount: group.membersCount });
    }

    const acceptInvite = existing && existing.status === 'invited';
    const nextStatus = group.visibility === 'public' || acceptInvite ? 'active' : 'pending';

    if (existing) {
      existing.status = nextStatus;
      await existing.save();
    } else {
      await GroupMember.create({
        group: group._id,
        user: req.user._id,
        university: req.universityId,
        role: 'member',
        status: nextStatus,
      });
    }

    if (nextStatus === 'active') {
      group.membersCount += 1;
      await group.save();
      if (group.conversation) {
        await Conversation.updateOne(
          { _id: group.conversation },
          { $addToSet: { participants: req.user._id } }
        );
      }
    } else {
      const admins = await GroupMember.find({ group: group._id, role: { $in: ['admin', 'moderator'] }, status: 'active' });
      await Promise.all(
        admins.map((a) =>
          createAndEmitNotification({
            recipientId: a.user,
            actorId: req.user._id,
            universityId: req.universityId,
            type: 'group_request',
            title: `${req.user.fullName} requested to join ${group.name}`,
            body: `${req.user.department} • ${req.user.courseOrDesignation}`,
            link: `/groups/${group._id}`,
            metadata: { groupId: group._id },
          })
        )
      );
    }

    res.json({ status: nextStatus, membersCount: group.membersCount });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/leave', async (req, res, next) => {
  try {
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId });
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    const member = await GroupMember.findOne({ group: group._id, user: req.user._id });
    if (!member) return res.json({ status: 'none', membersCount: group.membersCount });

    const wasActive = member.status === 'active';
    await member.deleteOne();
    if (wasActive) {
      group.membersCount = Math.max(0, group.membersCount - 1);
      await group.save();
      if (group.conversation) {
        await Conversation.updateOne({ _id: group.conversation }, { $pull: { participants: req.user._id } });
      }
    }
    res.json({ status: 'none', membersCount: group.membersCount });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/invite', async (req, res, next) => {
  try {
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId });
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    const actor = await GroupMember.findOne({ group: group._id, user: req.user._id, status: 'active' });
    if (!actor || !['admin', 'moderator'].includes(actor.role)) {
      return res.status(403).json({ error: 'Only group admins or moderators can send invitations.' });
    }

    const targetUser = await User.findOne({
      _id: req.body.userId,
      university: req.universityId,
      isVerified: true,
      isSuspended: false,
    });
    if (!targetUser) return res.status(404).json({ error: 'User not found in your university.' });

    const existing = await GroupMember.findOne({ group: group._id, user: targetUser._id });
    if (existing?.status === 'active') {
      return res.status(400).json({ error: 'User is already a member.' });
    }

    if (existing) {
      existing.status = 'invited';
      existing.invitedBy = req.user._id;
      await existing.save();
    } else {
      await GroupMember.create({
        group: group._id,
        user: targetUser._id,
        university: req.universityId,
        role: 'member',
        status: 'invited',
        invitedBy: req.user._id,
      });
    }

    await createAndEmitNotification({
      recipientId: targetUser._id,
      actorId: req.user._id,
      universityId: req.universityId,
      type: 'group_invite',
      title: `Group invitation: ${group.name}`,
      body: `${req.user.fullName} invited you to join ${group.name}.`,
      link: `/groups/${group._id}`,
      metadata: { groupId: group._id },
    });

    res.json({ message: 'Invitation sent.' });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/requests/:userId', async (req, res, next) => {
  try {
    const action = req.body.action === 'approve' ? 'approve' : 'reject';
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId });
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const actor = await GroupMember.findOne({ group: group._id, user: req.user._id, status: 'active' });
    if (!actor || !['admin', 'moderator'].includes(actor.role)) {
      return res.status(403).json({ error: 'Group admin permission required.' });
    }

    const reqMember = await GroupMember.findOne({ group: group._id, user: req.params.userId, status: 'pending' });
    if (!reqMember) return res.status(404).json({ error: 'Join request not found.' });

    if (action === 'approve') {
      reqMember.status = 'active';
      await reqMember.save();
      group.membersCount += 1;
      await group.save();
      if (group.conversation) {
        await Conversation.updateOne({ _id: group.conversation }, { $addToSet: { participants: reqMember.user } });
      }
      await createAndEmitNotification({
        recipientId: reqMember.user,
        actorId: req.user._id,
        universityId: req.universityId,
        type: 'group_invite',
        title: `Approved to join ${group.name}`,
        body: 'Your request to join the group has been approved.',
        link: `/groups/${group._id}`,
        metadata: { groupId: group._id },
      });
    } else {
      await reqMember.deleteOne();
    }

    res.json({ message: action === 'approve' ? 'Member approved.' : 'Request declined.', membersCount: group.membersCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/members/:userId/role', async (req, res, next) => {
  try {
    const role = ['admin', 'moderator', 'member'].includes(req.body.role) ? req.body.role : null;
    if (!role) return res.status(400).json({ error: 'Invalid role.' });
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId });
    if (!group) return res.status(404).json({ error: 'Group not found.' });

    const actor = await GroupMember.findOne({ group: group._id, user: req.user._id, status: 'active' });
    if (!actor || actor.role !== 'admin') {
      return res.status(403).json({ error: 'Only group admins can change member roles.' });
    }

    const updated = await GroupMember.findOneAndUpdate(
      { group: group._id, user: req.params.userId, status: 'active' },
      { role },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: 'Member not found.' });
    res.json({ member: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
