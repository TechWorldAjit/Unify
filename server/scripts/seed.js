import bcrypt from 'bcryptjs';
import { validateEnv } from '../config/env.js';
import { connectDB } from '../config/db.js';
import {
  Announcement,
  Conversation,
  Follow,
  Group,
  GroupMember,
  Message,
  Notification,
  Post,
  Resource,
  University,
  User,
} from '../models/index.js';

async function seed() {
  validateEnv();
  await connectDB();
  console.log('[SEED] Connected to MongoDB');

  const uniSlug = 'srm-institute-of-science-and-technology';
  let university = await University.findOne({ slug: uniSlug });
  if (!university) {
    university = await University.create({
      name: 'SRM Institute of Science and Technology',
      slug: uniSlug,
      domain: 'srmist.edu.in',
      description: 'Private university community for SRMIST students, MCA scholars, and faculty.',
      city: 'Chennai',
      country: 'India',
      inviteCode: 'SRM-MCA26',
      isVerified: true,
    });
  }

  const passwordHash = await bcrypt.hash('Unify@1234', 12);

  const demoProfiles = [
    {
      fullName: 'Dr. Rajeshwari Iyer',
      email: 'rajeshwari.iyer@srmist.edu.in',
      role: 'teacher',
      isUniversityAdmin: true,
      department: 'MCA',
      courseOrDesignation: 'Professor & HOD, MCA',
      bio: 'Head of Department (MCA) at SRMIST. Researching Distributed Systems, Cloud Computing, and AI in Education.',
    },
    {
      fullName: 'Prof. Arvind Subramanian',
      email: 'arvind.s@srmist.edu.in',
      role: 'teacher',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'Associate Professor, MCA',
      bio: 'Teaching Advanced Java, DBMS, and Full-Stack Web Engineering for MCA Semester 2 & 3.',
    },
    {
      fullName: 'Prof. Meenakshi Sundaram',
      email: 'meenakshi.s@srmist.edu.in',
      role: 'teacher',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'Assistant Professor, MCA',
      bio: 'Machine Learning, Python Data Science, and Placement Technical Mentor for MCA students.',
    },
    {
      fullName: 'Aarav Sharma',
      email: 'aarav.sharma@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 2nd Year',
      bio: 'Full-stack MERN developer & placement coordinator for SRM MCA 2026 batch.',
    },
    {
      fullName: 'Priya Nair',
      email: 'priya.nair@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 2nd Year',
      bio: 'Interested in Cloud Architecture, Kubernetes, and backend engineering.',
    },
    {
      fullName: 'Rohan Verma',
      email: 'rohan.verma@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 1st Year',
      bio: 'Learning Data Structures, DBMS, and React. Looking for hackathon teammates!',
    },
    {
      fullName: 'Ananya Krishnan',
      email: 'ananya.k@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 2nd Year',
      bio: 'UI/UX enthusiast and AI/ML project lead at SRM Tech Club.',
    },
    {
      fullName: 'Karthik Reddy',
      email: 'karthik.reddy@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 1st Year',
      bio: 'Competitive programmer & Java developer. Always happy to share class notes.',
    },
    {
      fullName: 'Sneha Patel',
      email: 'sneha.patel@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 2nd Year',
      bio: 'Preparing for campus placements & building a capstone project in NLP.',
    },
    {
      fullName: 'Vikram Joshi',
      email: 'vikram.joshi@srmist.edu.in',
      role: 'student',
      isUniversityAdmin: false,
      department: 'MCA',
      courseOrDesignation: 'MCA 1st Year',
      bio: 'Cybersecurity & Computer Networks learner at SRMIST Kattankulathur.',
    },
  ];

  const users = [];
  const usersMap = new Map();
  for (const p of demoProfiles) {
    let u = await User.findOne({ email: p.email });
    if (!u) {
      u = await User.create({
        ...p,
        passwordHash,
        university: university._id,
        isVerified: true,
        adminVerified: true,
      });
    }
    users.push(u);
    usersMap.set(u.email, u);
  }

  const existingPosts = await Post.countDocuments({ university: university._id });
  if (existingPosts > 0) {
    console.log('[SEED] Existing SRM data preserved.');
    process.exit(0);
  }

  university.createdBy = users[0]._id;
  await university.save();

  const [hod, profArvind, profMeenakshi, aarav, priya, rohan, ananya, karthik, sneha, vikram] = users;

  // Create social connections
  const followPairs = [
    [aarav, priya], [aarav, rohan], [aarav, hod], [priya, ananya],
    [rohan, karthik], [sneha, aarav], [vikram, rohan], [ananya, profMeenakshi],
  ];
  for (const [f1, f2] of followPairs) {
    await Follow.updateOne(
      { follower: f1._id, following: f2._id },
      { $setOnInsert: { follower: f1._id, following: f2._id, university: university._id } },
      { upsert: true }
    );
  }

  // Official Teacher Announcements
  const ann1Post = await Post.create({
    author: hod._id,
    university: university._id,
    postType: 'announcement',
    content: 'All MCA 1st and 2nd year students are requested to submit their Mini Project abstracts by Friday 5:00 PM in the MCA Department portal.',
    announcementMeta: {
      title: 'MCA Mini Project Abstract Submission Deadline',
      priority: 'important',
      department: 'MCA',
    },
    isPinned: true,
    likesCount: 14,
  });

  await Announcement.create({
    author: hod._id,
    university: university._id,
    title: 'MCA Mini Project Abstract Submission Deadline',
    content: ann1Post.content,
    priority: 'important',
    department: 'MCA',
    linkedPost: ann1Post._id,
    isPinned: true,
  });

  const ann2Post = await Post.create({
    author: profArvind._id,
    university: university._id,
    postType: 'announcement',
    content: 'Tomorrow’s DBMS & Indexing lab session for MCA Batch A & B is shifted to Tech Park Lab 402 at 10:30 AM. Please bring your ER schema diagrams.',
    announcementMeta: {
      title: 'DBMS Lab Venue Update — Tech Park 402',
      priority: 'urgent',
      department: 'MCA',
    },
    likesCount: 9,
  });

  await Announcement.create({
    author: profArvind._id,
    university: university._id,
    title: 'DBMS Lab Venue Update — Tech Park 402',
    content: ann2Post.content,
    priority: 'urgent',
    department: 'MCA',
    linkedPost: ann2Post._id,
  });

  await Post.insertMany([
    {
      author: profMeenakshi._id,
      university: university._id,
      postType: 'post',
      content: 'Great enthusiasm in today’s Python Data Science workshop! Remember to try the UNIFY AI Quiz Generator on your lecture notes for quick self-assessment.',
      likesCount: 17,
    },
    {
      author: vikram._id,
      university: university._id,
      postType: 'post',
      content: 'Looking for 2 MCA teammates for Smart India Hackathon prep — ideally someone strong in Python/ML and UI design. Ping me on Messages!',
      likesCount: 11,
    },
  ]);

  // University Groups
  const groupDefs = [
    { name: 'MCA Students — SRMIST', slug: 'mca-students-srmist', category: 'Department', description: 'Official hub for all MCA 1st and 2nd year students at SRM University.', creator: hod, members: users },
    { name: 'Placement Preparation MCA 2026', slug: 'placement-prep-mca-2026', category: 'Placements', description: 'DSA practice, mock interviews, resume reviews, and company drive updates.', creator: aarav, members: [aarav, priya, sneha, ananya, profMeenakshi] },
    { name: 'MCA Project Collaboration', slug: 'mca-project-collaboration', category: 'Projects', description: 'Find teammates for mini projects, capstones, and hackathons.', creator: rohan, members: [rohan, karthik, vikram, aarav, ananya] },
    { name: 'SRM Tech & AI Club', slug: 'srm-tech-ai-club', category: 'Club', description: 'Workshops, coding challenges, and AI research discussions.', creator: ananya, members: [ananya, priya, vikram, profMeenakshi] },
  ];

  for (const gd of groupDefs) {
    const group = await Group.create({
      name: gd.name,
      slug: gd.slug,
      description: gd.description,
      category: gd.category,
      university: university._id,
      visibility: 'public',
      createdBy: gd.creator._id,
      membersCount: gd.members.length,
    });

    const conv = await Conversation.create({
      type: 'group',
      university: university._id,
      participants: gd.members.map((m) => m._id),
      group: group._id,
      title: gd.name,
    });
    group.conversation = conv._id;
    await group.save();

    await GroupMember.insertMany(
      gd.members.map((m) => ({
        group: group._id,
        user: m._id,
        university: university._id,
        role: String(m._id) === String(gd.creator._id) ? 'admin' : 'member',
        status: 'active',
      }))
    );

    const welcomeMsg = await Message.create({
      conversation: conv._id,
      sender: gd.creator._id,
      university: university._id,
      type: 'text',
      content: `Welcome to ${gd.name}! Share updates, notes, and collaborate here.`,
      readBy: [{ user: gd.creator._id, readAt: new Date() }],
    });
    conv.lastMessage = welcomeMsg._id;
    conv.lastMessageAt = welcomeMsg.createdAt;
    await conv.save();
  }

  // Academic Resources
  await Resource.insertMany([
    {
      uploader: profArvind._id,
      university: university._id,
      title: 'DBMS Normalization & Indexing Complete Notes',
      description: 'Covers 1NF to BCNF, B+ Trees, and query optimization for MCA Semester 2.',
      category: 'notes',
      department: 'MCA',
      course: 'MCA',
      subject: 'Database Management Systems',
      semester: 'Semester 2',
      file: {
        url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        resourceType: 'raw',
        mimeType: 'application/pdf',
        originalName: 'DBMS-Normalization-Notes.pdf',
        bytes: 13264,
      },
      likesCount: 8,
      downloadsCount: 19,
    },
    {
      uploader: priya._id,
      university: university._id,
      title: 'Operating Systems Process Scheduling & Deadlocks',
      description: 'Handwritten + typed revision sheet for internal exams.',
      category: 'study_material',
      department: 'MCA',
      course: 'MCA',
      subject: 'Operating Systems',
      semester: 'Semester 1',
      file: {
        url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        resourceType: 'raw',
        mimeType: 'application/pdf',
        originalName: 'OS-Scheduling-Revision.pdf',
        bytes: 13264,
      },
      likesCount: 6,
      downloadsCount: 14,
    },
    {
      uploader: profMeenakshi._id,
      university: university._id,
      title: 'Machine Learning Supervised Models Slides',
      description: 'Linear regression, logistic regression, SVM, and evaluation metrics.',
      category: 'presentation',
      department: 'MCA',
      course: 'MCA',
      subject: 'Machine Learning',
      semester: 'Semester 3',
      file: {
        url: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf',
        resourceType: 'raw',
        mimeType: 'application/pdf',
        originalName: 'ML-Supervised-Slides.pdf',
        bytes: 13264,
      },
      likesCount: 9,
      downloadsCount: 22,
    },
  ]);

  // Direct conversation
  const dm = await Conversation.create({
    type: 'direct',
    university: university._id,
    participants: [aarav._id, priya._id],
  });
  const m1 = await Message.create({
    conversation: dm._id,
    sender: priya._id,
    university: university._id,
    type: 'text',
    content: 'Hey Aarav, did you check Dr. Rajeshwari’s announcement about the MCA mini project abstract?',
    readBy: [{ user: priya._id, readAt: new Date() }],
  });
  const m2 = await Message.create({
    conversation: dm._id,
    sender: aarav._id,
    university: university._id,
    type: 'text',
    content: 'Yes! I am finalizing our architecture diagram tonight and will upload it before 5 PM.',
    readBy: [{ user: aarav._id, readAt: new Date() }, { user: priya._id, readAt: new Date() }],
  });
  dm.lastMessage = m2._id;
  dm.lastMessageAt = m2.createdAt;
  await dm.save();

  await Notification.create({
    recipient: aarav._id,
    actor: hod._id,
    university: university._id,
    type: 'announcement',
    title: 'Official Announcement: MCA Mini Project Abstract Submission Deadline',
    body: 'All MCA 1st and 2nd year students are requested to submit their Mini Project abstracts by Friday 5:00 PM.',
    link: '/',
  });

  console.log('[SEED] Successfully seeded SRM Institute of Science and Technology (10 MCA users, 6 realistic image posts, announcements, groups, resources, messages).');
  process.exit(0);
}

seed().catch((err) => {
  console.error('[SEED] Failed:', err);
  process.exit(1);
});
