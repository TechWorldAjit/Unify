import express from 'express';
import { z } from 'zod';
import { Announcement, Post } from '../models/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { uploadMultiple } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { notifyUniversityMembers } from '../services/notifications.js';

const router = express.Router();
router.use(requireAuth());

router.get('/', async (req, res, next) => {
  try {
    const department = (req.query.department || '').toString().trim();
    const filter = { university: req.universityId, group: null, isActive: true };
    if (department && department !== 'all' && department !== 'All Departments') {
      filter.$or = [{ department: 'All Departments' }, { department }];
    }
    const announcements = await Announcement.find(filter)
      .populate('author', 'fullName avatarUrl role department courseOrDesignation isUniversityAdmin')
      .sort({ isPinned: -1, createdAt: -1 })
      .limit(30)
      .lean();
    res.json({ announcements });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRoles('teacher', 'admin'), (req, res, next) => {
  uploadMultiple('attachments', 3, 25 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(3).max(180),
      content: z.string().trim().min(5).max(5000),
      priority: z.enum(['normal', 'important', 'urgent']).optional().default('normal'),
      department: z.string().trim().max(120).optional().default('All Departments'),
      isPinned: z.union([z.boolean(), z.string()]).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement.' });
    }
    const { title, content, priority, department } = parsed.data;
    const isPinned = parsed.data.isPinned === true || parsed.data.isPinned === 'true';

    const attachments = [];
    for (const file of req.files || []) {
      attachments.push(await uploadBufferToCloudinary(file, { folder: `unify/${req.universityId}/announcements` }));
    }

    const post = await Post.create({
      author: req.user._id,
      university: req.universityId,
      content,
      media: attachments,
      postType: 'announcement',
      announcementMeta: { title, priority, department },
      isPinned,
    });

    const announcement = await Announcement.create({
      author: req.user._id,
      university: req.universityId,
      title,
      content,
      priority,
      department,
      attachments,
      linkedPost: post._id,
      isPinned,
    });

    await notifyUniversityMembers({
      universityId: req.universityId,
      actorId: req.user._id,
      department,
      type: 'announcement',
      title: `Official Announcement: ${title}`,
      body: content.slice(0, 140),
      link: '/',
      metadata: { announcementId: announcement._id, postId: post._id, priority },
    });

    const populated = await Announcement.findById(announcement._id)
      .populate('author', 'fullName avatarUrl role department courseOrDesignation isUniversityAdmin')
      .lean();
    res.status(201).json({ announcement: populated });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/pin', requireRoles('teacher', 'admin'), async (req, res, next) => {
  try {
    const ann = await Announcement.findOne({ _id: req.params.id, university: req.universityId });
    if (!ann) return res.status(404).json({ error: 'Announcement not found.' });
    ann.isPinned = !ann.isPinned;
    await ann.save();
    if (ann.linkedPost) {
      await Post.updateOne({ _id: ann.linkedPost }, { isPinned: ann.isPinned });
    }
    res.json({ isPinned: ann.isPinned });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRoles('teacher', 'admin'), async (req, res, next) => {
  try {
    const ann = await Announcement.findOne({ _id: req.params.id, university: req.universityId });
    if (!ann) return res.status(404).json({ error: 'Announcement not found.' });
    const isAdmin = req.user.role === 'admin' || req.user.isUniversityAdmin;
    if (String(ann.author) !== String(req.user._id) && !isAdmin) {
      return res.status(403).json({ error: 'Only the author or university admin can remove this announcement.' });
    }
    ann.isActive = false;
    await ann.save();
    if (ann.linkedPost) {
      await Post.updateOne({ _id: ann.linkedPost }, { isRemoved: true });
    }
    res.json({ message: 'Announcement removed.' });
  } catch (err) {
    next(err);
  }
});

export default router;
