import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bookmark, Download, FileText, Heart, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { formatBytes, formatRelativeTime } from '../utils/ime.js';

const CATEGORIES = [
  { value: 'notes', label: 'Class Notes' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'study_material', label: 'Study Material' },
  { value: 'presentation', label: 'Presentation' },
  { value: 'paper', label: 'Question Paper' },
];

export function ResourcesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialGroupId = searchParams.get('groupId') || '';

  const [resources, setResources] = useState([]);
  const [facets, setFacets] = useState({ departments: [], courses: [], semesters: [] });
  const [q, setQ] = useState('');
  const [department, setDepartment] = useState('all');
  const [semester, setSemester] = useState('all');
  const [category, setCategory] = useState('all');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [resCategory, setResCategory] = useState('notes');
  const [resDept, setResDept] = useState(user?.department || 'MCA');
  const [resCourse, setResCourse] = useState(user?.courseOrDesignation || 'MCA');
  const [resSubject, setResSubject] = useState('');
  const [resSemester, setResSemester] = useState('Semester 1');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const loadResources = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (department !== 'all') params.set('department', department);
      if (semester !== 'all') params.set('semester', semester);
      if (category !== 'all') params.set('category', category);
      if (bookmarkedOnly) params.set('bookmarked', 'true');
      if (initialGroupId) params.set('groupId', initialGroupId);

      const data = await apiRequest(`/api/resources?${params.toString()}`);
      setResources(data.resources || []);
      setFacets(data.facets || { departments: [], courses: [], semesters: [] });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResources();
  }, [department, semester, category, bookmarkedOnly, initialGroupId]);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return showToast('Please choose a file to upload', { type: 'error' });
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('title', title);
      fd.append('description', description);
      fd.append('category', resCategory);
      fd.append('department', resDept);
      fd.append('course', resCourse);
      fd.append('subject', resSubject);
      fd.append('semester', resSemester);
      if (initialGroupId) fd.append('groupId', initialGroupId);
      fd.append('file', file);

      const data = await apiRequest('/api/resources', { method: 'POST', body: fd, isFormData: true });
      setResources((prev) => [data.resource, ...prev]);
      setUploadOpen(false);
      setTitle('');
      setDescription('');
      setResSubject('');
      setFile(null);
      showToast('Resource uploaded!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const toggleLike = async (id) => {
    try {
      const res = await apiRequest(`/api/resources/${id}/like`, { method: 'POST' });
      setResources((prev) =>
        prev.map((r) => (r._id === id ? { ...r, isLiked: res.isLiked, likesCount: res.likesCount } : r))
      );
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const toggleBookmark = async (id) => {
    try {
      const res = await apiRequest(`/api/resources/${id}/bookmark`, { method: 'POST' });
      setResources((prev) => prev.map((r) => (r._id === id ? { ...r, isBookmarked: res.isBookmarked } : r)));
      showToast(res.isBookmarked ? 'Bookmarked' : 'Removed bookmark', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleDownload = async (resItem) => {
    try {
      const res = await apiRequest(`/api/resources/${resItem._id}/download`, { method: 'POST' });
      setResources((prev) =>
        prev.map((r) => (r._id === resItem._id ? { ...r, downloadsCount: res.downloadsCount } : r))
      );
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleDelete = async (id) => {
    try {
      await apiRequest(`/api/resources/${id}`, { method: 'DELETE' });
      setResources((prev) => prev.filter((r) => r._id !== id));
      showToast('Resource removed', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  return (
    <div className="col" style={{ gap: '1.2rem' }}>
      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <div>
          <h1>Notes & Academic Resources</h1>
          <p className="muted">Share and discover class notes, PDFs, slides, and assignments</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setUploadOpen(true)}>
          <Plus size={16} aria-hidden="true" />
          <span>Upload Resource</span>
        </button>
      </div>

      <search>
        <form
          className="row-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            loadResources();
          }}
        >
          <label htmlFor="res-q" className="visually-hidden">Search resources</label>
          <input
            id="res-q"
            type="search"
            className="input"
            style={{ flex: '1 1 220px' }}
            placeholder="Search by title, subject, course..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select className="select" style={{ inlineSize: 'auto' }} aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Types</option>
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
          <select className="select" style={{ inlineSize: 'auto' }} aria-label="Filter by department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="all">All Departments</option>
            {(facets.departments || []).map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <select className="select" style={{ inlineSize: 'auto' }} aria-label="Filter by semester" value={semester} onChange={(e) => setSemester(e.target.value)}>
            <option value="all">All Semesters</option>
            {(facets.semesters || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="button" className={`btn ${bookmarkedOnly ? 'btn-primary' : ''}`} aria-pressed={bookmarkedOnly} onClick={() => setBookmarkedOnly(!bookmarkedOnly)}>
            <Bookmark size={15} aria-hidden="true" />
            <span>Bookmarked</span>
          </button>
          <button type="submit" className="btn" aria-label="Search resources">
            <Search size={16} aria-hidden="true" />
          </button>
        </form>
      </search>

      {loading ? (
        <p className="muted">Loading academic resources...</p>
      ) : resources.length === 0 ? (
        <div className="card card-pad">
          <p className="muted">No resources match your filters yet. Upload the first notes for your class!</p>
        </div>
      ) : (
        <div className="grid-cards">
          {resources.map((r) => {
            const canDelete =
              String(r.uploader?._id) === String(user?._id) ||
              user?.role === 'admin' ||
              user?.isUniversityAdmin;
            return (
              <article key={r._id} className="card card-pad col" style={{ justifyContent: 'space-between' }}>
                <div className="col" style={{ gap: '0.45rem' }}>
                  <div className="row-between">
                    <span className="badge badge-brand">{r.subject}</span>
                    <span className="badge" style={{ textTransform: 'capitalize' }}>
                      {r.category.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '1.05rem' }}>{r.title}</h2>
                  {r.description && <p className="muted" style={{ fontSize: '0.84rem' }}>{r.description}</p>}
                  <p className="muted" style={{ fontSize: '0.78rem' }}>
                    {r.department} • {r.course} • {r.semester}
                  </p>
                  <div className="row muted" style={{ fontSize: '0.78rem', gap: '0.4rem' }}>
                    <FileText size={14} aria-hidden="true" />
                    <span className="truncate">{r.file?.originalName}</span>
                    {r.file?.bytes ? <span>({formatBytes(r.file.bytes)})</span> : null}
                  </div>
                  <p className="muted" style={{ fontSize: '0.76rem' }}>
                    Shared by {r.uploader?.fullName} • {formatRelativeTime(r.createdAt)}
                  </p>
                </div>

                <div className="col" style={{ gap: '0.5rem', borderTop: '1px solid var(--border)', paddingTop: '0.65rem' }}>
                  <div className="row-between">
                    <div className="row" style={{ gap: '0.25rem' }}>
                      <button type="button" className="btn btn-ghost btn-sm" aria-pressed={r.isLiked} onClick={() => toggleLike(r._id)}>
                        <Heart size={15} fill={r.isLiked ? 'currentColor' : 'none'} aria-hidden="true" />
                        <span>{r.likesCount || 0}</span>
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" aria-pressed={r.isBookmarked} onClick={() => toggleBookmark(r._id)}>
                        <Bookmark size={15} fill={r.isBookmarked ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      {canDelete && (
                        <button type="button" className="icon-btn" aria-label="Delete resource" onClick={() => handleDelete(r._id)}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => handleDownload(r)}>
                      <Download size={14} aria-hidden="true" />
                      <span>Download ({r.downloadsCount || 0})</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate(`/ai?resourceId=${r._id}&tab=summarizer`)}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Summarize / Quiz with Gemini AI</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Share Academic Resource">
        <form onSubmit={handleUpload} className="col">
          <div className="field">
            <label htmlFor="res-title">Title</label>
            <input id="res-title" type="text" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Unit 3: Database Normalization Notes" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="field">
              <label htmlFor="res-cat">Category</label>
              <select id="res-cat" className="select" value={resCategory} onChange={(e) => setResCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="res-sem">Semester</label>
              <input id="res-sem" type="text" className="input" required value={resSemester} onChange={(e) => setResSemester(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div className="field">
              <label htmlFor="res-dept">Department</label>
              <input id="res-dept" type="text" className="input" required value={resDept} onChange={(e) => setResDept(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="res-course">Course</label>
              <input id="res-course" type="text" className="input" required value={resCourse} onChange={(e) => setResCourse(e.target.value)} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="res-subject">Subject</label>
            <input id="res-subject" type="text" className="input" required value={resSubject} onChange={(e) => setResSubject(e.target.value)} placeholder="e.g. Data Structures & Algorithms" />
          </div>
          <div className="field">
            <label htmlFor="res-desc">Description</label>
            <textarea id="res-desc" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="res-file">Document (PDF, PPTX, DOCX, TXT, Image)</label>
            <input id="res-file" type="file" required onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => setUploadOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={uploading}>
              {uploading ? 'Uploading...' : 'Share Resource'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
