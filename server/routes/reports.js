import express from 'express';
import { z } from 'zod';
import { Report } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();
router.use(requireAuth());

router.post('/', async (req, res, next) => {
  try {
    const schema = z.object({
      targetType: z.enum(['post', 'comment', 'resource', 'user', 'group']),
      targetId: z.string().trim().min(10),
      reason: z.string().trim().min(3).max(200),
      details: z.string().trim().max(1000).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report payload.' });
    }

    const report = await Report.create({
      reporter: req.user._id,
      university: req.universityId,
      ...parsed.data,
    });
    res.status(201).json({ report, message: 'Report submitted to university moderators.' });
  } catch (err) {
    next(err);
  }
});

export default router;
