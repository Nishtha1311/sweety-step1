import { Route, Routes } from 'react-router-dom';
import { AuthProvider, GuestOnly, RequireAuth } from './auth.jsx';
import { Layout } from './components/Layout.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { Login, Register } from './pages/Auth.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { Readings } from './pages/Readings.jsx';
import { Reports } from './pages/Reports.jsx';
import { NotFound } from './pages/NotFound.jsx';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>
          <Route element={<RequireAuth />}>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="/readings" element={<Readings />} />
              <Route path="/reports" element={<Reports />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
