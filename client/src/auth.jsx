import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { api, setUnauthorizedHandler } from './api.js';
import { PageSpinner } from './components/States.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // undefined = still checking the session, null = signed out.
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api('/auth/me').then((data) => setUser(data.user), () => setUser(null));
  }, []);

  const value = useMemo(() => ({
    user,
    async login(email, password) {
      const data = await api('/auth/login', { method: 'POST', body: { email, password } });
      setUser(data.user);
    },
    async register(fields) {
      const data = await api('/auth/register', { method: 'POST', body: fields });
      setUser(data.user);
    },
    async logout() {
      try {
        await api('/auth/logout', { method: 'POST' });
      } finally {
        setUser(null);
      }
    },
  }), [user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// Layout route: renders children only for signed-in users, otherwise redirects to /login
// and remembers where the user was going.
export function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <PageSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

// Layout route for /login and /register: signed-in users go straight to the app.
export function GuestOnly() {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <PageSpinner />;
  if (user) return <Navigate to={location.state?.from ?? '/'} replace />;
  return <Outlet />;
}
