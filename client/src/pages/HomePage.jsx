import { useEffect, useState } from 'react';
import { ImagePlus, Megaphone, Plus, Search, X } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { Modal } from '../components/Modal.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { formatRelativeTime } from '../utils/ime.js';

export function HomePage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [posts, setPosts] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [filter, setFilter] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  const [composerOpen, setComposerOpen] = useState(false);
  const [postType, setPostType] = useState('post');
  const [content, setContent] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annPriority, setAnnPriority] = useState('normal');
  const [annDept, setAnnDept] = useState('All Departments');
  const [mediaItems, setMediaItems] = useState([]); // [{ file, previewUrl, isImage, isVideo }]
  const [submitting, setSubmitting] = useState(false);

  const canAnnounce = user?.role === 'teacher' || user?.role === 'admin' || user?.isUniversityAdmin;

  const loadFeed = async (targetPage = 1, activeFilter = filter, q = searchQ) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        filter: activeFilter,
        page: String(targetPage),
        limit: '15',
      });
      if (q.trim()) params.set('q', q.trim());
      const [feedRes, annRes] = await Promise.all([
        apiRequest(`/api/posts/feed?${params.toString()}`),
        apiRequest('/api/announcements'),
      ]);
      setPosts(targetPage === 1 ? feedRes.posts : [...posts, ...feedRes.posts]);
      setPage(feedRes.page);
      setPages(feedRes.pages || 1);
      setAnnouncements(annRes.announcements || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed(1, filter, searchQ);
  }, [filter]);

  const addSelectedFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setMediaItems((prev) => {
      const combined = [...prev];
      for (const file of files) {
        if (combined.length >= 4) break;
        const previewUrl =
          file.type.startsWith('image/') || file.type.startsWith('video/')
            ? URL.createObjectURL(file)
            : '';
        combined.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl,
          isImage: file.type.startsWith('image/'),
          isVideo: file.type.startsWith('video/'),
        });
      }
      return combined;
    });
  };

  const removeSelectedMedia = (id) => {
    setMediaItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearComposerMedia = () => {
    mediaItems.forEach((item) => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    });
    setMediaItems([]);
  };

  const handleCreatePost = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('postType', postType);
      fd.append('content', content);
      if (postType === 'announcement') {
        fd.append('title', annTitle);
        fd.append('priority', annPriority);
        fd.append('department', annDept);
      }
      for (const item of mediaItems) {
        fd.append('media', item.file);
      }

      const data = await apiRequest('/api/posts', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });

      setPosts((prev) => [data.post, ...prev]);
      if (postType === 'announcement') {
        const annRes = await apiRequest('/api/announcements');
        setAnnouncements(annRes.announcements || []);
      }
      setComposerOpen(false);
      setContent('');
      setAnnTitle('');
      clearComposerMedia();
      setPostType('post');
      showToast(postType === 'announcement' ? 'Official announcement published' : 'Post published', {
        type: 'success',
      });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="feed-layout">
      <section className="col" style={{ gap: '1rem', minInlineSize: 0 }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <h1>Campus Feed</h1>
            <p className="muted">{user?.university?.name}</p>
          </div>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setPostType('post');
                setComposerOpen(true);
              }}
            >
              <Plus size={17} aria-hidden="true" />
              <span>Create Post</span>
            </button>
            {canAnnounce && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setPostType('announcement');
                  setComposerOpen(true);
                }}
              >
                <Megaphone size={17} aria-hidden="true" />
                <span>Announce</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Post / Photo Share Prompt Bar */}
        <div className="card card-pad row" style={{ gap: '0.75rem' }}>
          <Avatar user={user} size={40} />
          <button
            type="button"
            className="input"
            style={{ textAlign: 'start', color: 'var(--text-muted)', cursor: 'pointer' }}
            onClick={() => {
              setPostType('post');
              setComposerOpen(true);
            }}
          >
            Share a campus update, photo, or thought...
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setPostType('post');
              setComposerOpen(true);
            }}
            aria-label="Add image to new post"
          >
            <ImagePlus size={16} style={{ color: 'var(--accent-pink)' }} aria-hidden="true" />
            <span>Photo</span>
          </button>
        </div>

        <search>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              loadFeed(1, filter, searchQ);
            }}
          >
            <label htmlFor="feed-search" className="visually-hidden">
              Search university feed
            </label>
            <input
              id="feed-search"
              type="search"
              className="input"
              placeholder="Search posts and announcements..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <button type="submit" className="btn" aria-label="Search feed">
              <Search size={16} aria-hidden="true" />
            </button>
          </form>
        </search>

        <div className="tabs" role="tablist" aria-label="Feed filters">
          {[
            { id: 'all', label: 'All Posts' },
            { id: 'following', label: 'Following' },
            { id: 'announcements', label: 'Official Announcements' },
            { id: 'saved', label: 'Saved' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={filter === t.id}
              onClick={() => setFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && posts.length === 0 ? (
          <div className="card card-pad">
            <p className="muted">Loading campus feed...</p>
          </div>
        ) : posts.length === 0 ? (
          <div className="card card-pad col" style={{ alignItems: 'flex-start' }}>
            <h2>No posts yet</h2>
            <p className="muted">
              Be the first to share an update, photo, study tip, or campus announcement.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => setComposerOpen(true)}>
              Write First Post
            </button>
          </div>
        ) : (
          <div className="col" style={{ gap: '1rem' }}>
            {posts.map((post) => (
              <PostCard
                key={post._id}
                post={post}
                onUpdate={(updated) =>
                  setPosts((prev) => prev.map((p) => (p._id === updated._id ? updated : p)))
                }
                onDelete={(deletedId) =>
                  setPosts((prev) => prev.filter((p) => p._id !== deletedId))
                }
              />
            ))}
            {page < pages && (
              <button
                type="button"
                className="btn"
                onClick={() => loadFeed(page + 1, filter, searchQ)}
              >
                Load more posts
              </button>
            )}
          </div>
        )}
      </section>

      <aside className="feed-rail col" style={{ gap: '1rem' }}>
        <div className="card card-pad col">
          <div className="row-between">
            <h2 style={{ fontSize: '1rem' }}>Official Announcements</h2>
            <Megaphone size={16} aria-hidden="true" style={{ color: 'var(--accent-yellow)' }} />
          </div>
          {announcements.length === 0 ? (
            <p className="muted">No active teacher announcements.</p>
          ) : (
            <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.7rem' }}>
              {announcements.slice(0, 5).map((ann) => (
                <li
                  key={ann._id}
                  className="announcement-card"
                  style={{ padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}
                >
                  <div className="row-between" style={{ gap: '0.4rem' }}>
                    <strong style={{ fontSize: '0.88rem' }}>{ann.title}</strong>
                    {ann.priority !== 'normal' && (
                      <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                        {ann.priority}
                      </span>
                    )}
                  </div>
                  <p style={{ fontSize: '0.82rem', marginTop: '0.25rem' }}>
                    {ann.content.slice(0, 120)}
                    {ann.content.length > 120 ? '...' : ''}
                  </p>
                  <p className="muted" style={{ fontSize: '0.74rem', marginTop: '0.3rem' }}>
                    {ann.author?.fullName} • {ann.department} • {formatRelativeTime(ann.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <Modal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={postType === 'announcement' ? 'Publish Official Announcement' : 'Create Post'}
      >
        <form onSubmit={handleCreatePost} className="col">
          {canAnnounce && (
            <div className="tabs" role="tablist" aria-label="Post type">
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={postType === 'post'}
                onClick={() => setPostType('post')}
              >
                Standard Post
              </button>
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={postType === 'announcement'}
                onClick={() => setPostType('announcement')}
              >
                Official Teacher Announcement
              </button>
            </div>
          )}

          {postType === 'announcement' && (
            <>
              <div className="field">
                <label htmlFor="ann-title">Announcement Title</label>
                <input
                  id="ann-title"
                  type="text"
                  className="input"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Mid-Semester Exam Schedule Released"
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="field">
                  <label htmlFor="ann-priority">Priority</label>
                  <select
                    id="ann-priority"
                    className="select"
                    value={annPriority}
                    onChange={(e) => setAnnPriority(e.target.value)}
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ann-dept">Target Department</label>
                  <input
                    id="ann-dept"
                    type="text"
                    className="input"
                    value={annDept}
                    onChange={(e) => setAnnDept(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="post-content">
              {postType === 'announcement' ? 'Announcement details' : "Caption or text"}
            </label>
            <textarea
              id="post-content"
              className="textarea"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write a caption, share notes, or post a campus moment..."
              required={mediaItems.length === 0}
            />
          </div>

          <div className="field">
            <label htmlFor="post-media" className="upload-dropzone">
              <ImagePlus size={18} style={{ color: 'var(--accent-pink)' }} aria-hidden="true" />
              <span>Upload images or media ({mediaItems.length}/4)</span>
            </label>
            <input
              id="post-media"
              type="file"
              multiple
              accept="image/*,video/*,application/pdf"
              className="visually-hidden"
              onChange={(e) => {
                addSelectedFiles(e.target.files);
                e.target.value = '';
              }}
            />

            {mediaItems.length > 0 && (
              <div className="preview-grid">
                {mediaItems.map((item) => (
                  <div className="preview-tile" key={item.id}>
                    {item.isImage ? (
                      <img src={item.previewUrl} alt={item.file.name} />
                    ) : item.isVideo ? (
                      <video src={item.previewUrl} muted />
                    ) : (
                      <div style={{ padding: '0.5rem', fontSize: '0.75rem' }}>{item.file.name}</div>
                    )}
                    <button
                      type="button"
                      className="preview-remove"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => removeSelectedMedia(item.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setComposerOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Publishing...' : postType === 'announcement' ? 'Publish Announcement' : 'Publish Post'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
