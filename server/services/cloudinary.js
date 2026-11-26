import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_UPLOADS_DIR = path.resolve(__dirname, '../uploads');

let configured = false;

function hasCredentials() {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return Boolean(cloudName && apiKey && apiSecret);
}

function ensureConfigured() {
  if (!hasCredentials()) {
    const err = new Error('Cloudinary credentials missing.');
    err.statusCode = 503;
    throw err;
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.cloudinary.cloudName,
      api_key: env.cloudinary.apiKey,
      api_secret: env.cloudinary.apiSecret,
      secure: true,
    });
    configured = true;
  }
}

export function detectResourceType(mimeType = '') {
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/') || mimeType.startsWith('audio/')) return 'video';
  return 'raw';
}

async function savePersistentLocalUpload(file, resourceType) {
  await fs.mkdir(LOCAL_UPLOADS_DIR, { recursive: true });
  const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12) || '.bin';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(LOCAL_UPLOADS_DIR, filename);
  await fs.writeFile(fullPath, file.buffer);
  return {
    url: `/uploads/${filename}`,
    publicId: `local:${filename}`,
    resourceType,
    format: ext.replace('.', ''),
    mimeType: file.mimetype,
    originalName: file.originalname,
    bytes: file.size ?? file.buffer.length,
  };
}

export async function uploadBufferToCloudinary(file, { folder = 'unify/uploads' } = {}) {
  if (!file || !file.buffer) {
    const err = new Error('No file provided for upload.');
    err.statusCode = 400;
    throw err;
  }

  const resourceType = detectResourceType(file.mimetype);

  if (!hasCredentials()) {
    return savePersistentLocalUpload(file, resourceType);
  }

  ensureConfigured();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType,
        use_filename: true,
        unique_filename: true,
        filename_override: file.originalname,
      },
      async (error, result) => {
        if (error) {
          const message = error.message || '';
          const isCredentialMismatch =
            error.http_code === 401 ||
            message.includes('cloud_name') ||
            message.includes('Invalid');
          if (isCredentialMismatch) {
            try {
              const fallback = await savePersistentLocalUpload(file, resourceType);
              return resolve(fallback);
            } catch (fsErr) {
              return reject(fsErr);
            }
          }
          const wrapped = new Error(`Cloudinary upload failed: ${message || 'Unknown error'}`);
          wrapped.statusCode = error.http_code || 502;
          return reject(wrapped);
        }
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type,
          format: result.format || '',
          mimeType: file.mimetype,
          originalName: file.originalname,
          bytes: result.bytes ?? file.size,
        });
      }
    );
    stream.end(file.buffer);
  });
}

export async function deleteFromCloudinary(publicId, resourceType = 'image') {
  if (!publicId) return;
  if (publicId.startsWith('local:')) {
    const filename = publicId.slice(6);
    try {
      await fs.unlink(path.join(LOCAL_UPLOADS_DIR, path.basename(filename)));
    } catch {
      // Ignore missing local file
    }
    return;
  }
  try {
    ensureConfigured();
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  } catch {
    // Non-fatal cleanup error
  }
}
