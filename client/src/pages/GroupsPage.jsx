import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Plus, Search, Users } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';
import { Modal } from '../components/Modal.jsx';

const CATEGORIES = ['Department', 'Course', 'Club', 'Events', 'Placements', 'Projects', 'General'];

export function GroupsPage() {
  const { showToast } = useToast();
  const [groups, setGroups] = useState([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [newCategory, setNewCategory] = useState('Department');
  const [visibility, setVisibility] = useState('public');
  const [coverFile, setCoverFile] = useState(null);
  const [creating, setCreating] = useState(false);

  const loadGroups = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category !== 'all') params.set('category', category);
      if (mineOnly) params.set('mine', 'true');
      const data = await apiRequest(`/api/groups?${params.toString()}`);
      setGroups(data.groups || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGroups();
  }, [category, mineOnly]);

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const fd = new FormData();
      fd.append('name', name);
      fd.append('description', description);
      fd.append('category', newCategory);
      fd.append('visibility', visibility);
      if (coverFile) fd.append('cover', coverFile);

      const data = await apiRequest('/api/groups', { method: 'POST', body: fd, isFormData: true });
      setGroups((prev) => [data.group, ...prev]);
      setCreateOpen(false);
      setName('');
      setDescription('');
      setCoverFile(null);
      showToast('Group created!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (groupId) => {
    try {
      const res = await apiRequest(`/api/groups/${groupId}/join`, { method: 'POST' });
      setGroups((prev) =>
        prev.map((g) =>
          g._id === groupId ? { ...g, membershipStatus: res.status, membersCount: res.membersCount } : g
        )
      );
      showToast(
        res.status === 'active' ? 'Joined group!' : 'Join request sent to group admins',
        { type: 'success' }
      );
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  return (
    <div className="col" style={{ gap: '1.2rem' }}>
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1>University Groups & Communities</h1>
          <p className="muted">Join department channels, clubs, placement prep, and project teams</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
          <Plus size={16} aria-hidden="true" />
          <span>Create Group</span>
        </button>
      </div>

      <search>
        <form
          className="row-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            loadGroups();
          }}
        >
          <label htmlFor="groups-q" className="visually-hidden">Search groups</label>
          <input
            id="groups-q"
            type="search"
            className="input"
            style={{ flex: '1 1 220px' }}
            placeholder="Search groups..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <label htmlFor="groups-cat" className="visually-hidden">Category</label>
          <select
            id="groups-cat"
            className="select"
            style={{ inlineSize: 'auto' }}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            className={`btn ${mineOnly ? 'btn-primary' : ''}`}
            aria-pressed={mineOnly}
            onClick={() => setMineOnly(!mineOnly)}
          >
            My Groups
          </button>
          <button type="submit" className="btn">
            <Search size={16} aria-hidden="true" />
          </button>
        </form>
      </search>

      {loading ? (
        <p className="muted">Loading university groups...</p>
      ) : groups.length === 0 ? (
        <div className="card card-pad">
          <p className="muted">No groups found. Create one for your class, club, or project!</p>
        </div>
      ) : (
        <div className="grid-cards">
          {groups.map((g) => (
            <article key={g._id} className="card card-pad col" style={{ justifyContent: 'space-between' }}>
              <div className="col" style={{ gap: '0.45rem' }}>
                <div className="row-between">
                  <span className="badge badge-brand">{g.category}</span>
                  <span className="row muted" style={{ fontSize: '0.78rem', gap: '0.25rem' }}>
                    {g.visibility === 'private' && <Lock size={13} aria-hidden="true" />}
                    <Users size={13} aria-hidden="true" />
                    {g.membersCount}
                  </span>
                </div>
                <Link to={`/groups/${g._id}`} style={{ color: 'var(--text)', fontWeight: 700, fontSize: '1.04rem' }}>
                  {g.name}
                </Link>
                <p className="muted" style={{ fontSize: '0.85rem' }}>
                  {g.description || 'University community group'}
                </p>
              </div>

              <div className="row-between" style={{ marginTop: '0.5rem' }}>
                <Link to={`/groups/${g._id}`} className="btn btn-sm">
                  Open
                </Link>
                {g.membershipStatus === 'active' ? (
                  <span className="badge">Joined</span>
                ) : g.membershipStatus === 'pending' ? (
                  <span className="badge">Pending</span>
                ) : (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleJoin(g._id)}>
                    {g.membershipStatus === 'invited' ? 'Accept Invite' : g.visibility === 'private' ? 'Request Join' : 'Join'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create University Group">
        <form onSubmit={handleCreateGroup} className="col">
          <div className="field">
            <label htmlFor="grp-name">Group name</label>
            <input id="grp-name" type="text" className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. MCA Students 2026" />
          </div>
          <div className="field">
            <label htmlFor="grp-cat">Category</label>
            <select id="grp-cat" className="select" value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="grp-vis">Visibility</label>
            <select id="grp-vis" className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="public">Public (anyone in university can join)</option>
              <option value="private">Private (admin approval or invite required)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="grp-desc">Description</label>
            <textarea id="grp-desc" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Purpose of this group..." />
          </div>
          <div className="field">
            <label htmlFor="grp-cover">Cover image (optional)</label>
            <input id="grp-cover" type="file" accept="image/*" onChange={(e) => setCoverFile(e.target.files?.[0] || null)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
