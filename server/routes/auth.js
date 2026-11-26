import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { University, User } from '../models/index.js';
import { requireAuth, setAuthCookie, clearAuthCookie, signToken } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { uploadBufferToCloudinary } from '../services/cloudinary.js';
import { generateNumericCode, sanitizeUser, sha256, slugify } from '../utils/helpers.js';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  role: z.enum(['student', 'teacher']),
  universityName: z.string().trim().min(2).max(140),
  department: z.string().trim().min(2).max(120),
  courseOrDesignation: z.string().trim().min(2).max(120),
  inviteCode: z.string().trim().max(30).optional().default(''),
});

router.get('/universities', async (req, res, next) => {
  try {
    const q = (req.query.q || '').toString().trim();
    const filter = q ? { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } } : {};
    const universities = await University.find(filter)
      .select('name slug city country domain')
      .sort({ name: 1 })
      .limit(40)
      .lean();
    res.json({ universities });
  } catch (err) {
    next(err);
  }
});

router.post('/register', authLimiter, (req, res, next) => {
  uploadSingle('avatar', 8 * 1024 * 1024)(req, res, (err) => {
    if (err) return res.status(err.statusCode || 400).json({ error: err.message });
    next();
  });
}, async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return res.status(400).json({ error: `${issue.path.join('.') || 'field'}: ${issue.message}` });
    }
    const { fullName, email, password, role, universityName, department, courseOrDesignation, inviteCode } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const uniSlug = slugify(universityName);
    if (!uniSlug) {
      return res.status(400).json({ error: 'Please enter a valid university name.' });
    }

    let university = await University.findOne({ slug: uniSlug });
    let isFounder = false;
    if (!university) {
      isFounder = true;
      const generatedInvite = `UNI-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const emailDomain = normalizedEmail.split('@')[1] || '';
      university = await University.create({
        name: universityName,
        slug: uniSlug,
        domain: emailDomain,
        inviteCode: generatedInvite,
        isVerified: true,
      });
    }

    let avatarUrl = '';
    let avatarPublicId = '';
    let uploadWarning = '';
    if (req.file) {
      try {
        const uploaded = await uploadBufferToCloudinary(req.file, { folder: `unify/${university._id}/avatars` });
        avatarUrl = uploaded.url;
        avatarPublicId = uploaded.publicId;
      } catch (uploadErr) {
        // Profile picture is optional; allow registration to succeed if Cloudinary credentials need updating
        uploadWarning = uploadErr.message;
      }
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      fullName,
      email: normalizedEmail,
      passwordHash,
      role,
      isUniversityAdmin: isFounder,
      university: university._id,
      department,
      courseOrDesignation,
      avatarUrl,
      avatarPublicId,
      isVerified: true,
      adminVerified: isFounder,
    });

    if (isFounder && !university.createdBy) {
      university.createdBy = user._id;
      await university.save();
    }

    const hydrated = await User.findById(user._id).populate('university', 'name slug domain city country inviteCode');
    const token = signToken(hydrated);
    setAuthCookie(res, token);

    res.status(201).json({
      user: sanitizeUser(hydrated),
      requiresVerification: false,
      uploadWarning: uploadWarning || undefined,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }
    const { email, password } = parsed.data;
    const user = await User.findOne({ email: email.toLowerCase() })
      .select('+passwordHash')
      .populate('university', 'name slug domain city country inviteCode');

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.isSuspended) {
      return res.status(403).json({
        error: 'This account has been suspended by university administration.',
        code: 'ACCOUNT_SUSPENDED',
        reason: user.suspensionReason || '',
      });
    }

    if (!user.isVerified) {
      user.isVerified = true;
      await user.save();
    }

    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({
      user: sanitizeUser(user),
      requiresVerification: false,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/verify', requireAuth({ allowUnverified: true }), async (req, res, next) => {
  try {
    const code = (req.body.code || '').toString().trim();
    if (!code) {
      return res.status(400).json({ error: 'Verification code or university invite code is required.' });
    }

    const user = await User.findById(req.user._id)
      .select('+verificationCodeHash +verificationExpires')
      .populate('university', 'name slug domain city country inviteCode');

    if (user.isVerified) {
      return res.json({ user: sanitizeUser(user), message: 'Account is already verified.' });
    }

    const matchesInvite =
      user.university?.inviteCode && code.toUpperCase() === user.university.inviteCode.toUpperCase();
    const matchesOtp =
      user.verificationCodeHash &&
      user.verificationExpires &&
      user.verificationExpires > new Date() &&
      sha256(code) === user.verificationCodeHash;

    if (!matchesInvite && !matchesOtp) {
      return res.status(400).json({ error: 'Invalid or expired verification code.' });
    }

    user.isVerified = true;
    user.verificationCodeHash = null;
    user.verificationExpires = null;
    await user.save();

    res.json({ user: sanitizeUser(user), message: 'University membership verified!' });
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', requireAuth({ allowUnverified: true }), async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (user.isVerified) {
      return res.json({ message: 'Account is already verified.' });
    }
    const rawCode = generateNumericCode(6);
    user.verificationCodeHash = sha256(rawCode);
    user.verificationExpires = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();
    res.json({
      message: 'New verification code generated.',
      verificationChallenge: { expiresInMinutes: 30, demoCode: rawCode },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Signed out successfully.' });
});

router.get('/me', requireAuth({ allowUnverified: true }), async (req, res) => {
  res.json({
    user: sanitizeUser(req.user),
    requiresVerification: false,
  });
});

router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const email = (req.body.email || '').toString().trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: 'Email address is required.' });
    }
    const user = await User.findOne({ email });
    if (!user) {
      return res.json({
        message: 'If an account exists for that email, a password reset token has been generated.',
      });
    }
    const rawToken = crypto.randomBytes(20).toString('hex');
    user.resetTokenHash = sha256(rawToken);
    user.resetTokenExpires = new Date(Date.now() + 20 * 60 * 1000);
    await user.save();

    res.json({
      message: 'Password reset token generated (valid for 20 minutes).',
      resetChallenge: {
        expiresInMinutes: 20,
        demoToken: rawToken,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      token: z.string().trim().min(6),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email, reset token, and new password (8+ chars) are required.' });
    }
    const { email, token, newPassword } = parsed.data;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+resetTokenHash +resetTokenExpires');
    if (
      !user ||
      !user.resetTokenHash ||
      !user.resetTokenExpires ||
      user.resetTokenExpires < new Date() ||
      sha256(token) !== user.resetTokenHash
    ) {
      return res.status(400).json({ error: 'Invalid or expired reset token.' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.resetTokenHash = null;
    user.resetTokenExpires = null;
    await user.save();

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', requireAuth(), async (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Current password and new password (8+ chars) are required.' });
    }
    const user = await User.findById(req.user._id).select('+passwordHash');
    const ok = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!ok) {
      return res.status(400).json({ error: 'Current password is incorrect.' });
    }
    user.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await user.save();
    res.json({ message: 'Password updated.' });
  } catch (err) {
    next(err);
  }
});

export default router;
