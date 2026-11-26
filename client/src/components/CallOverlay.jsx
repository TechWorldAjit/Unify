import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import { useSocket } from '../context/SocketContext.jsx';
import { Avatar } from './Avatar.jsx';
import { Modal } from './Modal.jsx';

export function CallOverlay() {
  const { callState, acceptCall, rejectCall, endCall } = useSocket();
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  useEffect(() => {
    if (!callState || callState.status !== 'active') {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState?.status, callState?.callId]);

  useEffect(() => {
    if (localVideoRef.current && callState?.localStream) {
      localVideoRef.current.srcObject = callState.localStream;
    }
  }, [callState?.localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && callState?.remoteStream) {
      remoteVideoRef.current.srcObject = callState.remoteStream;
    }
    if (remoteAudioRef.current && callState?.remoteStream) {
      remoteAudioRef.current.srcObject = callState.remoteStream;
    }
  }, [callState?.remoteStream]);

  if (!callState) return null;

  const toggleMic = () => {
    const tracks = callState.localStream?.getAudioTracks() || [];
    tracks.forEach((t) => {
      t.enabled = micMuted;
    });
    setMicMuted(!micMuted);
  };

  const toggleCam = () => {
    const tracks = callState.localStream?.getVideoTracks() || [];
    tracks.forEach((t) => {
      t.enabled = camOff;
    });
    setCamOff(!camOff);
  };

  const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const ss = String(elapsedSec % 60).padStart(2, '0');

  return (
    <Modal
      open={Boolean(callState)}
      onClose={callState.status === 'incoming' ? rejectCall : endCall}
      title={`${callState.callType === 'video' ? 'Video' : 'Voice'} Call`}
      dismissible={false}
    >
      <div className="col" style={{ alignItems: 'center', textAlign: 'center', gap: '1rem' }}>
        <Avatar user={callState.peerUser} size={72} />
        <div>
          <h2 style={{ fontSize: '1.15rem' }}>{callState.peerUser?.fullName || 'Campus Member'}</h2>
          <p className="muted">
            {callState.status === 'incoming' && `Incoming ${callState.callType} call...`}
            {callState.status === 'outgoing' && 'Ringing...'}
            {callState.status === 'active' && `Connected • ${mm}:${ss}`}
          </p>
        </div>

        {callState.mediaWarning && (
          <p className="badge" style={{ whiteSpace: 'normal', padding: '0.45rem 0.7rem' }}>
            {callState.mediaWarning}
          </p>
        )}

        <audio ref={remoteAudioRef} autoPlay playsInline />

        {callState.callType === 'video' && callState.status === 'active' && (
          <div style={{ display: 'grid', gap: '0.5rem', gridTemplateColumns: '1fr', inlineSize: '100%' }}>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              style={{ inlineSize: '100%', aspectRatio: '16/9', background: '#111', borderRadius: 'var(--radius-sm)' }}
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              style={{
                inlineSize: '140px',
                aspectRatio: '16/9',
                background: '#222',
                borderRadius: 'var(--radius-sm)',
                justifySelf: 'end',
              }}
            />
          </div>
        )}

        <div className="row" style={{ gap: '0.75rem', marginTop: '0.5rem' }}>
          {callState.status === 'incoming' ? (
            <>
              <button type="button" className="btn btn-primary" onClick={acceptCall}>
                <Phone size={18} aria-hidden="true" />
                <span>Accept</span>
              </button>
              <button type="button" className="btn btn-danger" onClick={rejectCall}>
                <PhoneOff size={18} aria-hidden="true" />
                <span>Decline</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn"
                aria-pressed={micMuted}
                onClick={toggleMic}
              >
                {micMuted ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
                <span>{micMuted ? 'Unmute' : 'Mute'}</span>
              </button>
              {callState.callType === 'video' && (
                <button
                  type="button"
                  className="btn"
                  aria-pressed={camOff}
                  onClick={toggleCam}
                >
                  {camOff ? <VideoOff size={18} aria-hidden="true" /> : <Video size={18} aria-hidden="true" />}
                  <span>{camOff ? 'Camera On' : 'Camera Off'}</span>
                </button>
              )}
              <button type="button" className="btn btn-danger" onClick={endCall}>
                <PhoneOff size={18} aria-hidden="true" />
                <span>End Call</span>
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
