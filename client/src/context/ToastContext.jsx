import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [announcement, setAnnouncement] = useState('');
  const timersRef = useRef(new Map());

  const dismissToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, { type = 'info', duration = 4500 } = {}) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      // Suppress transient background toasts if a modal dialog is currently blocking the screen
      const openModal = document.querySelector('dialog:modal');
      if (openModal && type === 'info') {
        return id;
      }

      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      if (typeof document.ariaNotify === 'function') {
        document.ariaNotify(message);
      } else {
        setAnnouncement(message);
      }

      if (duration > 0) {
        const t = setTimeout(() => dismissToast(id), duration);
        timersRef.current.set(id, t);
      }
      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    for (const t of toasts) {
      const el = document.getElementById(`toast-${t.id}`);
      if (el && typeof el.showPopover === 'function') {
        try {
          if (!el.matches(':popover-open')) el.showPopover();
        } catch {
          // Ignore if already open
        }
      }
    }
  }, [toasts]);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <p className="visually-hidden">Screen reader announcements</p>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div className="toast-region" role="region" aria-label="Notifications">
        {toasts.map((t) => (
          <div
            key={t.id}
            id={`toast-${t.id}`}
            popover="manual"
            className={`toast-item toast-${t.type}`}
          >
            <span>{t.message}</span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close notification"
              onClick={() => dismissToast(t.id)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
