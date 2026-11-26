import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BookOpen, Edit3, Lock, MessageSquare, ShieldCheck, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { Modal } from '../components/Modal.jsx';
import { PostCard } from '../components/PostCard.jsx';

export function ProfilePage() {
  const { id } = useParams();
  const { user: selfUser, setUser: setSelfUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const targetId = id || selfUser?._id;
  const isSelf = String(targetId) === String(selfUser?._id);

  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('posts');

  const [editOpen, setEditOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [courseOrDesignation, setCourseOrDesignation] = useState('');
  const [bio, setBio] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const loadProfile = async () => {
    if (!targetId) return;
    setLoading(true);
    try {
      const data = await apiRequest(`/api/users/${targetId}`);
      setProfileData(data);
      if (String(targetId) === String(selfUser?._id)) {
        setFullName(data.user.fullName || '');
        setDepartment(data.user.department || '');
        setCourseOrDesignation(data.user.courseOrDesignation || '');
        setBio(data.user.bio || '');
      }
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [targetId]);

  const toggleFollow = async () => {
    try {
      const res = await apiRequest(`/api/users/${targetId}/follow`, { method: 'POST' });
      setProfileData((prev) => ({
        ...prev,
        isFollowing: res.isFollowing,
        user: { ...prev.user, followersCount: res.followersCount },
      }));
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const startMessage = async () => {
    try {
      const res = await apiRequest('/api/messages/conversations/direct', {
        method: 'POST',
        body: { recipientId: targetId },
      });
      navigate(`/messages?conversation=${res.conversation._id}`);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('fullName', fullName);
      fd.append('department', department);
      fd.append('courseOrDesignation', courseOrDesignation);
      fd.append('bio', bio);
      if (avatarFile) fd.append('avatar', avatarFile);

      const res = await apiRequest('/api/users/me', {
        method: 'PUT',
        body: fd,
        isFormData: true,
      });
      setSelfUser(res.user);
      setProfileData((prev) => ({ ...prev, user: res.user }));
      setEditOpen(false);
      setAvatarFile(null);
      showToast('Profile updated!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !profileData) {
    return <p className="muted">Loading profile...</p>;
  }

  const { user, isFollowing, restricted, posts, resources, groups } = profileData;

  return (
    <div className="col" style={{ gap: '1.25rem' }}>
      <section className="card card-pad col" style={{ gap: '1rem' }}>
        <div className="row-between" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: '1rem', alignItems: 'center' }}>
            <Avatar user={user} size={76} online={user.isOnline} />
            <div>
              <div className="row-wrap" style={{ gap: '0.4rem' }}>
                <h1>{user.fullName}</h1>
                <span className={`badge ${user.role === 'teacher' ? 'badge-teacher' : 'badge-brand'}`} style={{ textTransform: 'capitalize' }}>
                  <ShieldCheck size={13} aria-hidden="true" />
                  {user.role}
                </span>
              </div>
              <p className="muted" style={{ marginTop: '0.2rem' }}>
                {user.university?.name} • {user.department} • {user.courseOrDesignation}
              </p>
              {user.bio && <p style={{ marginTop: '0.45rem' }}>{user.bio}</p>}
            </div>
          </div>

          <div className="row">
            {isSelf ? (
              <button type="button" className="btn" onClick={() => setEditOpen(true)}>
                <Edit3 size={16} aria-hidden="true" />
                <span>Edit Profile</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`btn ${isFollowing ? '' : 'btn-primary'}`}
                  onClick={toggleFollow}
                >
                  {isFollowing ? <UserCheck size={16} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
                  <span>{isFollowing ? 'Connected' : 'Connect'}</span>
                </button>
                <button type="button" className="btn" onClick={startMessage}>
                  <MessageSquare size={16} aria-hidden="true" />
                  <span>Message</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="row-wrap" style={{ gap: '1.25rem', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
          <span><strong>{posts.length}</strong> <span className="muted">Posts</span></span>
          <span><strong>{resources.length}</strong> <span className="muted">Shared Resources</span></span>
          <span><strong>{groups.length}</strong> <span className="muted">Groups</span></span>
          <span><strong>{user.followersCount || 0}</strong> <span className="muted">Followers</span></span>
          <span><strong>{user.followingCount || 0}</strong> <span className="muted">Following</span></span>
        </div>
      </section>

      {restricted ? (
        <div className="card card-pad row" style={{ gap: '0.75rem' }}>
          <Lock size={20} aria-hidden="true" />
          <p className="muted">This member shares their posts and resources only with connections.</p>
        </div>
      ) : (
        <>
          <div className="tabs" role="tablist" aria-label="Profile sections">
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'posts'} onClick={() => setTab('posts')}>
              Posts ({posts.length})
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'resources'} onClick={() => setTab('resources')}>
              Shared Resources ({resources.length})
            </button>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'groups'} onClick={() => setTab('groups')}>
              Groups ({groups.length})
            </button>
          </div>

          {tab === 'posts' && (
            <div className="col" style={{ maxInlineSize: 680 }}>
              {posts.length === 0 ? (
                <p className="muted">No posts yet.</p>
              ) : (
                posts.map((p) => (
                  <PostCard
                    key={p._id}
                    post={p}
                    onUpdate={(upd) =>
                      setProfileData((prev) => ({
                        ...prev,
                        posts: prev.posts.map((item) => (item._id === upd._id ? upd : item)),
                      }))
                    }
                    onDelete={(delId) =>
                      setProfileData((prev) => ({
                        ...prev,
                        posts: prev.posts.filter((item) => item._id !== delId),
                      }))
                    }
                  />
                ))
              )}
            </div>
          )}

          {tab === 'resources' && (
            <div className="grid-cards">
              {resources.length === 0 ? (
                <p className="muted">No shared resources yet.</p>
              ) : (
                resources.map((r) => (
                  <article key={r._id} className="card card-pad col">
                    <div className="row-between">
                      <span className="badge badge-brand">{r.subject}</span>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>{r.semester}</span>
                    </div>
                    <h3>{r.title}</h3>
                    <p className="muted">{r.course} • {r.department}</p>
                    <a href={r.file?.url} target="_blank" rel="noreferrer" className="btn btn-sm">
                      <BookOpen size={14} aria-hidden="true" />
                      <span>Open File</span>
                    </a>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === 'groups' && (
            <div className="grid-cards">
              {groups.length === 0 ? (
                <p className="muted">Not a member of any groups yet.</p>
              ) : (
                groups.map((g) => (
                  <Link key={g._id} to={`/groups/${g._id}`} className="card card-pad col" style={{ color: 'var(--text)' }}>
                    <div className="row-between">
                      <span className="badge">{g.category}</span>
                      <span className="muted" style={{ fontSize: '0.8rem' }}>
                        <Users size={13} aria-hidden="true" style={{ display: 'inline' }} /> {g.membersCount}
                      </span>
                    </div>
                    <h3>{g.name}</h3>
                    <p className="muted">{g.description || 'University group'}</p>
                  </Link>
                ))
              )}
            </div>
          )}
        </>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Profile">
        <form onSubmit={handleSaveProfile} className="col">
          <div className="field">
            <label htmlFor="edit-name">Full name</label>
            <input id="edit-name" type="text" className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="edit-dept">Department</label>
            <input id="edit-dept" type="text" className="input" required value={department} onChange={(e) => setDepartment(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="edit-course">{selfUser?.role === 'teacher' ? 'Designation' : 'Course / Program'}</label>
            <input id="edit-course" type="text" className="input" required value={courseOrDesignation} onChange={(e) => setCourseOrDesignation(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="edit-bio">Bio</label>
            <textarea id="edit-bio" className="textarea" maxLength={400} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell your campus community about your interests or courses..." />
          </div>
          <div className="field">
            <label htmlFor="edit-avatar">Update profile photo</label>
            <input id="edit-avatar" type="file" accept="image/*" onChange={(e) => setAvatarFile(e.target.files?.[0] || null)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setEditOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
