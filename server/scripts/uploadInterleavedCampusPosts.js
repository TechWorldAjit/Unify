import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import mongoose from 'mongoose';
import { env, validateEnv } from '../config/env.js';
import { connectDB } from '../config/db.js';
import { Post, University, User } from '../models/index.js';

const ARTIFACT_DIR =
  '/Users/ajitmacbook/.gemini/antigravity/brain/e278bf5b-2d53-4cfd-bd78-5a3e11274071';

const INTERLEAVED_POSTS = [
  {
    fileName: 'indian_college_fest_dusk_1795704906712.jpg',
    authorEmail: 'ananya.k@srmist.edu.in',
    createdAt: '2026-11-26T13:48:00.000Z',
    content:
      'Evening cultural fest celebrations on campus with music, stage lights, and students gathering near the main plaza.',
  },
  {
    fileName: 'university_hackathon_expo_1795704911607.jpg',
    authorEmail: 'karthik.reddy@srmist.edu.in',
    createdAt: '2026-11-26T13:20:00.000Z',
    content:
      'Student teams presenting prototypes and software demos during the campus hackathon and project expo in the main atrium.',
  },
  {
    fileName: 'students_studying_1795698061909.jpg',
    authorEmail: 'rohan.verma@srmist.edu.in',
    createdAt: '2026-11-26T12:40:00.000Z',
    content:
      'Collaborative exam preparation and reference review session with classmates in the central library reading hall.',
  },
  {
    fileName: 'indian_cs_students_capstone_lab_1795704915725.jpg',
    authorEmail: 'aarav.sharma@srmist.edu.in',
    createdAt: '2026-11-26T12:10:00.000Z',
    content:
      'Mapping out backend architecture and testing API modules together for our final semester capstone project in the lab.',
  },
  {
    fileName: 'campus_students_golden_hour_1795704918835.jpg',
    authorEmail: 'vikram.joshi@srmist.edu.in',
    createdAt: '2026-11-26T11:30:00.000Z',
    content:
      'Catching up on campus steps after afternoon lectures as the sun sets across the academic block.',
  },
  {
    fileName: 'coding_project_1795698068500.jpg',
    authorEmail: 'priya.nair@srmist.edu.in',
    createdAt: '2026-11-26T10:25:00.000Z',
    content:
      'Late afternoon sprint refining UI wireframes, feature checklists, and responsive layouts ahead of tomorrow’s project review.',
  },
  {
    fileName: 'cafeteria_coffee_1795698064915.jpg',
    authorEmail: 'sneha.patel@srmist.edu.in',
    createdAt: '2026-11-26T09:10:00.000Z',
    content:
      'Quick coffee and snacks break with project notebooks at the campus cafeteria between classes.',
  },
  {
    fileName: 'graduation_memories_v2_1795698088813.jpg',
    authorEmail: 'karthik.reddy@srmist.edu.in',
    createdAt: '2026-11-26T07:50:00.000Z',
    content:
      'Memorable afternoon on the main campus lawn with friends celebrating semester milestones and club achievements.',
  },
];

async function main() {
  validateEnv();

  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    throw new Error('Cloudinary environment variables are required.');
  }

  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });

  await connectDB();

  const university = await University.findOne({
    slug: 'srm-institute-of-science-and-technology',
  });
  if (!university) {
    throw new Error('Demo university srm-institute-of-science-and-technology not found.');
  }

  const emails = [...new Set(INTERLEAVED_POSTS.map((p) => p.authorEmail))];
  const users = await User.find({
    university: university._id,
    email: { $in: emails },
  });
  const userByEmail = new Map(users.map((u) => [u.email, u]));

  for (const email of emails) {
    if (!userByEmail.has(email)) {
      throw new Error(`Demo user not found: ${email}`);
    }
  }

  const results = [];

  for (const item of INTERLEAVED_POSTS) {
    const existing = await Post.findOne({
      university: university._id,
      'media.originalName': item.fileName,
      isRemoved: false,
    });

    if (existing) {
      results.push({
        status: 'skipped_existing',
        fileName: item.fileName,
        postId: String(existing._id),
        url: existing.media?.[0]?.url,
        createdAt: existing.createdAt?.toISOString(),
      });
      continue;
    }

    const filePath = path.join(ARTIFACT_DIR, item.fileName);
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      throw new Error(`Image file not found: ${filePath}`);
    }

    const uploaded = await cloudinary.uploader.upload(filePath, {
      folder: 'unify/university-posts',
      resource_type: 'image',
      use_filename: true,
      unique_filename: true,
    });

    const author = userByEmail.get(item.authorEmail);
    const timestamp = new Date(item.createdAt);

    const post = new Post({
      author: author._id,
      university: university._id,
      group: null,
      content: item.content,
      postType: 'post',
      media: [
        {
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          resourceType: uploaded.resource_type || 'image',
          format: uploaded.format || 'jpg',
          mimeType: 'image/jpeg',
          originalName: item.fileName,
          bytes: uploaded.bytes || stat.size,
        },
      ],
      createdAt: timestamp,
      updatedAt: timestamp,
    });

    await post.save({ timestamps: false });

    results.push({
      status: 'created',
      fileName: item.fileName,
      author: author.email,
      postId: String(post._id),
      publicId: uploaded.public_id,
      url: uploaded.secure_url,
      createdAt: post.createdAt.toISOString(),
    });
  }

  console.log(JSON.stringify({ count: results.length, results }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
