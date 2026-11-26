import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, CheckCircle2, Copy, FileText, HelpCircle, PenTool, Send, Sparkles, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';
import { onImeSafeEnter } from '../utils/ime.js';

const TOOLS = [
  { id: 'study_assistant', label: 'Study Assistant', icon: BookOpen },
  { id: 'summarizer', label: 'Notes Summarizer', icon: FileText },
  { id: 'quiz_generator', label: 'Quiz Generator', icon: HelpCircle },
  { id: 'writing_assistant', label: 'Writing Assistant', icon: PenTool },
  { id: 'chat', label: 'AI Chat', icon: Sparkles },
];

export function AIAssistantPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'study_assistant';
  const initialResourceId = searchParams.get('resourceId') || '';

  const [tool, setTool] = useState(TOOLS.some((t) => t.id === initialTab) ? initialTab : 'study_assistant');
  const [history, setHistory] = useState([]);
  const [resources, setResources] = useState([]);
  const [selectedResourceId, setSelectedResourceId] = useState(initialResourceId);

  // Chat & Study assistant
  const [convId, setConvId] = useState('');
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [subject, setSubject] = useState('');

  // Summarizer
  const [sumText, setSumText] = useState('');
  const [sumFile, setSumFile] = useState(null);
  const [summaryOut, setSummaryOut] = useState('');

  // Quiz
  const [quizText, setQuizText] = useState('');
  const [quizFile, setQuizFile] = useState(null);
  const [quizCount, setQuizCount] = useState(5);
  const [quizDifficulty, setQuizDifficulty] = useState('medium');
  const [quizData, setQuizData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // Writing assistant
  const [writeText, setWriteText] = useState('');
  const [writeTask, setWriteTask] = useState('improve_clarity');
  const [writeInstructions, setWriteInstructions] = useState('');
  const [writeOut, setWriteOut] = useState('');

  const [busy, setBusy] = useState(false);

  const loadHistory = async () => {
    try {
      const [histRes, resList] = await Promise.all([
        apiRequest('/api/ai/conversations'),
        apiRequest('/api/resources?limit=30'),
      ]);
      setHistory(histRes.conversations || []);
      setResources(resList.resources || []);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const openHistoryItem = async (item) => {
    try {
      const data = await apiRequest(`/api/ai/conversations/${item._id}`);
      const c = data.conversation;
      setTool(c.mode);
      if (c.mode === 'chat' || c.mode === 'study_assistant') {
        setConvId(c._id);
        setMessages(c.messages || []);
      } else if (c.mode === 'summarizer') {
        const last = [...(c.messages || [])].reverse().find((m) => m.role === 'model');
        setSummaryOut(last?.content || '');
      } else if (c.mode === 'quiz_generator') {
        const last = [...(c.messages || [])].reverse().find((m) => m.role === 'model');
        if (last?.metadata?.quiz) {
          setQuizData(last.metadata.quiz);
          setAnswers({});
          setQuizSubmitted(false);
        }
      } else if (c.mode === 'writing_assistant') {
        const last = [...(c.messages || [])].reverse().find((m) => m.role === 'model');
        setWriteOut(last?.content || '');
      }
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const deleteHistory = async (id) => {
    try {
      await apiRequest(`/api/ai/conversations/${id}`, { method: 'DELETE' });
      setHistory((prev) => prev.filter((h) => h._id !== id));
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const handleChatSubmit = async (e) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || busy) return;
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setPrompt('');
    setBusy(true);
    try {
      const res = await apiRequest('/api/ai/chat', {
        method: 'POST',
        body: {
          prompt: trimmed,
          mode: tool === 'study_assistant' ? 'study_assistant' : 'chat',
          subject,
          conversationId: convId,
        },
      });
      setConvId(res.conversationId);
      setMessages((prev) => [...prev, { role: 'model', content: res.reply }]);
      loadHistory();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleSummarize = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      if (sumText.trim()) fd.append('text', sumText.trim());
      if (selectedResourceId) fd.append('resourceId', selectedResourceId);
      if (sumFile) fd.append('file', sumFile);
      const res = await apiRequest('/api/ai/summarize', { method: 'POST', body: fd, isFormData: true });
      setSummaryOut(res.summary);
      loadHistory();
      showToast('Summary generated!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateQuiz = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const fd = new FormData();
      if (quizText.trim()) fd.append('text', quizText.trim());
      if (selectedResourceId) fd.append('resourceId', selectedResourceId);
      if (quizFile) fd.append('file', quizFile);
      fd.append('count', String(quizCount));
      fd.append('difficulty', quizDifficulty);
      const res = await apiRequest('/api/ai/quiz', { method: 'POST', body: fd, isFormData: true });
      setQuizData(res.quiz);
      setAnswers({});
      setQuizSubmitted(false);
      loadHistory();
      showToast('Interactive quiz ready!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleWriting = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest('/api/ai/writing', {
        method: 'POST',
        body: { text: writeText, task: writeTask, instructions: writeInstructions },
      });
      setWriteOut(res.result);
      loadHistory();
      showToast('Writing improved!', { type: 'success' });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (val) => {
    try {
      await navigator.clipboard.writeText(val);
      showToast('Copied to clipboard', { type: 'success' });
    } catch {
      showToast('Could not copy automatically', { type: 'error' });
    }
  };

  const score =
    quizData && quizSubmitted
      ? quizData.questions.reduce((acc, q, idx) => acc + (answers[idx] === q.correctIndex ? 1 : 0), 0)
      : 0;

  return (
    <div className="col" style={{ gap: '1.15rem' }}>
      <div>
        <h1>AI Study & Productivity Studio</h1>
        <p className="muted">Powered securely by Google Gemini API</p>
      </div>

      <div className="tabs" role="tablist" aria-label="AI tools">
        {TOOLS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="tab-btn row"
              aria-selected={tool === t.id}
              onClick={() => {
                setTool(t.id);
                if (t.id === 'chat' || t.id === 'study_assistant') {
                  setConvId('');
                  setMessages([]);
                }
              }}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 260px', gap: '1.25rem', alignItems: 'start' }}>
        {/* Main AI Workspace */}
        <section className="card card-pad col" style={{ minInlineSize: 0 }}>
          {(tool === 'study_assistant' || tool === 'chat') && (
            <>
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <h2>{tool === 'study_assistant' ? 'AI Study Assistant' : 'AI Chat Assistant'}</h2>
                {tool === 'study_assistant' && (
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <label htmlFor="ai-subject" className="visually-hidden">Subject context</label>
                    <input
                      id="ai-subject"
                      type="text"
                      className="input"
                      style={{ minBlockSize: 36, maxInlineSize: 220 }}
                      placeholder="Subject (e.g. DBMS, OS)"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div
                className="col"
                style={{
                  minBlockSize: 300,
                  maxBlockSize: '52dvh',
                  overflowY: 'auto',
                  padding: '0.85rem',
                  background: 'var(--bg)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border)',
                }}
              >
                {messages.length === 0 ? (
                  <p className="muted">
                    {tool === 'study_assistant'
                      ? 'Ask any academic concept, algorithm walkthrough, math derivation, or exam question.'
                      : 'Start a conversation with UNIFY AI.'}
                  </p>
                ) : (
                  messages.map((m, i) => (
                    <div
                      key={i}
                      className={m.role === 'user' ? 'bubble-me' : 'bubble-them'}
                      style={{ padding: '0.65rem 0.9rem', maxInlineSize: '86%', whiteSpace: 'pre-wrap' }}
                    >
                      {m.content}
                    </div>
                  ))
                )}
                {busy && <p className="muted">Generating response...</p>}
              </div>

              <form onSubmit={handleChatSubmit} className="row">
                <label htmlFor="ai-prompt" className="visually-hidden">Ask Gemini AI</label>
                <textarea
                  id="ai-prompt"
                  rows={2}
                  className="textarea"
                  style={{ minBlockSize: 48 }}
                  placeholder="Ask a question..."
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => onImeSafeEnter(e, handleChatSubmit)}
                />
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  <Send size={16} aria-hidden="true" />
                  <span>Ask</span>
                </button>
              </form>
            </>
          )}

          {tool === 'summarizer' && (
            <form onSubmit={handleSummarize} className="col">
              <h2>AI Notes Summarizer</h2>
              <div className="field">
                <label htmlFor="sum-res">Choose a campus resource (optional)</label>
                <select id="sum-res" className="select" value={selectedResourceId} onChange={(e) => setSelectedResourceId(e.target.value)}>
                  <option value="">-- Paste notes or upload a file instead --</option>
                  {resources.map((r) => (
                    <option key={r._id} value={r._id}>{r.title} ({r.subject})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="sum-file">Upload notes file (PDF, TXT, MD, or Image)</label>
                <input id="sum-file" type="file" accept=".pdf,.txt,.md,image/*" onChange={(e) => setSumFile(e.target.files?.[0] || null)} />
              </div>
              <div className="field">
                <label htmlFor="sum-text">Or paste lecture notes</label>
                <textarea id="sum-text" className="textarea" value={sumText} onChange={(e) => setSumText(e.target.value)} placeholder="Paste your notes or syllabus topics..." />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <Sparkles size={16} aria-hidden="true" />
                <span>{busy ? 'Summarizing...' : 'Generate Summary'}</span>
              </button>

              {summaryOut && (
                <div className="card card-pad col" style={{ background: 'var(--bg)' }}>
                  <div className="row-between">
                    <strong>Summary</strong>
                    <button type="button" className="btn btn-sm" onClick={() => copyText(summaryOut)}>
                      <Copy size={14} aria-hidden="true" /> Copy
                    </button>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{summaryOut}</div>
                </div>
              )}
            </form>
          )}

          {tool === 'quiz_generator' && (
            <div className="col">
              <form onSubmit={handleGenerateQuiz} className="col">
                <h2>AI Quiz Generator</h2>
                <div className="field">
                  <label htmlFor="quiz-res">Select campus resource (optional)</label>
                  <select id="quiz-res" className="select" value={selectedResourceId} onChange={(e) => setSelectedResourceId(e.target.value)}>
                    <option value="">-- Paste material or upload a file --</option>
                    {resources.map((r) => (
                      <option key={r._id} value={r._id}>{r.title} ({r.subject})</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div className="field">
                    <label htmlFor="quiz-count">Number of questions</label>
                    <input id="quiz-count" type="number" min={3} max={15} className="input" value={quizCount} onChange={(e) => setQuizCount(Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label htmlFor="quiz-diff">Difficulty</label>
                    <select id="quiz-diff" className="select" value={quizDifficulty} onChange={(e) => setQuizDifficulty(e.target.value)}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="quiz-file">Upload study file (PDF, TXT, Image)</label>
                  <input id="quiz-file" type="file" accept=".pdf,.txt,.md,image/*" onChange={(e) => setQuizFile(e.target.files?.[0] || null)} />
                </div>
                <div className="field">
                  <label htmlFor="quiz-text">Or paste study material</label>
                  <textarea id="quiz-text" className="textarea" value={quizText} onChange={(e) => setQuizText(e.target.value)} placeholder="Paste definitions, concepts, or notes..." />
                </div>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  <HelpCircle size={16} aria-hidden="true" />
                  <span>{busy ? 'Generating Quiz...' : 'Generate Practice Quiz'}</span>
                </button>
              </form>

              {quizData && (
                <div className="col" style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                  <div className="row-between">
                    <h3>{quizData.title || 'Practice Quiz'}</h3>
                    {quizSubmitted && (
                      <span className="badge badge-brand">
                        Score: {score} / {quizData.questions.length}
                      </span>
                    )}
                  </div>
                  {quizData.questions.map((q, qIdx) => (
                    <fieldset key={qIdx} className="card card-pad col" style={{ gap: '0.45rem' }}>
                      <legend style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
                        {qIdx + 1}. {q.question}
                      </legend>
                      {q.options.map((opt, optIdx) => {
                        const isPicked = answers[qIdx] === optIdx;
                        const isCorrect = q.correctIndex === optIdx;
                        return (
                          <label key={optIdx} className="row" style={{ gap: '0.5rem', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name={`quiz-q-${qIdx}`}
                              checked={isPicked}
                              disabled={quizSubmitted}
                              onChange={() => setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))}
                            />
                            <span>{opt}</span>
                            {quizSubmitted && isCorrect && (
                              <CheckCircle2 size={15} style={{ color: 'var(--success)' }} aria-label="Correct answer" />
                            )}
                          </label>
                        );
                      })}
                      {quizSubmitted && q.explanation && (
                        <p className="muted" style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
                          <strong>Explanation:</strong> {q.explanation}
                        </p>
                      )}
                    </fieldset>
                  ))}
                  {!quizSubmitted && (
                    <button type="button" className="btn btn-primary" onClick={() => setQuizSubmitted(true)}>
                      Check Answers
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {tool === 'writing_assistant' && (
            <form onSubmit={handleWriting} className="col">
              <h2>AI Writing Assistant</h2>
              <div className="field">
                <label htmlFor="write-task">Writing Goal</label>
                <select id="write-task" className="select" value={writeTask} onChange={(e) => setWriteTask(e.target.value)}>
                  <option value="improve_clarity">Improve Clarity & Flow</option>
                  <option value="academic_tone">Academic Assignment Tone</option>
                  <option value="grammar_fix">Fix Grammar & Spelling</option>
                  <option value="concise">Make Concise</option>
                  <option value="expand_outline">Expand Outline into Paragraphs</option>
                  <option value="email_professor">Draft Email to Professor</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="write-text">Your draft</label>
                <textarea id="write-text" className="textarea" required value={writeText} onChange={(e) => setWriteText(e.target.value)} placeholder="Paste your assignment paragraph, announcement, or email draft..." />
              </div>
              <div className="field">
                <label htmlFor="write-inst">Extra instructions (optional)</label>
                <input id="write-inst" type="text" className="input" value={writeInstructions} onChange={(e) => setWriteInstructions(e.target.value)} placeholder="e.g. Keep under 150 words" />
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <PenTool size={16} aria-hidden="true" />
                <span>{busy ? 'Refining...' : 'Improve Writing'}</span>
              </button>

              {writeOut && (
                <div className="card card-pad col" style={{ background: 'var(--bg)' }}>
                  <div className="row-between">
                    <strong>Improved Version</strong>
                    <button type="button" className="btn btn-sm" onClick={() => copyText(writeOut)}>
                      <Copy size={14} aria-hidden="true" /> Copy
                    </button>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{writeOut}</div>
                </div>
              )}
            </form>
          )}
        </section>

        {/* History Sidebar */}
        <aside className="card card-pad col">
          <h2 style={{ fontSize: '0.98rem' }}>Recent AI Sessions</h2>
          {history.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.84rem' }}>Your Gemini AI sessions will appear here.</p>
          ) : (
            <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: '0.45rem' }}>
              {history.map((h) => (
                <li key={h._id} className="row-between" style={{ gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ flex: 1, justifyContent: 'flex-start', overflow: 'hidden' }}
                    onClick={() => openHistoryItem(h)}
                  >
                    <span className="truncate">{h.title}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete AI session"
                    onClick={() => deleteHistory(h._id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
