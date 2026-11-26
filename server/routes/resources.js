import express from 'express';
import { z } from 'zod';
import { Group, GroupMember, Like, Resource } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { createAndEmitNotification } from '../services/notifications.js';
import { parsePagination } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth());

router.get('/', async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
    const q = (req.query.q || '').toString().trim();
    const department = (req.query.department || '').toString().trim();
    const course = (req.query.course || '').toString().trim();
    const semester = (req.query.semester || '').toString().trim();
    const category = (req.query.category || '').toString().trim();
    const groupId = (req.query.groupId || '').toString().trim();
    const bookmarked = req.query.bookmarked === 'true';

    const myGroupMemberships = await GroupMember.find({
      user: req.user._id,
      university: req.universityId,
      status: 'active',
    })
      .select('group')
      .lean();
    const myGroupIds = myGroupMemberships.map((m) => m.group);

    const filter = {
      university: req.universityId,
      isRemoved: false,
    };

    if (groupId) {
      filter.group = groupId;
    } else {
      filter.$or = [{ group: null }, { group: { $in: myGroupIds } }];
    }

    if (department && department !== 'all') filter.department = new RegExp(department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (course && course !== 'all') filter.course = new RegExp(course.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    if (semester && semester !== 'all') filter.semester = semester;
    if (category && category !== 'all') filter.category = category;
    if (bookmarked) filter.bookmarkedBy = req.user._id;

    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ title: rx }, { description: rx }, { subject: rx }, { course: rx }, { department: rx }] },
      ];
    }

    const [resources, total, departments, courses, semesters] = await Promise.all([
      Resource.find(filter)
        .populate('uploader', 'fullName avatarUrl role department')
        .populate('group', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Resource.countDocuments(filter),
      Resource.distinct('department', { university: req.universityId, isRemoved: false }),
      Resource.distinct('course', { university: req.universityId, isRemoved: false }),
      Resource.distinct('semester', { university: req.universityId, isRemoved: false }),
    ]);

    const resIds = resources.map((r) => r._id);
    const likes = await Like.find({ user: req.user._id, targetType: 'resource', targetId: { $in: resIds } })
      .select('targetId')
      .lean();
    const likedSet = new Set(likes.map((l) => String(l.targetId)));
    const uid = String(req.user._id);

    const hydrated = resources.map((r) => ({
      ...r,
      isLiked: likedSet.has(String(r._id)),
      isBookmarked: Array.isArray(r.bookmarkedBy) && r.bookmarkedBy.some((id) => String(id) === uid),
      bookmarkedBy: undefined,
    }));

    res.json({
      resources: hydrated,
      total,
      page,
      pages: Math.ceil(total / limit),
      facets: { departments, courses, semesters },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', (req, res, next) => {
  uploadSingle('file', 25 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PDF, presentation, or study document to upload.' });
    }
    const schema = z.object({
      title: z.string().trim().min(2).max(180),
      description: z.string().trim().max(1200).optional().default(''),
      category: z.enum(['notes', 'assignment', 'study_material', 'presentation', 'paper']).optional().default('notes'),
      department: z.string().trim().min(2).max(120),
      course: z.string().trim().min(2).max(120),
      subject: z.string().trim().min(2).max(120),
      semester: z.string().trim().min(1).max(40),
      groupId: z.string().trim().optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid resource metadata.' });
    }
    const { title, description, category, department, course, subject, semester, groupId } = parsed.data;

    let targetGroup = null;
    if (groupId) {
      targetGroup = await Group.findOne({ _id: groupId, university: req.universityId, isArchived: false });
      if (!targetGroup) return res.status(404).json({ error: 'Group not found.' });
      const member = await GroupMember.findOne({ group: targetGroup._id, user: req.user._id, status: 'active' });
      if (!member) return res.status(403).json({ error: 'Join the group before sharing resources there.' });
    }

    const uploadedFile = await uploadBufferToCloudinary(req.file, {
      folder: `unify/${req.universityId}/resources`,
    });

    const resource = await Resource.create({
      uploader: req.user._id,
      university: req.universityId,
      group: targetGroup ? targetGroup._id : null,
      title,
      description,
      category,
      department,
      course,
      subject,
      semester,
      file: uploadedFile,
    });

    const populated = await Resource.findById(resource._id)
      .populate('uploader', 'fullName avatarUrl role department')
      .populate('group', 'name')
      .lean();
    res.status(201).json({ resource: { ...populated, isLiked: false, isBookmarked: false } });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/like', async (req, res, next) => {
  try {
    const resource = await Resource.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!resource) return res.status(404).json({ error: 'Resource not found.' });
    const existing = await Like.findOne({ user: req.user._id, targetType: 'resource', targetId: resource._id });
    let isLiked;
    if (existing) {
      await existing.deleteOne();
      resource.likesCount = Math.max(0, resource.likesCount - 1);
      isLiked = false;
    } else {
      await Like.create({
        user: req.user._id,
        targetType: 'resource',
        targetId: resource._id,
        university: req.universityId,
      });
      resource.likesCount += 1;
      isLiked = true;
      await createAndEmitNotification({
        recipientId: resource.uploader,
        actorId: req.user._id,
        universityId: req.universityId,
        type: 'like',
        title: `${req.user.fullName} liked your resource`,
        body: resource.title,
        link: '/resources',
      });
    }
    await resource.save();
    res.json({ isLiked, likesCount: resource.likesCount });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/bookmark', async (req, res, next) => {
  try {
    const resource = await Resource.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!resource) return res.status(404).json({ error: 'Resource not found.' });
    const uid = String(req.user._id);
    const exists = resource.bookmarkedBy.some((id) => String(id) === uid);
    if (exists) {
      resource.bookmarkedBy = resource.bookmarkedBy.filter((id) => String(id) !== uid);
    } else {
      resource.bookmarkedBy.push(req.user._id);
    }
    await resource.save();
    res.json({ isBookmarked: !exists });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/download', async (req, res, next) => {
  try {
    const resource = await Resource.findOneAndUpdate(
      { _id: req.params.id, university: req.universityId, isRemoved: false },
      { $inc: { downloadsCount: 1 } },
      { new: true }
    ).lean();
    if (!resource) return res.status(404).json({ error: 'Resource not found.' });
    res.json({ url: resource.file.url, downloadsCount: resource.downloadsCount });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const resource = await Resource.findOne({ _id: req.params.id, university: req.universityId });
    if (!resource) return res.status(404).json({ error: 'Resource not found.' });
    const isAdmin = req.user.role === 'admin' || req.user.isUniversityAdmin;
    if (String(resource.uploader) !== String(req.user._id) && !isAdmin) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    resource.isRemoved = true;
    await resource.save();
    res.json({ message: 'Resource deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;
