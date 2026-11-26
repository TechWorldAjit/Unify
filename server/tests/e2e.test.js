import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:5001';

async function req(path, { method = 'GET', body, cookie, isFormData = false } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  let payload = body;
  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const setCookie = res.headers.get('set-cookie');
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, setCookie };
}

test('UNIFY E2E API verification on SRM University seed data', async (t) => {
  let health;
  for (let i = 0; i < 10; i++) {
    try {
      health = await req('/api/health');
      if (health.status === 200) break;
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  let studentCookie = '';
  let teacherCookie = '';
  let createdPostId = '';
  let imagePostId = '';

  await t.test('Student login works immediately without email verification gate', async () => {
    const res = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'aarav.sharma@srmist.edu.in', password: 'Unify@1234' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.user.role, 'student');
    assert.equal(res.data.requiresVerification, false);
    assert.ok(res.setCookie);
    studentCookie = res.setCookie.split(';')[0];
  });

  await t.test('Teacher/Admin login (Dr. Rajeshwari Iyer, SRM MCA)', async () => {
    const res = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'rajeshwari.iyer@srmist.edu.in', password: 'Unify@1234' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.user.role, 'teacher');
    assert.equal(res.data.user.isUniversityAdmin, true);
    teacherCookie = res.setCookie.split(';')[0];
  });

  await t.test('Demo feed includes realistic image-based posts and official announcements', async () => {
    const feed = await req('/api/posts/feed', { cookie: studentCookie });
    assert.equal(feed.status, 200);
    assert.ok(feed.data.posts.length >= 6);
    const imagePosts = feed.data.posts.filter((p) => p.media && p.media.some((m) => m.resourceType === 'image'));
    assert.ok(imagePosts.length >= 4, 'Expected seeded image posts in feed');

    const anns = await req('/api/announcements', { cookie: studentCookie });
    assert.equal(anns.status, 200);
    assert.ok(anns.data.announcements.length >= 2);
  });

  await t.test('Student creates an image post and it persists in feed', async () => {
    const fd = new FormData();
    fd.append('postType', 'post');
    fd.append('content', 'Testing image upload in UNIFY post composer');
    fd.append(
      'media',
      new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }),
      'campus-snap.png'
    );
    const createRes = await req('/api/posts', {
      method: 'POST',
      cookie: studentCookie,
      body: fd,
      isFormData: true,
    });
    assert.equal(createRes.status, 201);
    assert.ok(createRes.data.post.media?.[0]?.url);
    imagePostId = createRes.data.post._id;
  });

  await t.test('Permissions: other user (even teacher) cannot delete another user post via /api/posts/:id; owner can', async () => {
    const forbiddenDel = await req(`/api/posts/${imagePostId}`, { method: 'DELETE', cookie: teacherCookie });
    assert.equal(forbiddenDel.status, 403);

    const ownerDel = await req(`/api/posts/${imagePostId}`, { method: 'DELETE', cookie: studentCookie });
    assert.equal(ownerDel.status, 200);
  });

  await t.test('Student creates text post, likes, comments, saves, and deletes it', async () => {
    const createRes = await req('/api/posts', {
      method: 'POST',
      cookie: studentCookie,
      body: { postType: 'post', content: 'E2E test post from SRM MCA student' },
    });
    assert.equal(createRes.status, 201);
    createdPostId = createRes.data.post._id;

    const likeRes = await req(`/api/posts/${createdPostId}/like`, { method: 'POST', cookie: studentCookie });
    assert.equal(likeRes.status, 200);
    assert.equal(likeRes.data.isLiked, true);

    const commentRes = await req(`/api/posts/${createdPostId}/comments`, {
      method: 'POST',
      cookie: teacherCookie,
      body: { content: 'Great update!' },
    });
    assert.equal(commentRes.status, 201);

    const saveRes = await req(`/api/posts/${createdPostId}/save`, { method: 'POST', cookie: studentCookie });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.data.isSaved, true);

    const delRes = await req(`/api/posts/${createdPostId}`, { method: 'DELETE', cookie: studentCookie });
    assert.equal(delRes.status, 200);
  });

  await t.test('Explore, Groups, Resources, Messages, Notifications, and Admin endpoints work', async () => {
    const [explore, groups, resources, convs, notifs, adminOv] = await Promise.all([
      req('/api/posts/explore', { cookie: studentCookie }),
      req('/api/groups', { cookie: studentCookie }),
      req('/api/resources', { cookie: studentCookie }),
      req('/api/messages/conversations', { cookie: studentCookie }),
      req('/api/notifications', { cookie: studentCookie }),
      req('/api/admin/overview', { cookie: teacherCookie }),
    ]);
    assert.equal(explore.status, 200);
    assert.equal(groups.status, 200);
    assert.ok(groups.data.groups.length >= 4);
    assert.equal(resources.status, 200);
    assert.ok(resources.data.resources.length >= 3);
    assert.equal(convs.status, 200);
    assert.ok(convs.data.conversations.length >= 1);
    assert.equal(notifs.status, 200);
    assert.equal(adminOv.status, 200);
    assert.ok(adminOv.data.stats.totalUsers >= 10);
  });

  await t.test('Gemini AI Assistant endpoint responds cleanly', async () => {
    const aiRes = await req('/api/ai/chat', {
      method: 'POST',
      cookie: studentCookie,
      body: { prompt: 'In one sentence, what is database normalization?', mode: 'study_assistant', subject: 'DBMS' },
    });
    assert.equal(aiRes.status, 200);
    assert.ok(aiRes.data.reply && aiRes.data.reply.length > 10);
  });
});
