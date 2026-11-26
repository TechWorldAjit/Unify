import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiRequest } from '../api/http.js';
import { useAuth } from './AuthContext.jsx';
import { useToast } from './ToastContext.jsx';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user, requiresVerification } = useAuth();
  const { showToast } = useToast();
  const [socket, setSocket] = useState(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [onlineUsers, setOnlineUsers] = useState({});
  const [callState, setCallState] = useState(null);
  // callState: { status: 'incoming'|'outgoing'|'active', callId, conversationId, callType, peerUser, localStream, remoteStream, mediaWarning }

  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const callStateRef = useRef(null);
  callStateRef.current = callState;

  const refreshCounts = useCallback(async () => {
    if (!user || requiresVerification) return;
    try {
      const [notifRes, convRes] = await Promise.all([
        apiRequest('/api/notifications?unreadOnly=true'),
        apiRequest('/api/messages/conversations'),
      ]);
      setUnreadNotifications(notifRes.unreadCount || 0);
      const totalMsgUnread = (convRes.conversations || []).reduce((acc, c) => acc + (c.unreadCount || 0), 0);
      setUnreadMessages(totalMsgUnread);
    } catch {
      // Ignore transient refresh errors
    }
  }, [user, requiresVerification]);

  const cleanupMediaAndPeer = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  }, []);

  const createPeerConnection = useCallback(
    (sock, targetUserId, callId) => {
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sock.emit('call:ice_candidate', { targetUserId, callId, candidate: event.candidate });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setCallState((prev) => (prev ? { ...prev, remoteStream: stream } : prev));
        }
      };

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current);
        });
      }

      pcRef.current = pc;
      return pc;
    },
    []
  );

  const acquireMedia = useCallback(async (callType) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'video',
      });
      localStreamRef.current = stream;
      return { stream, warning: '' };
    } catch {
      return {
        stream: null,
        warning: 'Microphone/camera access was unavailable; connected in signaling-only mode.',
      };
    }
  }, []);

  useEffect(() => {
    if (!user || requiresVerification) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
      }
      return;
    }

    refreshCounts();
    const s = io('/', { withCredentials: true, transports: ['websocket', 'polling'] });
    setSocket(s);

    s.on('presence:update', ({ userId, isOnline }) => {
      setOnlineUsers((prev) => ({ ...prev, [userId]: isOnline }));
    });

    s.on('notification:new', (notif) => {
      setUnreadNotifications((n) => n + 1);
      if (notif?.title) {
        showToast(notif.title, { type: 'info' });
      }
    });

    s.on('conversation:updated', () => {
      refreshCounts();
    });

    s.on('call:incoming', ({ callId, conversationId, callType, caller }) => {
      setCallState({
        status: 'incoming',
        callId,
        conversationId,
        callType,
        peerUser: caller,
        localStream: null,
        remoteStream: null,
        mediaWarning: '',
      });
    });

    s.on('call:accepted', async ({ callId, acceptedBy }) => {
      const current = callStateRef.current;
      if (!current || String(current.callId) !== String(callId)) return;
      setCallState((prev) => (prev ? { ...prev, status: 'active', peerUser: acceptedBy || prev.peerUser } : prev));
      const pc = createPeerConnection(s, acceptedBy._id, callId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      s.emit('call:offer', { targetUserId: acceptedBy._id, callId, sdp: offer });
    });

    s.on('call:offer', async ({ callId, fromUserId, sdp }) => {
      let pc = pcRef.current;
      if (!pc) {
        pc = createPeerConnection(s, fromUserId, callId);
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      s.emit('call:answer', { targetUserId: fromUserId, callId, sdp: answer });
    });

    s.on('call:answer', async ({ sdp }) => {
      if (pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(sdp));
      }
    });

    s.on('call:ice_candidate', async ({ candidate }) => {
      if (pcRef.current && candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE candidates
        }
      }
    });

    s.on('call:rejected', () => {
      cleanupMediaAndPeer();
      setCallState(null);
      showToast('Call declined', { type: 'info' });
    });

    s.on('call:ended', () => {
      cleanupMediaAndPeer();
      setCallState(null);
    });

    return () => {
      cleanupMediaAndPeer();
      s.disconnect();
    };
  }, [user?._id, requiresVerification]);

  const startCall = async ({ conversationId, peerUser, calleeIds, callType = 'voice' }) => {
    if (!socket) return;
    const { stream, warning } = await acquireMedia(callType);
    socket.emit('call:initiate', { conversationId, calleeIds, callType }, (ack) => {
      if (ack?.error) {
        cleanupMediaAndPeer();
        showToast(ack.error, { type: 'error' });
        return;
      }
      setCallState({
        status: 'outgoing',
        callId: ack.callId,
        conversationId,
        callType,
        peerUser,
        localStream: stream,
        remoteStream: null,
        mediaWarning: warning,
      });
    });
  };

  const acceptCall = async () => {
    if (!socket || !callState) return;
    const { stream, warning } = await acquireMedia(callState.callType);
    setCallState((prev) =>
      prev ? { ...prev, status: 'active', localStream: stream, mediaWarning: warning } : prev
    );
    socket.emit('call:accept', { callId: callState.callId });
  };

  const rejectCall = () => {
    if (!socket || !callState) return;
    socket.emit('call:reject', { callId: callState.callId });
    cleanupMediaAndPeer();
    setCallState(null);
  };

  const endCall = () => {
    if (!socket || !callState) return;
    socket.emit('call:end', { callId: callState.callId });
    cleanupMediaAndPeer();
    setCallState(null);
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        unreadNotifications,
        setUnreadNotifications,
        unreadMessages,
        setUnreadMessages,
        onlineUsers,
        refreshCounts,
        callState,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
