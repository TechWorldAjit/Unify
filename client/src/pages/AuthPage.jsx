import { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { apiRequest } from '../api/http.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export function AuthPage() {
  const { login, register } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [role, setRole] = useState('student');
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [universityName, setUniversityName] = useState('');
  const [department, setDepartment] = useState('');
  const [courseOrDesignation, setCourseOrDesignation] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [universities, setUniversities] = useState([]);

  // Forgot / reset password
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetChallenge, setResetChallenge] = useState(null);

  useEffect(() => {
    apiRequest('/api/auth/universities')
      .then((d) => setUniversities(d.universities || []))
      .catch(() => {});
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      await login({ email: loginEmail, password: loginPassword });
      showToast('Welcome back to UNIFY!', { type: 'success' });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('role', role);
      fd.append('fullName', fullName);
      fd.append('email', regEmail);
      fd.append('password', regPassword);
      fd.append('universityName', universityName);
      fd.append('department', department);
      fd.append('courseOrDesignation', courseOrDesignation);
      if (avatarFile) fd.append('avatar', avatarFile);
      const res = await register(fd);
      showToast('Account created!', { type: 'success' });
      if (res?.uploadWarning) {
        showToast(res.uploadWarning, { type: 'error', duration: 7000 });
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: forgotEmail },
      });
      setResetChallenge(data.resetChallenge || null);
      showToast(data.message, { type: 'success' });
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email: forgotEmail, token: resetToken, newPassword: resetNewPassword },
      });
      showToast(data.message, { type: 'success' });
      setResetChallenge(null);
      setMode('login');
      setLoginEmail(forgotEmail);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      style={{
        minBlockSize: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '1.25rem',
      }}
    >
      <div
        className="card"
        style={{
          maxInlineSize: 480,
          inlineSize: '100%',
          padding: '1.85rem',
        }}
      >
        <div className="row" style={{ marginBottom: '1.2rem' }}>
          <span className="brand-mark" aria-hidden="true" style={{ inlineSize: 44, blockSize: 44 }}>
            <img src="/unify-logo.jpg" alt="" />
          </span>
          <div>
            <h1 style={{ fontSize: '1.45rem' }}>UNIFY</h1>
            <p className="muted">University Social & Academic Network</p>
          </div>
        </div>

        {mode !== 'forgot' && (
          <div className="tabs" role="tablist" aria-label="Authentication Options" style={{ marginBottom: '1.25rem' }}>
            <button
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
            >
              Create Account
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="badge-danger"
            style={{ padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem' }}
          >
            {errorMsg}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="field">
              <label htmlFor="login-email">Email address</label>
              <input
                id="login-email"
                name="email"
                type="email"
                className="input"
                autoComplete="username"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@university.edu"
              />
            </div>

            <div className="field" style={{ marginBlockEnd: '1.2rem' }}>
              <label htmlFor="login-password">Password</label>
              <div className="row">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  autoComplete="current-password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.2rem' }}>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setForgotEmail(loginEmail);
                    setErrorMsg('');
                    setMode('forgot');
                  }}
                >
                  Forgot password?
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ inlineSize: '100%' }} disabled={busy}>
              {busy ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister}>
            <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '0.65rem 0.85rem', marginBottom: '0.95rem' }}>
              <legend style={{ fontWeight: 600, fontSize: '0.86rem', paddingInline: '0.35rem' }}>Account Type</legend>
              <div className="row" style={{ gap: '1.25rem' }}>
                <label className="row" style={{ gap: '0.4rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="role"
                    value="student"
                    checked={role === 'student'}
                    onChange={() => setRole('student')}
                  />
                  <span>Student</span>
                </label>
                <label className="row" style={{ gap: '0.4rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="role"
                    value="teacher"
                    checked={role === 'teacher'}
                    onChange={() => setRole('teacher')}
                  />
                  <span>Teacher / Faculty</span>
                </label>
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor="reg-name">Full name</label>
              <input
                id="reg-name"
                name="fullName"
                type="text"
                className="input"
                autoComplete="name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reg-email">Email address</label>
              <input
                id="reg-email"
                name="email"
                type="email"
                className="input"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="reg-password">Password</label>
              <span id="reg-pwd-hint" className="hint">Minimum 8 characters</span>
              <div className="row">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className="input"
                  autoComplete="new-password"
                  aria-describedby="reg-pwd-hint"
                  minLength={8}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor="reg-university">University name</label>
              <span className="hint">Select an existing campus or enter a new university to create its community.</span>
              <input
                id="reg-university"
                name="universityName"
                list="university-suggestions"
                type="text"
                className="input"
                required
                value={universityName}
                onChange={(e) => setUniversityName(e.target.value)}
                placeholder="e.g. SRM Institute of Science and Technology"
              />
              <datalist id="university-suggestions">
                {universities.map((u) => (
                  <option key={u._id} value={u.name} />
                ))}
              </datalist>
            </div>

            <div className="field">
              <label htmlFor="reg-dept">Department</label>
              <input
                id="reg-dept"
                name="department"
                type="text"
                className="input"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. MCA"
              />
            </div>

            <div className="field">
              <label htmlFor="reg-course">{role === 'teacher' ? 'Designation' : 'Course / Program'}</label>
              <input
                id="reg-course"
                name="courseOrDesignation"
                type="text"
                className="input"
                required
                value={courseOrDesignation}
                onChange={(e) => setCourseOrDesignation(e.target.value)}
                placeholder={role === 'teacher' ? 'e.g. Associate Professor' : 'e.g. MCA 1st Year'}
              />
            </div>

            <div className="field">
              <label htmlFor="reg-avatar">Profile picture (optional)</label>
              <input
                id="reg-avatar"
                name="avatar"
                type="file"
                accept="image/*"
                onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ inlineSize: '100%' }} disabled={busy}>
              {busy ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <div className="col" style={{ gap: '1rem' }}>
            <button
              type="button"
              className="link-btn row"
              style={{ gap: '0.35rem' }}
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
            >
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to Sign In</span>
            </button>

            <div>
              <h2 style={{ fontSize: '1.15rem' }}>Reset Password</h2>
              <p className="muted" style={{ marginTop: '0.2rem' }}>
                Request a password reset token and set a new password.
              </p>
            </div>

            <form onSubmit={handleForgot}>
              <div className="field">
                <label htmlFor="forgot-email">Account email address</label>
                <input
                  id="forgot-email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" style={{ inlineSize: '100%' }} disabled={busy}>
                {busy ? 'Generating...' : 'Request Reset Token'}
              </button>
            </form>

            {resetChallenge?.demoToken && (
              <div className="card card-pad" style={{ background: 'var(--brand-soft)', borderColor: 'var(--accent-pink)' }}>
                <strong style={{ fontSize: '0.84rem' }}>Reset Token:</strong> <code>{resetChallenge.demoToken}</code>
              </div>
            )}

            <form onSubmit={handleResetPassword} style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
              <div className="field">
                <label htmlFor="reset-token">Reset token</label>
                <input
                  id="reset-token"
                  type="text"
                  className="input"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="reset-new-pwd">New password</label>
                <input
                  id="reset-new-pwd"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn" style={{ inlineSize: '100%' }} disabled={busy}>
                Update Password
              </button>
            </form>
          </div>
        )}
      </div>
    </main>
  );
}
