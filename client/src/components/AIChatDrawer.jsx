import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Send, Sparkles } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useToast } from '../context/ToastContext.jsx';
import { onImeSafeEnter } from '../utils/ime.js';
import { Modal } from './Modal.jsx';

export function AIChatDrawer({ open, onClose }) {
  const { showToast } = useToast();
  const [messages, setMessages] = useState([
    {
      role: 'model',
      content: 'Hi! I am UNIFY AI Assistant powered by Gemini. Ask any campus, coursework, or study question.',
    },
  ]);
  const [conversationId, setConversationId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);

  const sendPrompt = async (e) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setPrompt('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/ai/chat', {
        method: 'POST',
        body: { prompt: trimmed, mode: 'chat', conversationId },
      });
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, { role: 'model', content: data.reply }]);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="UNIFY AI Assistant" wide>
      <div className="col" style={{ gap: '0.85rem' }}>
        <div className="row-between">
          <span className="badge badge-brand">
            <Sparkles size={13} aria-hidden="true" />
            Quick Campus Chat
          </span>
          <Link to="/ai" onClick={onClose} style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            Open full AI Studio →
          </Link>
        </div>

        <div
          className="col"
          style={{
            maxBlockSize: '48dvh',
            overflowY: 'auto',
            padding: '0.6rem',
            background: 'var(--bg)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border)',
          }}
        >
          {messages.map((m, i) => (
            <div
              key={i}
              className={m.role === 'user' ? 'bubble-me' : 'bubble-them'}
              style={{ padding: '0.6rem 0.85rem', maxInlineSize: '86%', whiteSpace: 'pre-wrap' }}
            >
              {m.role === 'model' && (
                <div className="row" style={{ gap: '0.35rem', marginBottom: '0.2rem', fontSize: '0.76rem', opacity: 0.8 }}>
                  <Bot size={13} aria-hidden="true" />
                  <span>Gemini AI</span>
                </div>
              )}
              <div style={{ fontSize: '0.9rem' }}>{m.content}</div>
            </div>
          ))}
          {loading && <p className="muted">Thinking...</p>}
        </div>

        <form onSubmit={sendPrompt} className="row">
          <label htmlFor="quick-ai-input" className="visually-hidden">
            Ask UNIFY AI Assistant
          </label>
          <input
            id="quick-ai-input"
            type="text"
            className="input"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => onImeSafeEnter(e, sendPrompt, { allowShiftNewline: false })}
            placeholder="Ask a quick question..."
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            <Send size={16} aria-hidden="true" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </Modal>
  );
}
