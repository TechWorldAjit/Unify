import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, Check, Lock, Megaphone, MessageSquare, Plus, UserPlus, Users, X } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { Modal } from '../components/Modal.jsx';
import { PostCard } from '../components/PostCard.jsx';

export function GroupDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [tab, setTab] = useState('feed');
  const [loading, setLoading] = useState(true);

  const [postOpen, setPostOpen] = useState(false);
  const [postType, setPostType] = useState('post');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postMedia, setPostMedia] = useState([]);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [directory, setDirectory] = useState([]);

  const loadGroup = async () => {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/groups/${id}`);
      setData(res);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroup();
  }, [id]);

  const handleJoin = async () => {
    try {
      const res = await apiRequest(`/api/groups/${id}/join`, { method: 'POST' });
      showToast(res.status === 'active' ? 'Joined group!' : 'Request sent to admins', { type: 'success' });
      loadGroup();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleLeave = async () => {
    try {
      await apiRequest(`/api/groups/${id}/leave`, { method: 'POST' });
      showToast('Left group', { type: 'info' });
      loadGroup();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleCreatePost = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('groupId', id);
      fd.append('postType', postType);
      fd.append('content', postContent);
      if (postType === 'announcement') fd.append('title', postTitle);
      for (const f of postMedia) fd.append('media', f);

      await apiRequest('/api/posts', { method: 'POST', body: fd, isFormData: true });
      setPostOpen(false);
      setPostContent('');
      setPostTitle('');
      setPostMedia([]);
      loadGroup();
      showToast('Posted to group', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleRequestDecision = async (userId, action) => {
    try {
      await apiRequest(`/api/groups/${id}/requests/${userId}`, {
        method: 'POST',
        body: { action },
      });
      loadGroup();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const openInviteModal = async () => {
    setInviteOpen(true);
    try {
      const res = await apiRequest('/api/users/directory');
      setDirectory(res.users || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const sendInvite = async (userId) => {
    try {
      await apiRequest(`/api/groups/${id}/invite`, { method: 'POST', body: { userId } });
      showToast('Invitation sent', { type: 'success' });
      setInviteOpen(false);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  if (loading || !data) return <p className="muted">Loading group...</p>;

  const { group, locked, members, pendingRequests, posts, resources } = data;
  const isMember = group.membershipStatus === 'active';
  const isGroupAdmin = isMember && ['admin', 'moderator'].includes(group.memberRole);
  const canAnnounce = isGroupAdmin || user?.role === 'teacher' || user?.role === 'admin';

  return (
    <div className="col" style={{ gap: '1.2rem' }}>
      <header className="card card-pad col" style={{ gap: '0.75rem' }}>
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div>
            <div className="row-wrap" style={{ gap: '0.4rem', marginBottom: '0.35rem' }}>
              <span className="badge badge-brand">{group.category}</span>
              <span className="badge">
                {group.visibility === 'private' && <Lock size={12} aria-hidden="true" />}
                {group.visibility}
              </span>
              <span className="badge">
                <Users size={12} aria-hidden="true" />
                {group.membersCount} members
              </span>
            </div>
            <h1>{group.name}</h1>
            <p className="muted" style={{ marginTop: '0.2rem' }}>{group.description}</p>
          </div>

          <div className="row-wrap">
            {isMember && group.conversation && (
              <button
                type="button"
                className="btn"
                onClick={() => navigate(`/messages?conversation=${group.conversation}`)}
              >
                <MessageSquare size={16} aria-hidden="true" />
                <span>Group Chat</span>
              </button>
            )}
            {isMember && (
              <button type="button" className="btn btn-primary" onClick={() => setPostOpen(true)}>
                <Plus size={16} aria-hidden="true" />
                <span>New Post</span>
              </button>
            )}
            {isGroupAdmin && (
              <button type="button" className="btn" onClick={openInviteModal}>
                <UserPlus size={16} aria-hidden="true" />
                <span>Invite</span>
              </button>
            )}
            {isMember ? (
              <button type="button" className="btn" onClick={handleLeave}>Leave</button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleJoin}>
                {group.membershipStatus === 'pending' ? 'Request Pending' : 'Join Group'}
              </button>
            )}
          </div>
        </div>
      </header>

      {locked ? (
        <div className="card card-pad row" style={{ gap: '0.75rem' }}>
          <Lock size={20} aria-hidden="true" />
          <p className="muted">This is a private university group. Request access or accept an invitation to view posts and files.</p>
        </div>
      ) : (
        <>
          <div className="tabs" role="tablist" aria-label="Group sections">
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'feed'} onClick={() => setTab('feed')}>
              Posts & Announcements ({posts.length})
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'files'} onClick={() => setTab('files')}>
              Notes & Files ({resources.length})
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'members'} onClick={() => setTab('members')}>
              Members ({members.length})
            </button>
            {isGroupAdmin && pendingRequests.length > 0 && (
              <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'requests'} onClick={() => setTab('requests')}>
                Requests ({pendingRequests.length})
              </button>
            )}
          </div>

          {tab === 'feed' && (
            <div className="col" style={{ maxInlineSize: 680 }}>
              {posts.length === 0 ? (
                <p className="muted">No group posts yet.</p>
              ) : (
                posts.map((p) => (
                  <PostCard
                    key={p._id}
                    post={p}
                    onUpdate={(u) =>
                      setData((prev) => ({
                        ...prev,
                        posts: prev.posts.map((item) => (item._id === u._id ? u : item)),
                      }))
                    }
                    onDelete={(delId) =>
                      setData((prev) => ({
                        ...prev,
                        posts: prev.posts.filter((item) => item._id !== delId),
                      }))
                    }
                  />
                ))
              )}
            </div>
          )}

          {tab === 'files' && (
            <div className="col">
              <div className="row-between">
                <h2>Shared Documents & Notes</h2>
                <Link to={`/resources?groupId=${id}`} className="btn btn-primary btn-sm">
                  <BookOpen size={15} aria-hidden="true" />
                  <span>Upload Resource to Group</span>
                </Link>
              </div>
              <div className="grid-cards">
                {resources.length === 0 ? (
                  <p className="muted">No group resources shared yet.</p>
                ) : (
                  resources.map((r) => (
                    <article key={r._id} className="card card-pad col">
                      <span className="badge badge-brand">{r.subject}</span>
                      <h3>{r.title}</h3>
                      <p className="muted">{r.uploader?.fullName}</p>
                      <a href={r.file?.url} target="_blank" rel="noreferrer" className="btn btn-sm">
                        Open {r.file?.originalName}
                      </a>
                    </article>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'members' && (
            <div className="grid-cards">
              {members.map((m) => (
                <div key={m._id} className="card card-pad row-between">
                  <Link to={`/profile/${m.user?._id}`} className="row" style={{ color: 'var(--text)' }}>
                    <Avatar user={m.user} size={40} online={m.user?.isOnline} />
                    <div>
                      <strong>{m.user?.fullName}</strong>
                      <p className="muted" style={{ fontSize: '0.8rem', textTransform: 'capitalize' }}>
                        {m.user?.role} • {m.user?.department}
                      </p>
                    </div>
                  </Link>
                  <span className="badge" style={{ textTransform: 'capitalize' }}>{m.role}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'requests' && (
            <div className="col">
              {pendingRequests.map((reqItem) => (
                <div key={reqItem._id} className="card card-pad row-between">
                  <div className="row">
                    <Avatar user={reqItem.user} size={40} />
                    <div>
                      <strong>{reqItem.user?.fullName}</strong>
                      <p className="muted">{reqItem.user?.department} • {reqItem.user?.courseOrDesignation}</p>
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleRequestDecision(reqItem.user._id, 'approve')}>
                      <Check size={15} aria-hidden="true" /> Approve
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleRequestDecision(reqItem.user._id, 'reject')}>
                      <X size={15} aria-hidden="true" /> Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <Modal open={postOpen} onClose={() => setPostOpen(false)} title="Post to Group">
        <form onSubmit={handleCreatePost} className="col">
          {canAnnounce && (
            <div className="tabs">
              <button type="button" className="tab-btn" aria-selected={postType === 'post'} onClick={() => setPostType('post')}>
                Group Post
              </button>
              <button type="button" className="tab-btn" aria-selected={postType === 'announcement'} onClick={() => setPostType('announcement')}>
                <Megaphone size={14} aria-hidden="true" /> Group Announcement
              </button>
            </div>
          )}
          {postType === 'announcement' && (
            <div className="field">
              <label htmlFor="grp-ann-title">Title</label>
              <input id="grp-ann-title" type="text" className="input" required value={postTitle} onChange={(e) => setPostTitle(e.target.value)} />
            </div>
          )}
          <div className="field">
            <label htmlFor="grp-post-body">Message</label>
            <textarea id="grp-post-body" className="textarea" value={postContent} onChange={(e) => setPostContent(e.target.value)} required={postMedia.length === 0} />
          </div>
          <div className="field">
            <label htmlFor="grp-post-media">Images, videos, or PDFs</label>
            <input id="grp-post-media" type="file" multiple onChange={(e) => setPostMedia(Array.from(e.target.files || []).slice(0, 4))} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setPostOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Publish</button>
          </div>
        </form>
      </Modal>

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite University Members">
        <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, maxBlockSize: '50dvh', overflowY: 'auto' }}>
          {directory.map((p) => (
            <li key={p._id} className="card card-pad row-between">
              <div className="row">
                <Avatar user={p} size={34} />
                <div>
                  <strong>{p.fullName}</strong>
                  <p className="muted" style={{ fontSize: '0.78rem' }}>{p.department}</p>
                </div>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => sendInvite(p._id)}>
                Invite
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
