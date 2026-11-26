import express from 'express';
import { Notification } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth());

router.get('/', async (req, res, next) => {
  try {
    const filter = { recipient: req.user._id, university: req.universityId };
    if (req.query.unreadOnly === 'true') filter.isRead = false;
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter)
        .populate('actor', 'fullName avatarUrl role department')
        .sort({ createdAt: -1 })
        .limit(60)
        .lean(),
      Notification.countDocuments({ recipient: req.user._id, university: req.universityId, isRead: false }),
    ]);
    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', async (req, res, next) => {
  try {
    await Notification.updateOne(
      { _id: req.params.id, recipient: req.user._id },
      { isRead: true }
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', async (req, res, next) => {
  try {
    await Notification.updateMany({ recipient: req.user._id, isRead: false }, { isRead: true });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await Notification.deleteOne({ _id: req.params.id, recipient: req.user._id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
