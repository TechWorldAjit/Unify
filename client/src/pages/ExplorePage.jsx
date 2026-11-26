import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { PostCard } from '../components/PostCard.jsx';

export function ExplorePage() {
  const { showToast } = useToast();
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [data, setData] = useState({ posts: [], suggestedUsers: [], groups: [], departments: [] });
  const [followingMap, setFollowingMap] = useState({});
  const [loading, setLoading] = useState(true);

  const fetchExplore = async (q = query, dept = department) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (dept !== 'all') params.set('department', dept);
      const res = await apiRequest(`/api/posts/explore?${params.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExplore('', department);
  }, [department]);

  const toggleFollow = async (targetId) => {
    try {
      const res = await apiRequest(`/api/users/${targetId}/follow`, { method: 'POST' });
      setFollowingMap((prev) => ({ ...prev, [targetId]: res.isFollowing }));
      showToast(res.isFollowing ? 'Connected!' : 'Unfollowed', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  return (
    <div className="col" style={{ gap: '1.35rem' }}>
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1>Explore Campus</h1>
          <p className="muted">Discover peers, faculty, active groups, and trending discussions</p>
        </div>
      </div>

      <search>
        <form
          className="row-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            fetchExplore(query, department);
          }}
        >
          <label htmlFor="explore-q" className="visually-hidden">
            Search people, posts, and groups
          </label>
          <input
            id="explore-q"
            type="search"
            className="input"
            style={{ flex: '1 1 240px' }}
            placeholder="Search students, teachers, departments, topics..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label htmlFor="explore-dept" className="visually-hidden">
            Filter by department
          </label>
          <select
            id="explore-dept"
            className="select"
            style={{ inlineSize: 'auto', minInlineSize: 180 }}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="all">All Departments</option>
            {(data.departments || []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary">
            <Search size={16} aria-hidden="true" />
            <span>Search</span>
          </button>
        </form>
      </search>

      <section className="col">
        <h2>People to Connect With</h2>
        {loading ? (
          <p className="muted">Loading campus directory...</p>
        ) : data.suggestedUsers.length === 0 ? (
          <p className="muted">No additional members matching your filter.</p>
        ) : (
          <div className="grid-cards">
            {data.suggestedUsers.map((person) => {
              const isFollowing = Boolean(followingMap[person._id]);
              return (
                <article key={person._id} className="card card-pad col" style={{ justifyContent: 'space-between' }}>
                  <div className="row">
                    <Avatar user={person} size={46} />
                    <div style={{ minInlineSize: 0 }}>
                      <Link to={`/profile/${person._id}`} style={{ fontWeight: 700, color: 'var(--text)' }}>
                        {person.fullName}
                      </Link>
                      <div className="row-wrap" style={{ gap: '0.3rem', marginTop: '0.15rem' }}>
                        <span className={`badge ${person.role === 'teacher' ? 'badge-teacher' : ''}`} style={{ textTransform: 'capitalize' }}>
                          {person.role}
                        </span>
                        <span className="muted" style={{ fontSize: '0.78rem' }}>{person.department}</span>
                      </div>
                      <p className="muted truncate" style={{ fontSize: '0.8rem' }}>
                        {person.courseOrDesignation}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${isFollowing ? '' : 'btn-primary'}`}
                    onClick={() => toggleFollow(person._id)}
                  >
                    {isFollowing ? <UserCheck size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}
                    <span>{isFollowing ? 'Connected' : 'Connect'}</span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {data.groups.length > 0 && (
        <section className="col">
          <div className="row-between">
            <h2>Active Campus Groups</h2>
            <Link to="/groups">View all groups →</Link>
          </div>
          <div className="grid-cards">
            {data.groups.map((g) => (
              <Link key={g._id} to={`/groups/${g._id}`} className="card card-pad col" style={{ color: 'var(--text)' }}>
                <div className="row-between">
                  <span className="badge badge-brand">{g.category}</span>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    <Users size={13} aria-hidden="true" style={{ display: 'inline', verticalAlign: 'middle' }} />{' '}
                    {g.membersCount}
                  </span>
                </div>
                <h3 style={{ marginTop: '0.2rem' }}>{g.name}</h3>
                <p className="muted" style={{ fontSize: '0.84rem' }}>
                  {g.description || 'University community group'}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="col">
        <h2>Trending Discussions</h2>
        {data.posts.length === 0 ? (
          <p className="muted">No matching posts yet.</p>
        ) : (
          <div className="col" style={{ maxInlineSize: 680 }}>
            {data.posts.map((post) => (
              <PostCard
                key={post._id}
                post={post}
                onUpdate={(updated) =>
                  setData((prev) => ({
                    ...prev,
                    posts: prev.posts.map((p) => (p._id === updated._id ? updated : p)),
                  }))
                }
                onDelete={(id) =>
                  setData((prev) => ({ ...prev, posts: prev.posts.filter((p) => p._id !== id) }))
                }
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
