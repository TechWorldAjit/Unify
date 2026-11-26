import crypto from 'crypto';
import express from 'express';
import { Announcement, Comment, Group, Post, Report, Resource, University, User } from '../models/index.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { createAndEmitNotification } from '../services/notifications.js';

const router = express.Router();
router.use(requireAuth(), requireAdmin);

router.get('/overview', async (req, res, next) => {
  try {
    const [
      university,
      totalUsers,
      pendingVerifications,
      suspendedUsers,
      totalPosts,
      totalAnnouncements,
      totalGroups,
      totalResources,
      pendingReports,
    ] = await Promise.all([
      University.findById(req.universityId).lean(),
      User.countDocuments({ university: req.universityId }),
      User.countDocuments({ university: req.universityId, isVerified: false }),
      User.countDocuments({ university: req.universityId, isSuspended: true }),
      Post.countDocuments({ university: req.universityId, isRemoved: false }),
      Announcement.countDocuments({ university: req.universityId, isActive: true }),
      Group.countDocuments({ university: req.universityId, isArchived: false }),
      Resource.countDocuments({ university: req.universityId, isRemoved: false }),
      Report.countDocuments({ university: req.universityId, status: 'pending' }),
    ]);

    res.json({
      university,
      stats: {
        totalUsers,
        pendingVerifications,
        suspendedUsers,
        totalPosts,
        totalAnnouncements,
        totalGroups,
        totalResources,
        pendingReports,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/university', async (req, res, next) => {
  try {
    const university = await University.findById(req.universityId);
    if (!university) return res.status(404).json({ error: 'University not found.' });

    if (req.body.description !== undefined) university.description = String(req.body.description).trim().slice(0, 600);
    if (req.body.city !== undefined) university.city = String(req.body.city).trim().slice(0, 80);
    if (req.body.country !== undefined) university.country = String(req.body.country).trim().slice(0, 80);
    if (req.body.regenerateInviteCode) {
      university.inviteCode = `UNI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    }
    await university.save();
    res.json({ university });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const filter = { university: req.universityId };
    if (req.query.status === 'unverified') filter.isVerified = false;
    if (req.query.status === 'suspended') filter.isSuspended = true;
    if (req.query.role && ['student', 'teacher', 'admin'].includes(req.query.role)) filter.role = req.query.role;
    if (req.query.q) {
      const rx = new RegExp(req.query.q.toString().trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ fullName: rx }, { email: rx }, { department: rx }];
    }

    const users = await User.find(filter)
      .select('-passwordHash -verificationCodeHash -resetTokenHash')
      .sort({ isVerified: 1, createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/verify', async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.params.id, university: req.universityId });
    if (!user) return res.status(404).json({ error: 'Member not found.' });

    const nextVerified = req.body.isVerified !== undefined ? Boolean(req.body.isVerified) : !user.isVerified;
    user.isVerified = nextVerified;
    user.adminVerified = nextVerified;
    await user.save();

    if (nextVerified) {
      await createAndEmitNotification({
        recipientId: user._id,
        actorId: req.user._id,
        universityId: req.universityId,
        type: 'university_update',
        title: 'University membership verified',
        body: 'An administrator has verified your university account.',
        link: '/',
      });
    }

    res.json({ isVerified: user.isVerified, adminVerified: user.adminVerified });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/suspend', async (req, res, next) => {
  try {
    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({ error: 'You cannot suspend your own account.' });
    }
    const user = await User.findOne({ _id: req.params.id, university: req.universityId });
    if (!user) return res.status(404).json({ error: 'Member not found.' });

    const suspend = req.body.isSuspended !== undefined ? Boolean(req.body.isSuspended) : !user.isSuspended;
    user.isSuspended = suspend;
    user.suspensionReason = suspend ? String(req.body.reason || 'Policy violation').slice(0, 300) : '';
    await user.save();
    res.json({ isSuspended: user.isSuspended, suspensionReason: user.suspensionReason });
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.params.id, university: req.universityId });
    if (!user) return res.status(404).json({ error: 'Member not found.' });
    if (req.body.role && ['student', 'teacher', 'admin'].includes(req.body.role)) {
      user.role = req.body.role;
    }
    if (req.body.isUniversityAdmin !== undefined) {
      user.isUniversityAdmin = Boolean(req.body.isUniversityAdmin);
    }
    await user.save();
    res.json({ role: user.role, isUniversityAdmin: user.isUniversityAdmin });
  } catch (err) {
    next(err);
  }
});

router.get('/posts', async (req, res, next) => {
  try {
    const posts = await Post.find({ university: req.universityId, isRemoved: false })
      .populate('author', 'fullName email role department')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

router.delete('/posts/:id', async (req, res, next) => {
  try {
    const post = await Post.findOneAndUpdate(
      { _id: req.params.id, university: req.universityId },
      { isRemoved: true },
      { new: true }
    );
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    await Announcement.updateMany({ linkedPost: post._id }, { isActive: false });
    res.json({ message: 'Post removed by administrator.' });
  } catch (err) {
    next(err);
  }
});

router.get('/groups', async (req, res, next) => {
  try {
    const groups = await Group.find({ university: req.universityId })
      .populate('createdBy', 'fullName email')
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();
    res.json({ groups });
  } catch (err) {
    next(err);
  }
});

router.patch('/groups/:id/archive', async (req, res, next) => {
  try {
    const group = await Group.findOne({ _id: req.params.id, university: req.universityId });
    if (!group) return res.status(404).json({ error: 'Group not found.' });
    group.isArchived = !group.isArchived;
    await group.save();
    res.json({ isArchived: group.isArchived });
  } catch (err) {
    next(err);
  }
});

router.get('/reports', async (req, res, next) => {
  try {
    const status = (req.query.status || 'pending').toString();
    const filter = { university: req.universityId };
    if (status !== 'all') filter.status = status;

    const reports = await Report.find(filter)
      .populate('reporter', 'fullName email role')
      .populate('reviewedBy', 'fullName')
      .sort({ createdAt: -1 })
      .limit(60)
      .lean();

    // Hydrate brief preview of reported targets
    const enriched = await Promise.all(
      reports.map(async (r) => {
        let preview = '';
        if (r.targetType === 'post') {
          const p = await Post.findById(r.targetId).select('content announcementMeta isRemoved').lean();
          preview = p ? (p.announcementMeta?.title || p.content || '[Media post]').slice(0, 140) : '[Deleted]';
        } else if (r.targetType === 'comment') {
          const c = await Comment.findById(r.targetId).select('content').lean();
          preview = c ? c.content.slice(0, 140) : '[Deleted]';
        } else if (r.targetType === 'resource') {
          const resDoc = await Resource.findById(r.targetId).select('title subject').lean();
          preview = resDoc ? `${resDoc.title} (${resDoc.subject})` : '[Deleted]';
        } else if (r.targetType === 'user') {
          const u = await User.findById(r.targetId).select('fullName email').lean();
          preview = u ? `${u.fullName} (${u.email})` : '[Deleted]';
        } else if (r.targetType === 'group') {
          const g = await Group.findById(r.targetId).select('name').lean();
          preview = g ? g.name : '[Deleted]';
        }
        return { ...r, targetPreview: preview };
      })
    );

    res.json({ reports: enriched });
  } catch (err) {
    next(err);
  }
});

router.patch('/reports/:id', async (req, res, next) => {
  try {
    const report = await Report.findOne({ _id: req.params.id, university: req.universityId });
    if (!report) return res.status(404).json({ error: 'Report not found.' });

    const { status, resolutionNote, removeTarget } = req.body;
    if (['reviewed', 'resolved', 'dismissed'].includes(status)) {
      report.status = status;
    } else {
      report.status = 'resolved';
    }
    report.reviewedBy = req.user._id;
    report.resolutionNote = String(resolutionNote || '').slice(0, 500);
    await report.save();

    if (removeTarget) {
      if (report.targetType === 'post') {
        await Post.updateOne({ _id: report.targetId, university: req.universityId }, { isRemoved: true });
        await Announcement.updateMany({ linkedPost: report.targetId }, { isActive: false });
      } else if (report.targetType === 'comment') {
        await Comment.updateOne({ _id: report.targetId, university: req.universityId }, { isRemoved: true });
      } else if (report.targetType === 'resource') {
        await Resource.updateOne({ _id: report.targetId, university: req.universityId }, { isRemoved: true });
      } else if (report.targetType === 'group') {
        await Group.updateOne({ _id: report.targetId, university: req.universityId }, { isArchived: true });
      } else if (report.targetType === 'user' && String(report.targetId) !== String(req.user._id)) {
        await User.updateOne(
          { _id: report.targetId, university: req.universityId },
          { isSuspended: true, suspensionReason: report.reason }
        );
      }
    }

    res.json({ report });
  } catch (err) {
    next(err);
  }
});

export default router;
