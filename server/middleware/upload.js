import multer from 'multer';

const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const ALLOWED_EXACT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
]);

const BLOCKED_MIMES = new Set([
  'image/svg+xml',
  'text/html',
  'application/javascript',
  'text/javascript',
  'application/x-msdownload',
  'application/x-sh',
]);

function fileFilter(req, file, cb) {
  const mime = (file.mimetype || '').toLowerCase();
  if (BLOCKED_MIMES.has(mime)) {
    const err = new Error(`File type ${mime} is not allowed for security reasons.`);
    err.statusCode = 400;
    return cb(err, false);
  }
  const ok =
    ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
    ALLOWED_EXACT_MIMES.has(mime) ||
    mime === 'application/octet-stream';
  if (!ok) {
    const err = new Error(`Unsupported file type: ${mime}`);
    err.statusCode = 400;
    return cb(err, false);
  }
  cb(null, true);
}

export const uploadSingle = (fieldName = 'file', maxBytes = 25 * 1024 * 1024) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
    fileFilter,
  }).single(fieldName);

export const uploadMultiple = (fieldName = 'files', maxCount = 5, maxBytes = 25 * 1024 * 1024) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxCount },
    fileFilter,
  }).array(fieldName, maxCount);
