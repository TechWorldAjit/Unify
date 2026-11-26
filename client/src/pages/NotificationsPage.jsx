import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useSocket } from '../context/SocketContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { formatRelativeTime } from '../utils/ime.js';

export function NotificationsPage() {
  const { setUnreadNotifications } = useSocket();
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/api/notifications?unreadOnly=${unreadOnly}`);
      setItems(data.notifications || []);
      setUnreadNotifications(data.unreadCount || 0);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [unreadOnly]);

  const markRead = async (id) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setItems((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadNotifications((c) => Math.max(0, c - 1));
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotifications(0);
    showToast('All notifications marked as read', { type: 'success' });
  };

  const remove = async (id) => {
    await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
    setItems((prev) => prev.filter((n) => n._id !== id));
  };

  return (
    <div className="col" style={{ maxInlineSize: 720, gap: '1.1rem' }}>
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1>Notifications</h1>
          <p className="muted">Stay updated on messages, announcements, groups, and activity</p>
        </div>
        <div className="row">
          <button
            type="button"
            className={`btn btn-sm ${unreadOnly ? 'btn-primary' : ''}`}
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly(!unreadOnly)}
          >
            Unread Only
          </button>
          <button type="button" className="btn btn-sm" onClick={markAllRead}>
            <CheckCheck size={15} aria-hidden="true" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      {loading ? (
        <p className="muted">Loading notifications...</p>
      ) : items.length === 0 ? (
        <div className="card card-pad row" style={{ gap: '0.7rem' }}>
          <Bell size={18} aria-hidden="true" />
          <p className="muted">You are all caught up.</p>
        </div>
      ) : (
        <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.6rem' }}>
          {items.map((n) => (
            <li
              key={n._id}
              className="card card-pad row-between"
              style={{
                borderInlineStart: n.isRead ? undefined : '4px solid var(--brand)',
                background: n.isRead ? 'var(--surface)' : 'var(--brand-soft)',
              }}
            >
              <Link
                to={n.link || '/'}
                onClick={() => !n.isRead && markRead(n._id)}
                className="row"
                style={{ flex: 1, color: 'var(--text)', minInlineSize: 0 }}
              >
                <Avatar user={n.actor || { fullName: 'UNIFY' }} size={40} />
                <div style={{ minInlineSize: 0 }}>
                  <strong style={{ fontSize: '0.92rem' }}>{n.title}</strong>
                  {n.body && <p className="muted truncate">{n.body}</p>}
                  <span className="muted" style={{ fontSize: '0.76rem' }}>{formatRelativeTime(n.createdAt)}</span>
                </div>
              </Link>
              <button
                type="button"
                className="icon-btn"
                aria-label="Delete notification"
                onClick={() => remove(n._id)}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
