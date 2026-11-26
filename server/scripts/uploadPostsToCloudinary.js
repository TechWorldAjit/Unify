import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { v2 as cloudinary } from 'cloudinary';
import { env, validateEnv } from '../config/env.js';
import { connectDB } from '../config/db.js';
import { Post, University, User } from '../models/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const POST_DIR = path.resolve(__dirname, '../../Post');

const POST_ENTRIES = [
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.36.09',
    authorEmail: 'rajeshwari.iyer@srmist.edu.in',
    caption:
      'KTR Campus holiday notice for Vinayakar Chathurthi from 12 to 14 September. Regular classes will resume on Tuesday, 15 September 2026, following Day Order 2.',
    minutesAgo: 35,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.36.29',
    authorEmail: 'arvind.s@srmist.edu.in',
    caption:
      'Warm 88th birthday wishes to Founder Chancellor Dr. T. R. Paarivendhar, honoring his journey from a dedicated teacher in 1968 to building the SRM educational legacy.',
    minutesAgo: 90,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.36.40',
    authorEmail: 'aarav.sharma@srmist.edu.in',
    caption:
      'Evening view of the illuminated SRM University main entrance gate as students wrap up the day on campus.',
    minutesAgo: 150,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.37.01',
    authorEmail: 'meenakshi.s@srmist.edu.in',
    caption:
      'SRM Institute of Science and Technology extends warm 88th birthday wishes to our Founder Chancellor, Dr. T. R. Paarivendhar.',
    minutesAgo: 210,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.37.20',
    authorEmail: 'rohan.verma@srmist.edu.in',
    caption:
      'Invitation to the 22nd Convocation of SRMIST on 16 August 2026 at Dr. T. P. Ganesan Auditorium, Kattankulathur Campus.',
    minutesAgo: 280,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.40.56',
    authorEmail: 'priya.nair@srmist.edu.in',
    caption:
      'Admissions are open for 2026 in the Department of Economics at SRMIST Kattankulathur, offering B.Sc. Economics, M.S. Fintech, and Ph.D. programs.',
    minutesAgo: 360,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.41.33',
    authorEmail: 'sneha.patel@srmist.edu.in',
    caption:
      'Congratulations to Saman Rahman from the MCA 2024–2026 batch on securing a placement with Adobe.',
    minutesAgo: 440,
  },
  {
    matchPrefix: 'Screenshot 2026-11-26 at 7.42.08',
    authorEmail: 'ananya.k@srmist.edu.in',
    caption:
      'The Amartya Club, Department of Economics, is hosting an Academic-Industry Connect session with guest speaker Mr. Alfred Anand M on 31 July 2025 at Seminar Hall II, School of Law.',
    minutesAgo: 520,
  },
];

async function run() {
  validateEnv();
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Missing Cloudinary credentials in .env');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  await connectDB();

  const university = await University.findOne({ slug: 'srm-institute-of-science-and-technology' });
  if (!university) {
    throw new Error('SRM University record not found. Run npm run seed first.');
  }

  // Remove any leftover AI-generated /demo-feed/ posts
  await Post.deleteMany({ university: university._id, 'media.url': { $regex: '^/demo-feed/' } });

  const files = fs.readdirSync(POST_DIR).filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f)).sort();
  if (files.length === 0) {
    throw new Error(`No image files found in ${POST_DIR}`);
  }

  for (const fileName of files) {
    const entry = POST_ENTRIES.find((e) => fileName.startsWith(e.matchPrefix));
    if (!entry) {
      throw new Error(`No caption mapping found for ${fileName}`);
    }

    const existing = await Post.findOne({
      university: university._id,
      'media.originalName': fileName,
      isRemoved: false,
    }).lean();
    if (existing) {
      console.log(`[SKIP] Already uploaded: ${fileName}`);
      continue;
    }

    const author =
      (await User.findOne({ email: entry.authorEmail, university: university._id })) ||
      (await User.findOne({ university: university._id }));

    const filePath = path.join(POST_DIR, fileName);
    const uploaded = await cloudinary.uploader.upload(filePath, {
      folder: 'unify/university-posts',
      resource_type: 'image',
      use_filename: true,
      unique_filename: true,
    });

    const createdAt = new Date(Date.now() - entry.minutesAgo * 60 * 1000);
    await Post.create({
      author: author._id,
      university: university._id,
      postType: 'post',
      content: entry.caption,
      media: [
        {
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          resourceType: 'image',
          format: uploaded.format || 'png',
          mimeType: `image/${uploaded.format || 'png'}`,
          originalName: fileName,
          bytes: uploaded.bytes || 0,
        },
      ],
      createdAt,
      updatedAt: createdAt,
    });

    console.log(`[OK] Uploaded to Cloudinary & created post: ${fileName} -> ${uploaded.secure_url}`);
  }

  console.log('[DONE] All Post/ images uploaded to Cloudinary and added to feed.');
  process.exit(0);
}

run().catch((err) => {
  console.error('[ERROR]', err.message || err);
  process.exit(1);
});
