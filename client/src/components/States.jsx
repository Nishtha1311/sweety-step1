import { Icon } from './Icons.jsx';
import { glucoseStatus } from '../lib.js';

export function Spinner({ label = 'Loading' }) {
  return <span className="spinner" role="status" aria-label={label} />;
}

export function PageSpinner() {
  return <div className="page-spinner"><Spinner /></div>;
}

// Placeholder blocks shown while data loads, sized like the content they replace.
export function Skeleton({ height = 16, width = '100%', className = '' }) {
  return <span className={`skeleton ${className}`} style={{ height, width }} aria-hidden="true" />;
}

export function EmptyState({ icon = 'drop', title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-state__icon"><Icon name={icon} size={24} /></span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="error-state" role="alert">
      <Icon name="alert" />
      <div>
        <strong>Couldn&apos;t load this data.</strong>
        <p>{error?.message ?? 'Something went wrong.'}</p>
      </div>
      {onRetry && <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

// Status is always shown as text plus color, never color alone.
export function StatusBadge({ value }) {
  const status = glucoseStatus(value);
  return <span className={`badge badge--${status.key}`}>{status.label}</span>;
}
