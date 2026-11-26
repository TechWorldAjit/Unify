import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Mic,
  Paperclip,
  Phone,
  PhoneCall,
  Plus,
  Reply,
  Search,
  Send,
  Square,
  Video,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { Modal } from '../components/Modal.jsx';
import { formatRelativeTime, onImeSafeEnter } from '../utils/ime.js';

const REACTIONS = ['👍'];

export function MessagesPage() {
  const { user } = useAuth();
  const { socket, onlineUsers, refreshCounts, startCall } = useSocket();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('chats'); // 'chats' | 'calls'
  const [conversations, setConversations] = useState([]);
  const [callsHistory, setCallsHistory] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typingUsers, setTypingUsers] = useState({});

  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);

  // Voice recording
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);

  // Search messages
  const [msgSearch, setMsgSearch] = useState('');
  const [globalSearchResults, setGlobalSearchResults] = useState(null);

  // New conversation modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [directory, setDirectory] = useState([]);
  const [dirSearch, setDirSearch] = useState('');

  const threadEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const activeConvIdRef = useRef(null);
  activeConvIdRef.current = activeConv?._id || null;

  const getPeer = (conv) => {
    if (!conv || conv.type !== 'direct') return null;
    return (conv.participants || []).find((p) => String(p._id) !== String(user?._id)) || conv.participants?.[0];
  };

  const isUserOnline = (u) => {
    if (!u) return false;
    if (onlineUsers[u._id] !== undefined) return onlineUsers[u._id];
    return Boolean(u.isOnline);
  };

  const loadConversations = async () => {
    try {
      const data = await apiRequest('/api/messages/conversations');
      const list = data.conversations || [];
      setConversations(list);

      const paramConvId = searchParams.get('conversation');
      if (paramConvId) {
        const match = list.find((c) => String(c._id) === String(paramConvId));
        if (match) selectConversation(match);
      }
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const loadCalls = async () => {
    try {
      const data = await apiRequest('/api/messages/calls/history');
      setCallsHistory(data.calls || []);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadConversations();
    loadCalls();
  }, []);

  const selectConversation = async (conv) => {
    setActiveConv(conv);
    setSearchParams({ conversation: conv._id });
    socket?.emit('conversation:join', conv._id);
    try {
      const data = await apiRequest(`/api/messages/conversations/${conv._id}`);
      setMessages(data.messages || []);
      await apiRequest(`/api/messages/conversations/${conv._id}/read`, { method: 'POST' });
      setConversations((prev) =>
        prev.map((c) => (String(c._id) === String(conv._id) ? { ...c, unreadCount: 0 } : c))
      );
      refreshCounts();
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  useEffect(() => {
    if (!socket) return;

    const onNewMessage = (msg) => {
      if (String(msg.conversation) === String(activeConvIdRef.current)) {
        setMessages((prev) => (prev.some((m) => m._id === msg._id) ? prev : [...prev, msg]));
        apiRequest(`/api/messages/conversations/${msg.conversation}/read`, { method: 'POST' }).catch(() => {});
        setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      }
      loadConversations();
    };

    const onTyping = ({ conversationId, userId, fullName, isTyping }) => {
      if (String(userId) === String(user?._id)) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) next[conversationId] = fullName;
        else delete next[conversationId];
        return next;
      });
    };

    const onReaction = ({ messageId, reactions }) => {
      setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, reactions } : m)));
    };

    const onReadReceipt = ({ conversationId, userId, readAt }) => {
      if (String(conversationId) !== String(activeConvIdRef.current)) return;
      setMessages((prev) =>
        prev.map((m) => {
          const already = (m.readBy || []).some((r) => String(r.user) === String(userId));
          return already ? m : { ...m, readBy: [...(m.readBy || []), { user: userId, readAt }] };
        })
      );
    };

    const onDeleted = ({ messageId }) => {
      setMessages((prev) => prev.filter((m) => m._id !== messageId));
    };

    socket.on('message:new', onNewMessage);
    socket.on('typing:update', onTyping);
    socket.on('message:reaction_update', onReaction);
    socket.on('message:read_receipt', onReadReceipt);
    socket.on('message:deleted', onDeleted);

    return () => {
      socket.off('message:new', onNewMessage);
      socket.off('typing:update', onTyping);
      socket.off('message:reaction_update', onReaction);
      socket.off('message:read_receipt', onReadReceipt);
      socket.off('message:deleted', onDeleted);
    };
  }, [socket, user?._id]);

  const handleTypingChange = (val) => {
    setText(val);
    if (!socket || !activeConv) return;
    socket.emit('typing:start', { conversationId: activeConv._id });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit('typing:stop', { conversationId: activeConv._id });
    }, 1500);
  };

  const sendMessage = async (e, overrideFile = null, overrideType = null, durationSec = 0) => {
    e?.preventDefault();
    if (!activeConv || sending) return;
    const fileToSend = overrideFile || attachment;
    const trimmed = text.trim();
    if (!trimmed && !fileToSend) return;

    setSending(true);
    try {
      const fd = new FormData();
      if (trimmed) fd.append('content', trimmed);
      if (overrideType) fd.append('type', overrideType);
      if (replyTo) fd.append('replyToId', replyTo._id);
      if (durationSec) fd.append('durationSec', String(durationSec));
      if (fileToSend) fd.append('file', fileToSend);

      const data = await apiRequest(`/api/messages/conversations/${activeConv._id}/messages`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });

      setMessages((prev) => (prev.some((m) => m._id === data.message._id) ? prev : [...prev, data.message]));
      setText('');
      setAttachment(null);
      setReplyTo(null);
      socket?.emit('typing:stop', { conversationId: activeConv._id });
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      setSending(false);
    }
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      let seconds = 0;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        clearInterval(recordTimerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type });
        setRecording(false);
        setRecordSeconds(0);
        await sendMessage(null, file, 'voice', seconds);
      };

      mr.start();
      mediaRecorderRef.current = mr;
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        seconds += 1;
        setRecordSeconds(seconds);
      }, 1000);
    } catch {
      showToast('Microphone access is needed to record voice messages.', { type: 'error' });
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleReaction = async (messageId, emoji) => {
    try {
      const res = await apiRequest(`/api/messages/${messageId}/react`, {
        method: 'POST',
        body: { emoji },
      });
      setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, reactions: res.reactions } : m)));
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const openNewChat = async () => {
    setNewChatOpen(true);
    try {
      const data = await apiRequest('/api/users/directory');
      setDirectory((data.users || []).filter((u) => String(u._id) !== String(user?._id)));
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const startDirectWith = async (recipientId) => {
    try {
      const data = await apiRequest('/api/messages/conversations/direct', {
        method: 'POST',
        body: { recipientId },
      });
      setNewChatOpen(false);
      await loadConversations();
      selectConversation(data.conversation);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const runMessageSearch = async (e) => {
    e.preventDefault();
    if (!msgSearch.trim()) {
      setGlobalSearchResults(null);
      return;
    }
    try {
      const data = await apiRequest(`/api/messages/search?q=${encodeURIComponent(msgSearch.trim())}`);
      setGlobalSearchResults(data.messages || []);
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  };

  const activePeer = getPeer(activeConv);
  const activeTitle = activeConv
    ? activeConv.type === 'group'
      ? activeConv.group?.name || activeConv.title || 'Group Chat'
      : activePeer?.fullName || 'Conversation'
    : '';

  return (
    <div className={`card chat-shell ${activeConv ? 'has-active' : ''}`}>
      {/* Left pane */}
      <aside className="chat-list-pane">
        <div className="card-pad col" style={{ borderBottom: '1px solid var(--border)', gap: '0.65rem' }}>
          <div className="row-between">
            <h1 style={{ fontSize: '1.2rem' }}>Messages</h1>
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewChat}>
              <Plus size={15} aria-hidden="true" />
              <span>New</span>
            </button>
          </div>

          <div className="tabs" role="tablist" aria-label="Messaging views" style={{ border: 0, padding: 0 }}>
            <button type="button" role="tab" className="tab-btn" aria-selected={tab === 'chats'} onClick={() => setTab('chats')}>
              Chats
            </button>
            <button
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={tab === 'calls'}
              onClick={() => {
                setTab('calls');
                loadCalls();
              }}
            >
              Call History
            </button>
          </div>

          <search>
            <form onSubmit={runMessageSearch} className="row" style={{ gap: '0.35rem' }}>
              <label htmlFor="msg-global-search" className="visually-hidden">
                Search messages
              </label>
              <input
                id="msg-global-search"
                type="search"
                className="input"
                style={{ minBlockSize: 36 }}
                placeholder="Search messages..."
                value={msgSearch}
                onChange={(e) => {
                  setMsgSearch(e.target.value);
                  if (!e.target.value.trim()) setGlobalSearchResults(null);
                }}
              />
              <button type="submit" className="icon-btn" aria-label="Search messages">
                <Search size={16} aria-hidden="true" />
              </button>
            </form>
          </search>
        </div>

        <div style={{ flex: 1, overflowY: 'auto' }}>
          {globalSearchResults ? (
            <div className="col card-pad">
              <div className="row-between">
                <strong style={{ fontSize: '0.84rem' }}>Search Results ({globalSearchResults.length})</strong>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGlobalSearchResults(null)}>
                  Clear
                </button>
              </div>
              {globalSearchResults.map((m) => (
                <button
                  key={m._id}
                  type="button"
                  className="card card-pad"
                  style={{ textAlign: 'start', cursor: 'pointer', background: 'var(--surface-subtle)' }}
                  onClick={() => {
                    const c = conversations.find((conv) => String(conv._id) === String(m.conversation?._id || m.conversation));
                    if (c) selectConversation(c);
                    setGlobalSearchResults(null);
                  }}
                >
                  <strong style={{ fontSize: '0.84rem' }}>{m.sender?.fullName}</strong>
                  <p style={{ fontSize: '0.84rem' }}>{m.content}</p>
                </button>
              ))}
            </div>
          ) : tab === 'calls' ? (
            <ul className="col" style={{ listStyle: 'none', margin: 0, padding: '0.65rem', gap: '0.5rem' }}>
              {callsHistory.length === 0 ? (
                <li className="muted" style={{ padding: '0.5rem' }}>No calls recorded yet.</li>
              ) : (
                callsHistory.map((c) => {
                  const isCaller = String(c.caller?._id) === String(user?._id);
                  const other = isCaller ? c.callees?.[0] : c.caller;
                  return (
                    <li key={c._id} className="card card-pad row-between">
                      <div className="row">
                        <PhoneCall size={16} aria-hidden="true" />
                        <div>
                          <strong style={{ fontSize: '0.88rem' }}>{other?.fullName || 'Group Call'}</strong>
                          <p className="muted" style={{ fontSize: '0.78rem', textTransform: 'capitalize' }}>
                            {c.callType} • {c.status} {c.durationSeconds ? `(${c.durationSeconds}s)` : ''} • {formatRelativeTime(c.createdAt)}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          ) : conversations.length === 0 ? (
            <div className="card-pad">
              <p className="muted">No conversations yet. Click "New" to message a classmate or teacher.</p>
            </div>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {conversations.map((conv) => {
                const peer = getPeer(conv);
                const title = conv.type === 'group' ? conv.group?.name || conv.title : peer?.fullName || 'Chat';
                const selected = String(activeConv?._id) === String(conv._id);
                return (
                  <li key={conv._id}>
                    <button
                      type="button"
                      onClick={() => selectConversation(conv)}
                      style={{
                        inlineSize: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.7rem',
                        padding: '0.75rem 0.9rem',
                        border: 0,
                        borderBottom: '1px solid var(--border)',
                        background: selected ? 'var(--brand-soft)' : 'transparent',
                        textAlign: 'start',
                        cursor: 'pointer',
                      }}
                    >
                      <Avatar user={conv.type === 'group' ? { fullName: title, avatarUrl: conv.group?.coverUrl } : peer} size={42} online={conv.type === 'direct' && isUserOnline(peer)} />
                      <div style={{ flex: 1, minInlineSize: 0 }}>
                        <div className="row-between">
                          <strong className="truncate" style={{ fontSize: '0.92rem' }}>{title}</strong>
                          {conv.unreadCount > 0 && <span className="nav-badge">{conv.unreadCount}</span>}
                        </div>
                        <p className="muted truncate" style={{ fontSize: '0.8rem' }}>
                          {typingUsers[conv._id]
                            ? `${typingUsers[conv._id]} is typing...`
                            : conv.lastMessage?.content ||
                              (conv.lastMessage?.type ? `[${conv.lastMessage.type}]` : 'Start chatting')}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Right pane */}
      <section className="chat-thread-pane">
        {!activeConv ? (
          <div style={{ display: 'grid', placeItems: 'center', flex: 1, padding: '2rem', textAlign: 'center' }}>
            <div className="col" style={{ alignItems: 'center' }}>
              <h2>Select a conversation</h2>
              <p className="muted">Message classmates, faculty, or university groups in real time.</p>
            </div>
          </div>
        ) : (
          <>
            <header className="row-between card-pad" style={{ borderBottom: '1px solid var(--border)' }}>
              <div className="row" style={{ minInlineSize: 0 }}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Back to conversations"
                  onClick={() => {
                    setActiveConv(null);
                    setSearchParams({});
                  }}
                >
                  <ArrowLeft size={18} aria-hidden="true" />
                </button>
                <Avatar
                  user={activeConv.type === 'group' ? { fullName: activeTitle, avatarUrl: activeConv.group?.coverUrl } : activePeer}
                  size={38}
                  online={activeConv.type === 'direct' && isUserOnline(activePeer)}
                />
                <div style={{ minInlineSize: 0 }}>
                  <strong className="truncate" style={{ display: 'block' }}>{activeTitle}</strong>
                  <span className="muted" style={{ fontSize: '0.78rem' }}>
                    {typingUsers[activeConv._id]
                      ? `${typingUsers[activeConv._id]} is typing...`
                      : activeConv.type === 'direct'
                        ? isUserOnline(activePeer)
                          ? 'Online'
                          : 'Offline'
                        : `${activeConv.participants?.length || 0} participants`}
                  </span>
                </div>
              </div>

              <div className="row">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Start voice call"
                  onClick={() =>
                    startCall({
                      conversationId: activeConv._id,
                      peerUser: activePeer || { fullName: activeTitle },
                      calleeIds: activeConv.participants.map((p) => p._id),
                      callType: 'voice',
                    })
                  }
                >
                  <Phone size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Start video call"
                  onClick={() =>
                    startCall({
                      conversationId: activeConv._id,
                      peerUser: activePeer || { fullName: activeTitle },
                      calleeIds: activeConv.participants.map((p) => p._id),
                      callType: 'video',
                    })
                  }
                >
                  <Video size={18} aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className="col" style={{ flex: 1, overflowY: 'auto', padding: '1rem', gap: '0.65rem' }}>
              {messages.map((m) => {
                const isMe = String(m.sender?._id) === String(user?._id);
                const readByOther = (m.readBy || []).some((r) => String(r.user) !== String(m.sender?._id));
                return (
                  <div
                    key={m._id}
                    className={isMe ? 'bubble-me' : 'bubble-them'}
                    style={{ padding: '0.6rem 0.85rem', maxInlineSize: 'min(80%, 520px)' }}
                  >
                    {!isMe && activeConv.type === 'group' && (
                      <div style={{ fontSize: '0.76rem', fontWeight: 700, marginBottom: '0.15rem' }}>
                        {m.sender?.fullName}
                      </div>
                    )}

                    {m.replyTo && (
                      <div
                        style={{
                          fontSize: '0.78rem',
                          padding: '0.3rem 0.5rem',
                          marginBottom: '0.35rem',
                          borderInlineStart: '3px solid currentColor',
                          opacity: 0.85,
                          background: 'rgba(0,0,0,0.08)',
                          borderRadius: '0.25rem',
                        }}
                      >
                        <strong>{m.replyTo.sender?.fullName}:</strong> {m.replyTo.content || `[${m.replyTo.type}]`}
                      </div>
                    )}

                    {m.type === 'image' && m.attachment?.url && (
                      <img
                        src={m.attachment.url}
                        alt={m.attachment.originalName || 'Image'}
                        style={{ borderRadius: 'var(--radius-sm)', maxBlockSize: 280, marginBottom: m.content ? '0.4rem' : 0 }}
                      />
                    )}
                    {m.type === 'video' && m.attachment?.url && (
                      <video
                        src={m.attachment.url}
                        controls
                        style={{ borderRadius: 'var(--radius-sm)', maxBlockSize: 280, marginBottom: m.content ? '0.4rem' : 0 }}
                      />
                    )}
                    {m.type === 'voice' && m.attachment?.url && (
                      <audio src={m.attachment.url} controls style={{ maxInlineSize: '100%' }} />
                    )}
                    {m.type === 'document' && m.attachment?.url && (
                      <a
                        href={m.attachment.url}
                        target="_blank"
                        rel="noreferrer"
                        className="row"
                        style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 600 }}
                      >
                        <FileText size={16} aria-hidden="true" />
                        <span>{m.attachment.originalName || 'Document'}</span>
                      </a>
                    )}

                    {m.content && <p style={{ whiteSpace: 'pre-wrap' }}>{m.content}</p>}

                    <div className="row-between" style={{ gap: '0.6rem', marginTop: '0.3rem', fontSize: '0.72rem', opacity: 0.85 }}>
                      <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <div className="row" style={{ gap: '0.25rem' }}>
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          aria-label="Reply to message"
                          style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 0, color: 'inherit' }}
                        >
                          <Reply size={13} aria-hidden="true" />
                        </button>
                        {REACTIONS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            aria-label="Like message"
                            onClick={() => toggleReaction(m._id, em)}
                            style={{ background: 'transparent', border: 0, cursor: 'pointer', padding: 0, fontSize: '0.82rem' }}
                          >
                            {em}
                          </button>
                        ))}
                        {isMe && (readByOther ? <CheckCheck size={14} aria-label="Read" /> : <Check size={14} aria-label="Sent" />)}
                      </div>
                    </div>

                    {m.reactions?.some((r) => r.emoji === '👍') && (
                      <div className="row-wrap" style={{ gap: '0.25rem', marginTop: '0.25rem' }}>
                        <span className="badge" style={{ padding: '0.05rem 0.35rem', fontSize: '0.72rem' }}>
                          👍 {m.reactions.filter((r) => r.emoji === '👍').length}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={threadEndRef} />
            </div>

            {replyTo && (
              <div className="row-between" style={{ padding: '0.4rem 0.9rem', background: 'var(--surface-subtle)', borderTop: '1px solid var(--border)' }}>
                <span className="truncate" style={{ fontSize: '0.82rem' }}>
                  Replying to <strong>{replyTo.sender?.fullName}</strong>: {replyTo.content || `[${replyTo.type}]`}
                </span>
                <button type="button" className="icon-btn" aria-label="Cancel reply" onClick={() => setReplyTo(null)}>
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            )}

            {attachment && (
              <div className="row-between" style={{ padding: '0.4rem 0.9rem', background: 'var(--brand-soft)', borderTop: '1px solid var(--border)' }}>
                <span className="truncate" style={{ fontSize: '0.82rem' }}>Attached: {attachment.name}</span>
                <button type="button" className="icon-btn" aria-label="Remove attachment" onClick={() => setAttachment(null)}>
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            )}

            <form
              onSubmit={sendMessage}
              className="row"
              style={{ padding: '0.65rem 0.85rem', borderTop: '1px solid var(--border)', gap: '0.45rem' }}
            >
              <label htmlFor="chat-file" className="icon-btn" aria-label="Attach image, video, or document" style={{ cursor: 'pointer' }}>
                <Paperclip size={18} aria-hidden="true" />
                <input
                  id="chat-file"
                  type="file"
                  className="visually-hidden"
                  onChange={(e) => setAttachment(e.target.files?.[0] || null)}
                />
              </label>

              {!recording ? (
                <button type="button" className="icon-btn" aria-label="Record voice message" onClick={startVoiceRecording}>
                  <Mic size={18} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="btn btn-danger btn-sm" onClick={stopVoiceRecording}>
                  <Square size={14} aria-hidden="true" />
                  <span>{recordSeconds}s</span>
                </button>
              )}

              <label htmlFor="chat-composer" className="visually-hidden">
                Type a message
              </label>
              <textarea
                id="chat-composer"
                rows={1}
                className="input"
                style={{ minBlockSize: 40, maxBlockSize: 110, resize: 'none', paddingBlock: '0.5rem' }}
                placeholder="Write a message..."
                value={text}
                onChange={(e) => handleTypingChange(e.target.value)}
                onKeyDown={(e) => onImeSafeEnter(e, sendMessage)}
              />

              <button type="submit" className="btn btn-primary" disabled={sending}>
                <Send size={16} aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </section>

      <Modal open={newChatOpen} onClose={() => setNewChatOpen(false)} title="Start Conversation">
        <div className="col">
          <div className="field">
            <label htmlFor="new-chat-search">Find a student or teacher</label>
            <input
              id="new-chat-search"
              type="search"
              className="input"
              placeholder="Filter by name or department..."
              value={dirSearch}
              onChange={(e) => setDirSearch(e.target.value)}
            />
          </div>
          <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, maxBlockSize: '50dvh', overflowY: 'auto' }}>
            {directory
              .filter((p) => `${p.fullName} ${p.department}`.toLowerCase().includes(dirSearch.toLowerCase()))
              .map((p) => (
                <li key={p._id}>
                  <button
                    type="button"
                    className="card card-pad row-between"
                    style={{ inlineSize: '100%', textAlign: 'start', cursor: 'pointer' }}
                    onClick={() => startDirectWith(p._id)}
                  >
                    <div className="row">
                      <Avatar user={p} size={38} online={p.isOnline} />
                      <div>
                        <strong>{p.fullName}</strong>
                        <p className="muted" style={{ fontSize: '0.8rem', textTransform: 'capitalize' }}>
                          {p.role} • {p.department}
                        </p>
                      </div>
                    </div>
                    <span className="badge badge-brand">Chat</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      </Modal>
    </div>
  );
}
