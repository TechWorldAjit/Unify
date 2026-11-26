import { createContext, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'unify-color-scheme';
const ThemeContext = createContext(null);

function getSystemScheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredPreference() {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' || val === 'system' ? val : 'light';
  } catch {
    return 'light';
  }
}

export function ThemeProvider({ children }) {
  const [preference, setPreference] = useState(readStoredPreference);
  const [systemScheme, setSystemScheme] = useState(getSystemScheme);

  useEffect(() => {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.content = preference === 'system' ? 'light dark' : preference;
    }
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Ignore storage failures
    }
  }, [preference]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e) => setSystemScheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onSystemChange);

    const onStorage = (e) => {
      if (e.key === STORAGE_KEY) {
        setPreference(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'system');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const resolvedScheme = preference === 'system' ? systemScheme : preference;

  function toggleQuickTheme() {
    const target = resolvedScheme === 'dark' ? 'light' : 'dark';
    setPreference(target === systemScheme ? 'system' : target);
  }

  return (
    <ThemeContext.Provider
      value={{
        preference,
        setPreference,
        systemScheme,
        resolvedScheme,
        toggleQuickTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
