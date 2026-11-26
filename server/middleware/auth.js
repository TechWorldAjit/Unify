import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';

export const COOKIE_NAME = 'unify_token';

export function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      university: String(user.university?._id || user.university),
    },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  const isProd = env.nodeEnv === 'production';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    path: '/',
  });
  res.setHeader('Clear-Site-Data', '"cookies", "storage", "cache"');
}

export function extractToken(req) {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

export function requireAuth({ allowUnverified = false } = {}) {
  return async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const payload = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(payload.sub).populate('university', 'name slug domain city country inviteCode');
      if (!user) {
        return res.status(401).json({ error: 'Account not found' });
      }
      if (user.isSuspended) {
        return res.status(403).json({
          error: 'Your account has been suspended by university administration.',
          code: 'ACCOUNT_SUSPENDED',
          reason: user.suspensionReason || '',
        });
      }
      req.user = user;
      req.universityId = user.university._id;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
  };
}

export function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (roles.includes(req.user.role) || req.user.isUniversityAdmin) {
      return next();
    }
    return res.status(403).json({ error: 'Insufficient permissions for this action' });
  };
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role === 'admin' || req.user.isUniversityAdmin) {
    return next();
  }
  return res.status(403).json({ error: 'University administrator privileges required' });
}
