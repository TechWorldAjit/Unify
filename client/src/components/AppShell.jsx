import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Compass,
  Home,
  Menu,
  MessageSquare,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { AIChatDrawer } from './AIChatDrawer.jsx';
import { Avatar } from './Avatar.jsx';
import { CallOverlay } from './CallOverlay.jsx';

export function AppShell() {
  const { user } = useAuth();
  const { unreadMessages, unreadNotifications } = useSocket();
  const location = useLocation();
  const [aiOpen, setAiOpen] = useState(false);

  const isAdmin = user?.role === 'admin' || user?.isUniversityAdmin;

  const navItems = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/explore', label: 'Explore', icon: Compass },
    { to: '/messages', label: 'Messages', icon: MessageSquare, badge: unreadMessages },
    { to: '/groups', label: 'Groups', icon: Users },
    { to: '/resources', label: 'Notes & Resources', icon: BookOpen },
    { to: '/ai', label: 'AI Assistant', icon: Sparkles },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { to: '/profile', label: 'Profile', icon: UserIcon },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const closeMobilePopover = () => {
    const pop = document.getElementById('mobile-more-menu');
    if (pop && pop.matches(':popover-open')) {
      pop.hidePopover();
    }
  };

  return (
    <>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {/* Mobile top bar */}
      <header className="mobile-topbar">
        <Link to="/" className="brand-lockup" style={{ padding: 0 }}>
          <span className="brand-mark" aria-hidden="true">
            <img src="/unify-logo.jpg" alt="" />
          </span>
          <span>UNIFY</span>
        </Link>
        <div className="row" style={{ gap: '0.35rem' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setAiOpen(true)}
            aria-label="Open AI Quick Chat"
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>AI</span>
          </button>
          <Link to="/notifications" className="icon-btn" aria-label="Notifications">
            <Bell size={19} aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="app-shell">
        {/* Desktop Sidebar */}
        <aside className="desktop-sidebar">
          <Link to="/" className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              <img src="/unify-logo.jpg" alt="" />
            </span>
            <span className="brand-text">UNIFY</span>
          </Link>

          {user?.university?.name && (
            <div className="uni-pill" title={user.university.name}>
              {user.university.name}
            </div>
          )}

          <nav aria-label="Primary" style={{ flex: 1 }}>
            <ul className="nav-list">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className="nav-link"
                    >
                      <Icon size={19} aria-hidden="true" />
                      <span className="nav-label">{item.label}</span>
                      {item.badge > 0 && (
                        <span className="nav-badge">{item.badge > 99 ? '99+' : item.badge}</span>
                      )}
                    </NavLink>
                  </li>
                );
              })}
              {isAdmin && (
                <li>
                  <NavLink to="/admin" className="nav-link">
                    <Shield size={19} aria-hidden="true" />
                    <span className="nav-label">Admin</span>
                  </NavLink>
                </li>
              )}
            </ul>
          </nav>

          <button
            type="button"
            className="btn btn-primary"
            style={{ justifyContent: 'center' }}
            onClick={() => setAiOpen(true)}
          >
            <Sparkles size={16} aria-hidden="true" />
            <span className="nav-label">Quick AI Chat</span>
          </button>

          <Link
            to="/profile"
            className="row"
            style={{
              padding: '0.55rem 0.5rem',
              borderTop: '1px solid var(--border)',
              color: 'var(--text)',
            }}
          >
            <Avatar user={user} size={36} online />
            <div className="sidebar-user-meta" style={{ minInlineSize: 0 }}>
              <div className="truncate" style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                {user?.fullName}
              </div>
              <div className="muted truncate" style={{ fontSize: '0.76rem', textTransform: 'capitalize' }}>
                {user?.role} • {user?.department}
              </div>
            </div>
          </Link>
        </aside>

        <main id="main-content" tabIndex={-1} className="main-stage">
          <div className="page-container">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Compact Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <Link to="/" className="mobile-nav-item" aria-current={location.pathname === '/' ? 'page' : undefined}>
          <Home size={20} aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link to="/explore" className="mobile-nav-item" aria-current={location.pathname.startsWith('/explore') ? 'page' : undefined}>
          <Compass size={20} aria-hidden="true" />
          <span>Explore</span>
        </Link>
        <Link to="/messages" className="mobile-nav-item" aria-current={location.pathname.startsWith('/messages') ? 'page' : undefined}>
          <MessageSquare size={20} aria-hidden="true" />
          <span>Messages{unreadMessages > 0 ? ` (${unreadMessages})` : ''}</span>
        </Link>
        <Link to="/groups" className="mobile-nav-item" aria-current={location.pathname.startsWith('/groups') ? 'page' : undefined}>
          <Users size={20} aria-hidden="true" />
          <span>Groups</span>
        </Link>
        <button
          type="button"
          className="mobile-nav-item"
          popovertarget="mobile-more-menu"
          popovertargetaction="toggle"
          aria-controls="mobile-more-menu"
        >
          <Menu size={20} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>

      <div id="mobile-more-menu" popover="auto">
        <ul className="nav-list">
          <li>
            <Link to="/resources" className="nav-link" onClick={closeMobilePopover}>
              <BookOpen size={18} aria-hidden="true" />
              <span>Notes & Resources</span>
            </Link>
          </li>
          <li>
            <Link to="/ai" className="nav-link" onClick={closeMobilePopover}>
              <Sparkles size={18} aria-hidden="true" />
              <span>AI Assistant</span>
            </Link>
          </li>
          <li>
            <Link to="/notifications" className="nav-link" onClick={closeMobilePopover}>
              <Bell size={18} aria-hidden="true" />
              <span>Notifications {unreadNotifications > 0 ? `(${unreadNotifications})` : ''}</span>
            </Link>
          </li>
          <li>
            <Link to="/profile" className="nav-link" onClick={closeMobilePopover}>
              <UserIcon size={18} aria-hidden="true" />
              <span>Profile</span>
            </Link>
          </li>
          <li>
            <Link to="/settings" className="nav-link" onClick={closeMobilePopover}>
              <Settings size={18} aria-hidden="true" />
              <span>Settings</span>
            </Link>
          </li>
          {isAdmin && (
            <li>
              <Link to="/admin" className="nav-link" onClick={closeMobilePopover}>
                <Shield size={18} aria-hidden="true" />
                <span>Admin</span>
              </Link>
            </li>
          )}
        </ul>
      </div>

      <AIChatDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
      <CallOverlay />
    </>
  );
}
