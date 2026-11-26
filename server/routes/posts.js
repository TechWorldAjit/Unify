import express from 'express';
import { z } from 'zod';
import { Announcement, Comment, Follow, Group, GroupMember, Like, Post, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadMultiple } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { createAndEmitNotification, notifyUniversityMembers } from '../services/notifications.js';
import { parsePagination } from '../utils/helpers.js';

const router = express.Router();
router.use(requireAuth());

async function hydratePosts(posts, userId) {
  if (!posts.length) return [];
  const postIds = posts.map((p) => p._id);
  const likes = await Like.find({ user: userId, targetType: 'post', targetId: { $in: postIds } })
    .select('targetId')
    .lean();
  const likedSet = new Set(likes.map((l) => String(l.targetId)));
  const uidStr = String(userId);

  return posts.map((p) => ({
    ...p,
    isLiked: likedSet.has(String(p._id)),
    isSaved: Array.isArray(p.savedBy) && p.savedBy.some((id) => String(id) === uidStr),
    savedBy: undefined,
  }));
}

router.get('/feed', async (req, res, next) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 15 });
    const filterType = (req.query.filter || 'all').toString();
    const q = (req.query.q || '').toString().trim();

    const query = {
      university: req.universityId,
      group: null,
      isRemoved: false,
    };

    if (filterType === 'announcements') {
      query.postType = 'announcement';
    } else if (filterType === 'saved') {
      query.savedBy = req.user._id;
    } else if (filterType === 'following') {
      const follows = await Follow.find({ follower: req.user._id }).select('following').lean();
      const ids = follows.map((f) => f.following);
      ids.push(req.user._id);
      query.author = { $in: ids };
    }

    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ content: rx }, { 'announcementMeta.title': rx }];
    }

    const [posts, total] = await Promise.all([
      Post.find(query)
        .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
        .populate({
          path: 'sharedPost',
          populate: {
            path: 'author',
            select: 'fullName avatarUrl role department courseOrDesignation',
          },
        })
        .sort({ isPinned: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Post.countDocuments(query),
    ]);

    const items = await hydratePosts(posts, req.user._id);
    res.json({ posts: items, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    next(err);
  }
});

router.get('/explore', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    const department = (req.query.department || '').toString().trim();

    const postFilter = {
      university: req.universityId,
      group: null,
      isRemoved: false,
    };
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      postFilter.$or = [{ content: rx }, { 'announcementMeta.title': rx }];
    }

    const followingDocs = await Follow.find({ follower: req.user._id }).select('following').lean();
    const followingIds = followingDocs.map((f) => f.following);

    const peopleFilter = {
      university: req.universityId,
      isVerified: true,
      isSuspended: false,
      _id: { $nin: [...followingIds, req.user._id] },
    };
    if (department && department !== 'all') {
      peopleFilter.department = new RegExp(`^${department.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      peopleFilter.$or = [{ fullName: rx }, { department: rx }, { courseOrDesignation: rx }];
    }

    const groupFilter = {
      university: req.universityId,
      visibility: 'public',
      isArchived: false,
    };
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      groupFilter.$or = [{ name: rx }, { description: rx }, { category: rx }];
    }

    const [trendingPosts, suggestedUsers, groups, departments] = await Promise.all([
      Post.find(postFilter)
        .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
        .sort({ likesCount: -1, commentsCount: -1, createdAt: -1 })
        .limit(18)
        .lean(),
      User.find(peopleFilter)
        .select('fullName avatarUrl role department courseOrDesignation bio followersCount adminVerified')
        .sort({ followersCount: -1, createdAt: -1 })
        .limit(12)
        .lean(),
      Group.find(groupFilter)
        .select('name slug description category membersCount coverUrl visibility')
        .sort({ membersCount: -1, createdAt: -1 })
        .limit(8)
        .lean(),
      User.distinct('department', { university: req.universityId, isVerified: true }),
    ]);

    const posts = await hydratePosts(trendingPosts, req.user._id);
    res.json({ posts, suggestedUsers, groups, departments });
  } catch (err) {
    next(err);
  }
});

router.post('/', (req, res, next) => {
  uploadMultiple('media', 4, 25 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const schema = z.object({
      content: z.string().trim().max(4000).optional().default(''),
      postType: z.enum(['post', 'announcement']).optional().default('post'),
      groupId: z.string().trim().optional().default(''),
      title: z.string().trim().max(180).optional().default(''),
      priority: z.enum(['normal', 'important', 'urgent']).optional().default('normal'),
      department: z.string().trim().max(120).optional().default('All Departments'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid post payload.' });
    }

    const { content, postType, groupId, title, priority, department } = parsed.data;
    const files = req.files || [];

    if (!content && files.length === 0) {
      return res.status(400).json({ error: 'Post content or media attachment is required.' });
    }

    if (postType === 'announcement') {
      if (!['teacher', 'admin'].includes(req.user.role) && !req.user.isUniversityAdmin) {
        return res.status(403).json({ error: 'Only teachers or university administrators can publish official announcements.' });
      }
      if (!title) {
        return res.status(400).json({ error: 'Announcement title is required.' });
      }
    }

    let targetGroup = null;
    if (groupId) {
      targetGroup = await Group.findOne({ _id: groupId, university: req.universityId, isArchived: false });
      if (!targetGroup) {
        return res.status(404).json({ error: 'Group not found.' });
      }
      const member = await GroupMember.findOne({
        group: targetGroup._id,
        user: req.user._id,
        status: 'active',
      });
      if (!member) {
        return res.status(403).json({ error: 'You must be an active member of this group to post.' });
      }
    }

    const media = [];
    for (const file of files) {
      const uploaded = await uploadBufferToCloudinary(file, {
        folder: `unify/${req.universityId}/posts`,
      });
      media.push(uploaded);
    }

    const post = await Post.create({
      author: req.user._id,
      university: req.universityId,
      group: targetGroup ? targetGroup._id : null,
      content,
      media,
      postType,
      announcementMeta:
        postType === 'announcement'
          ? { title, priority, department }
          : { title: '', priority: 'normal', department: 'All Departments' },
    });

    if (postType === 'announcement') {
      await Announcement.create({
        author: req.user._id,
        university: req.universityId,
        group: targetGroup ? targetGroup._id : null,
        title,
        content,
        priority,
        department,
        attachments: media,
        linkedPost: post._id,
      });

      if (!targetGroup) {
        await notifyUniversityMembers({
          universityId: req.universityId,
          actorId: req.user._id,
          department,
          type: 'announcement',
          title: `Official Announcement: ${title}`,
          body: content.slice(0, 140),
          link: '/',
          metadata: { postId: post._id, priority },
        });
      }
    }

    if (targetGroup) {
      const activeMembers = await GroupMember.find({
        group: targetGroup._id,
        status: 'active',
        user: { $ne: req.user._id },
      })
        .select('user')
        .lean();
      await Promise.all(
        activeMembers.map((m) =>
          createAndEmitNotification({
            recipientId: m.user,
            actorId: req.user._id,
            universityId: req.universityId,
            type: 'group_post',
            title: `${req.user.fullName} posted in ${targetGroup.name}`,
            body: (title || content).slice(0, 120),
            link: `/groups/${targetGroup._id}`,
            metadata: { groupId: targetGroup._id, postId: post._id },
          })
        )
      );
    }

    const hydrated = await Post.findById(post._id)
      .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
      .lean();
    const [result] = await hydratePosts([hydrated], req.user._id);
    res.status(201).json({ post: result });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false })
      .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
      .populate({
        path: 'sharedPost',
        populate: { path: 'author', select: 'fullName avatarUrl role department courseOrDesignation' },
      })
      .lean();
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    if (post.group) {
      const grp = await Group.findById(post.group).select('visibility').lean();
      if (grp?.visibility === 'private') {
        const mem = await GroupMember.findOne({ group: post.group, user: req.user._id, status: 'active' });
        if (!mem) return res.status(403).json({ error: 'Private group content.' });
      }
    }

    const [hydrated] = await hydratePosts([post], req.user._id);
    res.json({ post: hydrated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId });
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (String(post.author) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You can only delete your own posts.' });
    }
    post.isRemoved = true;
    await post.save();
    await Announcement.updateMany({ linkedPost: post._id }, { isActive: false });
    res.json({ message: 'Post deleted.' });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/like', async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const existing = await Like.findOne({ user: req.user._id, targetType: 'post', targetId: post._id });
    let isLiked;
    if (existing) {
      await existing.deleteOne();
      post.likesCount = Math.max(0, post.likesCount - 1);
      isLiked = false;
    } else {
      await Like.create({
        user: req.user._id,
        targetType: 'post',
        targetId: post._id,
        university: req.universityId,
      });
      post.likesCount += 1;
      isLiked = true;
      await createAndEmitNotification({
        recipientId: post.author,
        actorId: req.user._id,
        universityId: req.universityId,
        type: 'like',
        title: `${req.user.fullName} liked your post`,
        body: post.content?.slice(0, 100) || post.announcementMeta?.title || '',
        link: '/',
        metadata: { postId: post._id },
      });
    }
    await post.save();
    res.json({ isLiked, likesCount: post.likesCount });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/save', async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const already = post.savedBy.some((id) => String(id) === String(req.user._id));
    if (already) {
      post.savedBy = post.savedBy.filter((id) => String(id) !== String(req.user._id));
    } else {
      post.savedBy.push(req.user._id);
    }
    await post.save();
    res.json({ isSaved: !already });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/share', async (req, res, next) => {
  try {
    const original = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!original) return res.status(404).json({ error: 'Original post not found.' });
    const commentText = (req.body.content || '').toString().trim().slice(0, 1000);

    const shared = await Post.create({
      author: req.user._id,
      university: req.universityId,
      content: commentText,
      postType: 'shared',
      sharedPost: original.sharedPost || original._id,
    });

    original.sharesCount += 1;
    await original.save();

    const hydrated = await Post.findById(shared._id)
      .populate('author', 'fullName avatarUrl role isUniversityAdmin department courseOrDesignation adminVerified')
      .populate({
        path: 'sharedPost',
        populate: { path: 'author', select: 'fullName avatarUrl role department courseOrDesignation' },
      })
      .lean();
    const [result] = await hydratePosts([hydrated], req.user._id);
    res.status(201).json({ post: result, sharesCount: original.sharesCount });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/comments', async (req, res, next) => {
  try {
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const comments = await Comment.find({ post: post._id, university: req.universityId, isRemoved: false })
      .populate('author', 'fullName avatarUrl role department courseOrDesignation adminVerified')
      .sort({ createdAt: 1 })
      .limit(100)
      .lean();
    res.json({ comments });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/comments', async (req, res, next) => {
  try {
    const schema = z.object({
      content: z.string().trim().min(1).max(1500),
      parentComment: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Comment content is required (max 1500 chars).' });
    }
    const post = await Post.findOne({ _id: req.params.id, university: req.universityId, isRemoved: false });
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const comment = await Comment.create({
      post: post._id,
      author: req.user._id,
      university: req.universityId,
      content: parsed.data.content,
      parentComment: parsed.data.parentComment || null,
    });
    post.commentsCount += 1;
    await post.save();

    await createAndEmitNotification({
      recipientId: post.author,
      actorId: req.user._id,
      universityId: req.universityId,
      type: 'comment',
      title: `${req.user.fullName} commented on your post`,
      body: parsed.data.content.slice(0, 120),
      link: '/',
      metadata: { postId: post._id, commentId: comment._id },
    });

    const populated = await Comment.findById(comment._id)
      .populate('author', 'fullName avatarUrl role department courseOrDesignation adminVerified')
      .lean();
    res.status(201).json({ comment: populated, commentsCount: post.commentsCount });
  } catch (err) {
    next(err);
  }
});

router.delete('/:postId/comments/:commentId', async (req, res, next) => {
  try {
    const comment = await Comment.findOne({
      _id: req.params.commentId,
      post: req.params.postId,
      university: req.universityId,
    });
    if (!comment) return res.status(404).json({ error: 'Comment not found.' });
    const isAdmin = req.user.role === 'admin' || req.user.isUniversityAdmin;
    if (String(comment.author) !== String(req.user._id) && !isAdmin) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    comment.isRemoved = true;
    await comment.save();
    await Post.updateOne({ _id: req.params.postId, commentsCount: { $gt: 0 } }, { $inc: { commentsCount: -1 } });
    res.json({ message: 'Comment deleted.' });
  } catch (err) {
    next(err);
  }
});

export default router;
