import { useEffect, useState } from 'react';
import { LogOut, Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { formatRelativeTime } from '../utils/ime.js';

export function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const { preference, setPreference, systemScheme } = useTheme();
  const { showToast } = useToast();

  const [privacy, setPrivacy] = useState(
    user?.privacySettings || {
      profileVisibility: 'university',
      showOnlineStatus: true,
      allowDirectMessages: 'everyone',
    }
  );

  const [notifPrefs, setNotifPrefs] = useState(
    user?.notificationPreferences || {
      messages: true,
      groups: true,
      likesAndComments: true,
      announcements: true,
      calls: true,
      universityUpdates: true,
    }
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const [myPosts, setMyPosts] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingPost, setDeletingPost] = useState(false);

  useEffect(() => {
    if (!user?._id) return;
    apiRequest(`/api/users/${user._id}`)
      .then((res) => setMyPosts(res.posts || []))
      .catch(() => {});
  }, [user?._id]);

  const saveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest('/api/users/me/settings', {
        method: 'PUT',
        body: { privacySettings: privacy, notificationPreferences: notifPrefs },
      });
      setUser(res.user);
      showToast('Preferences saved!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Password updated!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const confirmDeleteMyPost = async () => {
    if (!deleteTarget) return;
    setDeletingPost(true);
    try {
      await apiRequest(`/api/posts/${deleteTarget._id}`, { method: 'DELETE' });
      setMyPosts((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDeleteTarget(null);
      showToast('Post deleted permanently', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setDeletingPost(false);
    }
  };

  return (
    <div className="col" style={{ maxInlineSize: 700, gap: '1.25rem' }}>
      <h1>Account & Settings</h1>

      {/* 3-State Theme Control in Settings */}
      <section className="card card-pad col">
        <h2>Appearance</h2>
        <p className="muted">Choose how UNIFY looks on your device.</p>
        <div className="row-wrap" role="radiogroup" aria-label="Color theme preference">
          {[
            { id: 'light', label: 'Light (Default)', icon: Sun },
            { id: 'dark', label: 'Dark (Glass)', icon: Moon },
            { id: 'system', label: `System (Currently ${systemScheme})`, icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={preference === opt.id}
                className={`btn ${preference === opt.id ? 'btn-primary' : ''}`}
                onClick={() => setPreference(opt.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <form onSubmit={saveSettings} className="col" style={{ gap: '1.25rem' }}>
        <section className="card card-pad col">
          <h2>Privacy</h2>
          <div className="field">
            <label htmlFor="priv-vis">Who can view your full profile & posts</label>
            <select
              id="priv-vis"
              className="select"
              value={privacy.profileVisibility}
              onChange={(e) => setPrivacy({ ...privacy, profileVisibility: e.target.value })}
            >
              <option value="university">Anyone in {user?.university?.name}</option>
              <option value="connections">Only my connections</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="priv-dm">Who can send you direct messages</label>
            <select
              id="priv-dm"
              className="select"
              value={privacy.allowDirectMessages}
              onChange={(e) => setPrivacy({ ...privacy, allowDirectMessages: e.target.value })}
            >
              <option value="everyone">Anyone in {user?.university?.name}</option>
              <option value="connections">Only my connections</option>
            </select>
          </div>
          <label className="row" style={{ gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={privacy.showOnlineStatus}
              onChange={(e) => setPrivacy({ ...privacy, showOnlineStatus: e.target.checked })}
            />
            <span>Show my online status in Messages</span>
          </label>
        </section>

        <section className="card card-pad col">
          <h2>Notification Preferences</h2>
          {[
            { key: 'messages', label: 'Direct & group messages' },
            { key: 'calls', label: 'Incoming voice & video calls' },
            { key: 'announcements', label: 'Official teacher announcements' },
            { key: 'groups', label: 'Group invitations, requests & posts' },
            { key: 'likesAndComments', label: 'Likes, comments & new followers' },
            { key: 'universityUpdates', label: 'University account & admin updates' },
          ].map((item) => (
            <label key={item.key} className="row" style={{ gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(notifPrefs[item.key])}
                onChange={(e) => setNotifPrefs({ ...notifPrefs, [item.key]: e.target.checked })}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </section>

        <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={saving}>
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <section className="card card-pad col">
        <h2>Manage My Posts</h2>
        <p className="muted">Review or permanently remove posts you have published.</p>
        {myPosts.length === 0 ? (
          <p className="muted">You have not published any posts yet.</p>
        ) : (
          <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.55rem' }}>
            {myPosts.map((p) => (
              <li
                key={p._id}
                className="row-between"
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ minInlineSize: 0 }}>
                  <p className="truncate" style={{ fontWeight: 600 }}>
                    {p.announcementMeta?.title || p.content || 'Image / media post'}
                  </p>
                  <span className="muted" style={{ fontSize: '0.78rem' }}>
                    {formatRelativeTime(p.createdAt)} • {p.likesCount || 0} likes
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setDeleteTarget(p)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad col">
        <h2>Security & Password</h2>
        <form onSubmit={changePassword} className="col">
          <div className="field">
            <label htmlFor="cur-pwd">Current password</label>
            <input id="cur-pwd" type="password" className="input" autoComplete="current-password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="new-pwd">New password (minimum 8 characters)</label>
            <input id="new-pwd" type="password" className="input" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn" style={{ alignSelf: 'flex-start' }}>Update Password</button>
        </form>
      </section>

      <section className="card card-pad row-between">
        <div>
          <strong>Sign out of UNIFY</strong>
          <p className="muted">Signed in as {user?.email}</p>
        </div>
        <button type="button" className="btn btn-danger" onClick={logout}>
          <LogOut size={16} aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </section>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Post?">
        <div className="col" style={{ gap: '1rem' }}>
          <p className="muted">
            Are you sure you want to delete this post? This action cannot be undone.
          </p>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" autoFocus onClick={() => setDeleteTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" disabled={deletingPost} onClick={confirmDeleteMyPost}>
              <Trash2 size={15} aria-hidden="true" />
              <span>{deletingPost ? 'Deleting...' : 'Delete'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
