import crypto from 'crypto';
import { env } from '../config/env.js';

export function fetchMetadataGuard(req, res, next) {
  res.setHeader('Vary', 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
  const site = req.get('Sec-Fetch-Site');
  const mode = req.get('Sec-Fetch-Mode');
  const dest = req.get('Sec-Fetch-Dest');

  if (!site) return next();
  if (['same-origin', 'same-site', 'none'].includes(site)) return next();

  if (
    site === 'cross-site' &&
    mode === 'navigate' &&
    req.method === 'GET' &&
    !['object', 'embed'].includes(dest)
  ) {
    return next();
  }

  // Allow API clients during local Vite dev proxy or explicit same-origin dev client
  if (env.nodeEnv !== 'production' && req.headers.origin === env.clientUrl) {
    return next();
  }

  return res.status(403).json({ error: 'Cross-site request blocked by Fetch Metadata policy' });
}

export function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
}

export function computeInlineScriptHash(htmlContent) {
  const hashes = [];
  const regex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(htmlContent)) !== null) {
    const body = match[1];
    if (body.trim().length > 0) {
      const digest = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
      hashes.push(`'sha256-${digest}'`);
    }
  }
  return hashes;
}
