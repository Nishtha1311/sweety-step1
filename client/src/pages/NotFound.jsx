import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../components/Layout.jsx';

export function NotFound() {
  useEffect(() => { document.title = 'Page not found · Sweety'; }, []);
  return (
    <main className="not-found">
      <Brand />
      <p className="not-found__code">404</p>
      <h1>Page not found</h1>
      <p className="muted">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
      <Link to="/" className="btn btn--primary">Back to dashboard</Link>
    </main>
  );
}
