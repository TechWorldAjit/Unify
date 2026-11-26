import { useEffect, useState } from 'react';
import { Check, RefreshCw, Shield, Trash2, UserX } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';

export function AdminPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('users'); // 'users' | 'reports' | 'posts' | 'groups' | 'university'
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [reports, setReports] = useState([]);
  const [posts, setPosts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, us, rep, po, gr] = await Promise.all([
        apiRequest('/api/admin/overview'),
        apiRequest('/api/admin/users'),
        apiRequest('/api/admin/reports?status=all'),
        apiRequest('/api/admin/posts'),
        apiRequest('/api/admin/groups'),
      ]);
      setOverview(ov);
      setUsers(us.users || []);
      setReports(rep.reports || []);
      setPosts(po.posts || []);
      setGroups(gr.groups || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleVerify = async (u) => {
    const res = await apiRequest(`/api/admin/users/${u._id}/verify`, {
      method: 'PATCH',
      body: { isVerified: !u.isVerified },
    });
    setUsers((prev) => prev.map((x) => (x._id === u._id ? { ...x, isVerified: res.isVerified } : x)));
    showToast(res.isVerified ? 'Member verified' : 'Verification removed', { type: 'success' });
  };

  const toggleSuspend = async (u) => {
    const res = await apiRequest(`/api/admin/users/${u._id}/suspend`, {
      method: 'PATCH',
      body: { isSuspended: !u.isSuspended },
    });
    setUsers((prev) => prev.map((x) => (x._id === u._id ? { ...x, isSuspended: res.isSuspended } : x)));
    showToast(res.isSuspended ? 'Account suspended' : 'Account reinstated', { type: 'info' });
  };

  const resolveReport = async (r, removeTarget) => {
    await apiRequest(`/api/admin/reports/${r._id}`, {
      method: 'PATCH',
      body: { status: removeTarget ? 'resolved' : 'dismissed', removeTarget },
    });
    showToast(removeTarget ? 'Content removed & report resolved' : 'Report dismissed', { type: 'success' });
    loadAll();
  };

  const deletePost = async (id) => {
    await apiRequest(`/api/admin/posts/${id}`, { method: 'DELETE' });
    setPosts((prev) => prev.filter((p) => p._id !== id));
    showToast('Post removed', { type: 'success' });
  };

  const toggleArchiveGroup = async (g) => {
    const res = await apiRequest(`/api/admin/groups/${g._id}/archive`, { method: 'PATCH' });
    setGroups((prev) => prev.map((x) => (x._id === g._id ? { ...x, isArchived: res.isArchived } : x)));
  };

  const regenerateInvite = async () => {
    const res = await apiRequest('/api/admin/university', {
      method: 'PUT',
      body: { regenerateInviteCode: true },
    });
    setOverview((prev) => ({ ...prev, university: res.university }));
    showToast('New campus invite code generated', { type: 'success' });
  };

  if (loading && !overview) return <p className="muted">Loading university administration...</p>;

  const stats = overview?.stats || {};

  return (
    <div className="col" style={{ gap: '1.25rem' }}>
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1>University Administration</h1>
          <p className="muted">{overview?.university?.name}</p>
        </div>
        <span className="badge badge-brand">
          <Shield size={14} aria-hidden="true" />
          Invite Code: <strong>{overview?.university?.inviteCode}</strong>
        </span>
      </div>

      <div className="grid-cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        {[
          { label: 'Members', val: stats.totalUsers || 0 },
          { label: 'Unverified', val: stats.pendingVerifications || 0 },
          { label: 'Posts', val: stats.totalPosts || 0 },
          { label: 'Groups', val: stats.totalGroups || 0 },
          { label: 'Pending Reports', val: stats.pendingReports || 0 },
        ].map((s) => (
          <div key={s.label} className="card card-pad">
            <div style={{ fontSize: '1.45rem', fontWeight: 800 }}>{s.val}</div>
            <div className="muted" style={{ fontSize: '0.8rem' }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div className="tabs" role="tablist" aria-label="Admin sections">
        {[
          { id: 'users', label: `Members (${users.length})` },
          { id: 'reports', label: `Reports (${reports.length})` },
          { id: 'posts', label: `Posts (${posts.length})` },
          { id: 'groups', label: `Groups (${groups.length})` },
          { id: 'university', label: 'University Settings' },
        ].map((t) => (
          <button key={t.id} type="button" role="tab" className="tab-btn" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'users' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Department</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u._id}>
                  <td>
                    <strong>{u.fullName}</strong>
                    <div className="muted" style={{ fontSize: '0.78rem' }}>{u.email}</div>
                  </td>
                  <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
                  <td>{u.department}</td>
                  <td>
                    {u.isSuspended ? (
                      <span className="badge badge-danger">Suspended</span>
                    ) : u.isVerified ? (
                      <span className="badge badge-brand">Verified</span>
                    ) : (
                      <span className="badge">Pending</span>
                    )}
                  </td>
                  <td>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <button type="button" className="btn btn-sm" onClick={() => toggleVerify(u)}>
                        <Check size={14} aria-hidden="true" />
                        <span>{u.isVerified ? 'Unverify' : 'Verify'}</span>
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => toggleSuspend(u)}>
                        <UserX size={14} aria-hidden="true" />
                        <span>{u.isSuspended ? 'Unsuspend' : 'Suspend'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reports' && (
        <div className="col">
          {reports.length === 0 ? (
            <p className="muted">No reports filed.</p>
          ) : (
            reports.map((r) => (
              <article key={r._id} className="card card-pad row-between" style={{ flexWrap: 'wrap' }}>
                <div>
                  <div className="row-wrap">
                    <span className="badge badge-danger" style={{ textTransform: 'capitalize' }}>{r.targetType}</span>
                    <span className="badge" style={{ textTransform: 'capitalize' }}>{r.status}</span>
                    <strong>{r.reason}</strong>
                  </div>
                  <p style={{ marginTop: '0.3rem' }}>{r.targetPreview}</p>
                  <p className="muted" style={{ fontSize: '0.78rem' }}>
                    Reported by {r.reporter?.fullName} {r.details ? `• "${r.details}"` : ''}
                  </p>
                </div>
                {r.status === 'pending' && (
                  <div className="row">
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => resolveReport(r, true)}>
                      Remove Content
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => resolveReport(r, false)}>
                      Dismiss
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {tab === 'posts' && (
        <div className="col">
          {posts.map((p) => (
            <div key={p._id} className="card card-pad row-between">
              <div style={{ minInlineSize: 0 }}>
                <strong>{p.author?.fullName}</strong>{' '}
                <span className="badge" style={{ textTransform: 'capitalize' }}>{p.postType}</span>
                <p className="muted truncate">{p.announcementMeta?.title || p.content || '[Media]'}</p>
              </div>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => deletePost(p._id)}>
                <Trash2 size={14} aria-hidden="true" /> Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'groups' && (
        <div className="col">
          {groups.map((g) => (
            <div key={g._id} className="card card-pad row-between">
              <div>
                <strong>{g.name}</strong> <span className="badge">{g.category}</span>
                <p className="muted">{g.membersCount} members • {g.visibility}</p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => toggleArchiveGroup(g)}>
                {g.isArchived ? 'Restore' : 'Archive'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'university' && (
        <section className="card card-pad col" style={{ maxInlineSize: 520 }}>
          <h2>Campus Invite Code</h2>
          <p className="muted">
            Students and teachers entering this code during registration are verified automatically for {overview?.university?.name}.
          </p>
          <div className="row">
            <code style={{ fontSize: '1.1rem', fontWeight: 700, padding: '0.45rem 0.85rem', background: 'var(--surface-subtle)', borderRadius: 'var(--radius-sm)' }}>
              {overview?.university?.inviteCode}
            </code>
            <button type="button" className="btn" onClick={regenerateInvite}>
              <RefreshCw size={15} aria-hidden="true" />
              <span>Regenerate</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
