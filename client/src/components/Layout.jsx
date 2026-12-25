import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Icon } from './Icons.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'grid', end: true },
  { to: '/readings', label: 'Readings', icon: 'list' },
  { to: '/reports', label: 'Reports', icon: 'chart' },
];

export function Brand() {
  return (
    <span className="brand">
      <span className="brand__mark"><Icon name="drop" size={18} /></span>
      Sweety
    </span>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    await logout().catch(() => {});
    navigate('/login', { replace: true });
  }

  const initials = user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Main">
          <ul className="nav">
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end} className="nav__link">
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="user-card">
          <span className="avatar" aria-hidden="true">{initials}</span>
          <span className="user-card__text">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </span>
          <button type="button" className="icon-btn" onClick={handleLogout} disabled={signingOut} aria-label="Sign out" title="Sign out">
            <Icon name="logout" />
          </button>
        </div>
      </aside>
      <main id="main" className="main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
