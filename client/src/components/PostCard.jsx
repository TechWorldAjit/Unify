import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Flag,
  Heart,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatRelativeTime, onImeSafeEnter } from '../utils/ime.js';
import { Avatar } from './Avatar.jsx';
import { Modal } from './Modal.jsx';

export function PostCard({ post, onUpdate, onDelete }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  const [likePop, setLikePop] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareNote, setShareNote] = useState('');

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Inappropriate content');
  const [reportDetails, setReportDetails] = useState('');

  const isAnnouncement = post.postType === 'announcement';
  const isOwner = String(post.author?._id) === String(user?._id);

  const toggleLike = async () => {
    try {
      const data = await apiRequest(`/api/posts/${post._id}/like`, { method: 'POST' });
      if (data.isLiked) {
        setLikePop(true);
        setTimeout(() => setLikePop(false), 350);
      }
      onUpdate?.({ ...post, isLiked: data.isLiked, likesCount: data.likesCount });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const toggleSave = async () => {
    try {
      const data = await apiRequest(`/api/posts/${post._id}/save`, { method: 'POST' });
      onUpdate?.({ ...post, isSaved: data.isSaved });
      showToast(data.isSaved ? 'Saved to your bookmarks' : 'Removed from bookmarks', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const loadComments = async () => {
    if (commentsOpen) {
      setCommentsOpen(false);
      return;
    }
    setCommentsOpen(true);
    setLoadingComments(true);
    try {
      const data = await apiRequest(`/api/posts/${post._id}/comments`);
      setComments(data.comments || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoadingComments(false);
    }
  };

  const submitComment = async (e) => {
    e?.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || submittingComment) return;
    setSubmittingComment(true);
    try {
      const data = await apiRequest(`/api/posts/${post._id}/comments`, {
        method: 'POST',
        body: { content: trimmed },
      });
      setComments((prev) => [...prev, data.comment]);
      setCommentText('');
      onUpdate?.({ ...post, commentsCount: data.commentsCount });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleShare = async (e) => {
    e.preventDefault();
    try {
      const data = await apiRequest(`/api/posts/${post._id}/share`, {
        method: 'POST',
        body: { content: shareNote },
      });
      onUpdate?.({ ...post, sharesCount: data.sharesCount });
      setShareModalOpen(false);
      setShareNote('');
      showToast('Post shared to university feed', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleReport = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: { targetType: 'post', targetId: post._id, reason: reportReason, details: reportDetails },
      });
      setReportModalOpen(false);
      setReportDetails('');
      showToast('Report submitted to university moderators', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await apiRequest(`/api/posts/${post._id}`, { method: 'DELETE' });
      setDeleteConfirmOpen(false);
      onDelete?.(post._id);
      showToast('Post deleted permanently', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  const renderMediaList = (mediaList = [], altFallback = 'Post attachment') => {
    if (!mediaList || mediaList.length === 0) return null;
    if (mediaList.length === 1) {
      const m = mediaList[0];
      if (m.resourceType === 'raw') {
        return (
          <a href={m.url} target="_blank" rel="noreferrer" className="btn" style={{ justifyContent: 'flex-start' }}>
            Attachment: {m.originalName || 'Download file'}
          </a>
        );
      }
      return (
        <div className="media-single">
          {m.resourceType === 'video' ? (
            <video src={m.url} controls preload="metadata" />
          ) : (
            <img src={m.url} alt={m.originalName || altFallback} loading="lazy" />
          )}
        </div>
      );
    }

    return (
      <div className="media-grid">
        {mediaList.map((m, idx) =>
          m.resourceType === 'raw' ? (
            <a
              key={idx}
              href={m.url}
              target="_blank"
              rel="noreferrer"
              className="btn"
              style={{ justifyContent: 'flex-start' }}
            >
              Attachment: {m.originalName || 'Download file'}
            </a>
          ) : (
            <div className="media-item" key={idx}>
              {m.resourceType === 'video' ? (
                <video src={m.url} controls preload="metadata" />
              ) : (
                <img src={m.url} alt={m.originalName || altFallback} loading="lazy" />
              )}
            </div>
          )
        )}
      </div>
    );
  };

  return (
    <article className={`card post-card card-pad col ${isAnnouncement ? 'announcement-card' : ''}`}>
      {isAnnouncement && (
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <span className="announcement-banner-tag">
            <Megaphone size={14} aria-hidden="true" />
            Official Teacher Announcement
          </span>
          <div className="row-wrap">
            {post.announcementMeta?.priority && post.announcementMeta.priority !== 'normal' && (
              <span className="badge badge-danger" style={{ textTransform: 'capitalize' }}>
                {post.announcementMeta.priority}
              </span>
            )}
            {post.announcementMeta?.department && (
              <span className="badge">{post.announcementMeta.department}</span>
            )}
          </div>
        </div>
      )}

      <header className="row-between">
        <div className="row" style={{ minInlineSize: 0 }}>
          <Link to={`/profile/${post.author?._id}`} aria-label={`View ${post.author?.fullName}'s profile`}>
            <Avatar user={post.author} size={42} />
          </Link>
          <div style={{ minInlineSize: 0 }}>
            <div className="row-wrap" style={{ gap: '0.35rem' }}>
              <Link
                to={`/profile/${post.author?._id}`}
                style={{ fontWeight: 700, color: 'var(--text)' }}
              >
                {post.author?.fullName}
              </Link>
              {post.author?.role === 'teacher' && (
                <span className="badge badge-teacher">
                  <ShieldCheck size={12} aria-hidden="true" />
                  Teacher
                </span>
              )}
              {post.author?.isUniversityAdmin && (
                <span className="badge badge-brand">Admin</span>
              )}
            </div>
            <p className="muted" style={{ fontSize: '0.8rem' }}>
              {post.author?.department} • {post.author?.courseOrDesignation} • {formatRelativeTime(post.createdAt)}
            </p>
          </div>
        </div>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Post options"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="card"
              style={{
                position: 'absolute',
                insetInlineEnd: 0,
                insetBlockStart: '100%',
                marginTop: '0.25rem',
                padding: '0.35rem',
                minInlineSize: 165,
                zIndex: 25,
                background: 'var(--surface-solid)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              {isOwner ? (
                <button
                  type="button"
                  role="menuitem"
                  className="btn btn-ghost btn-sm"
                  style={{ inlineSize: '100%', justifyContent: 'flex-start', color: 'var(--danger)' }}
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteConfirmOpen(true);
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Delete Post</span>
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="btn btn-ghost btn-sm"
                  style={{ inlineSize: '100%', justifyContent: 'flex-start' }}
                  onClick={() => {
                    setMenuOpen(false);
                    setReportModalOpen(true);
                  }}
                >
                  <Flag size={15} aria-hidden="true" />
                  <span>Report Post</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {isAnnouncement && post.announcementMeta?.title && (
        <h2 style={{ fontSize: '1.12rem', marginTop: '0.15rem' }}>{post.announcementMeta.title}</h2>
      )}

      {post.content && (
        <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{post.content}</p>
      )}

      {post.sharedPost && (
        <div className="card card-pad col" style={{ background: 'var(--surface-subtle)', gap: '0.45rem' }}>
          <div className="row" style={{ gap: '0.5rem' }}>
            <Avatar user={post.sharedPost.author} size={28} />
            <div>
              <strong style={{ fontSize: '0.88rem' }}>{post.sharedPost.author?.fullName}</strong>
              <span className="muted" style={{ marginInlineStart: '0.4rem', fontSize: '0.78rem' }}>
                {post.sharedPost.author?.department}
              </span>
            </div>
          </div>
          {post.sharedPost.content && <p style={{ fontSize: '0.9rem' }}>{post.sharedPost.content}</p>}
          {renderMediaList(post.sharedPost.media, 'Shared media')}
        </div>
      )}

      {renderMediaList(post.media, 'Post attachment')}

      <footer
        className="row-between"
        style={{ borderTop: '1px solid var(--border)', paddingTop: '0.6rem', flexWrap: 'wrap' }}
      >
        <div className="row" style={{ gap: '0.35rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={post.isLiked}
            onClick={toggleLike}
            style={{ color: post.isLiked ? 'var(--accent-pink)' : undefined }}
          >
            <Heart
              size={16}
              fill={post.isLiked ? 'currentColor' : 'none'}
              className={likePop ? 'heart-pop' : ''}
              aria-hidden="true"
            />
            <span>{post.likesCount || 0}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={commentsOpen}
            onClick={loadComments}
          >
            <MessageCircle size={16} aria-hidden="true" />
            <span>{post.commentsCount || 0}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShareModalOpen(true)}
          >
            <Repeat2 size={16} aria-hidden="true" />
            <span>{post.sharesCount || 0}</span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-pressed={post.isSaved}
          onClick={toggleSave}
          style={{ color: post.isSaved ? 'var(--accent-yellow)' : undefined }}
        >
          <Bookmark size={16} fill={post.isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
          <span>{post.isSaved ? 'Saved' : 'Save'}</span>
        </button>
      </footer>

      {commentsOpen && (
        <section className="col" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', gap: '0.6rem' }}>
          {loadingComments ? (
            <p className="muted">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="muted">No comments yet. Start the discussion!</p>
          ) : (
            <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.55rem' }}>
              {comments.map((c) => (
                <li key={c._id} className="row" style={{ alignItems: 'flex-start' }}>
                  <Avatar user={c.author} size={30} />
                  <div
                    style={{
                      background: 'var(--surface-subtle)',
                      padding: '0.5rem 0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      flex: 1,
                    }}
                  >
                    <div className="row-between">
                      <strong style={{ fontSize: '0.84rem' }}>{c.author?.fullName}</strong>
                      <span className="muted" style={{ fontSize: '0.74rem' }}>
                        {formatRelativeTime(c.createdAt)}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.88rem', marginTop: '0.15rem' }}>{c.content}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={submitComment} className="row" style={{ gap: '0.5rem' }}>
            <label htmlFor={`comment-${post._id}`} className="visually-hidden">
              Write a comment
            </label>
            <input
              id={`comment-${post._id}`}
              type="text"
              className="input"
              placeholder="Write a comment..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => onImeSafeEnter(e, submitComment, { allowShiftNewline: false })}
              style={{ minBlockSize: 38 }}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={submittingComment}>
              <Send size={15} aria-hidden="true" />
              <span>Reply</span>
            </button>
          </form>
        </section>
      )}

      <Modal open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} title="Delete Post?">
        <div className="col" style={{ gap: '1rem' }}>
          <p className="muted">
            Are you sure you want to delete this post? This action cannot be undone and will permanently remove the post from your campus feed.
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" autoFocus onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" disabled={deleting} onClick={confirmDelete}>
              <Trash2 size={15} aria-hidden="true" />
              <span>{deleting ? 'Deleting...' : 'Delete'}</span>
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={shareModalOpen} onClose={() => setShareModalOpen(false)} title="Share Post">
        <form onSubmit={handleShare} className="col">
          <div className="field">
            <label htmlFor={`share-note-${post._id}`}>Add your thoughts (optional)</label>
            <textarea
              id={`share-note-${post._id}`}
              className="textarea"
              value={shareNote}
              onChange={(e) => setShareNote(e.target.value)}
              placeholder="Say something about this post..."
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setShareModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Share to Feed
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={reportModalOpen} onClose={() => setReportModalOpen(false)} title="Report Content">
        <form onSubmit={handleReport} className="col">
          <div className="field">
            <label htmlFor={`report-reason-${post._id}`}>Reason</label>
            <select
              id={`report-reason-${post._id}`}
              className="select"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            >
              <option value="Inappropriate content">Inappropriate content</option>
              <option value="Spam or misleading">Spam or misleading</option>
              <option value="Harassment or bullying">Harassment or bullying</option>
              <option value="Academic dishonesty">Academic dishonesty</option>
              <option value="Other policy violation">Other policy violation</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor={`report-details-${post._id}`}>Additional details</label>
            <textarea
              id={`report-details-${post._id}`}
              className="textarea"
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Provide context for university moderators..."
            />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setReportModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-danger">
              Submit Report
            </button>
          </div>
        </form>
      </Modal>
    </article>
  );
}
