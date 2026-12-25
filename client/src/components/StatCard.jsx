import { Icon } from './Icons.jsx';
import { Skeleton } from './States.jsx';

export function StatCard({ icon, label, value, unit, hint, loading }) {
  return (
    <div className="stat-card">
      <div className="stat-card__label">
        <span className="stat-card__icon"><Icon name={icon} size={18} /></span>
        {label}
      </div>
      {loading ? (
        <Skeleton height={32} width="60%" />
      ) : (
        <div className="stat-card__value">
          {value}
          {unit && value !== '—' && <span className="stat-card__unit">{unit}</span>}
        </div>
      )}
      {hint && <div className="stat-card__hint">{loading ? <Skeleton height={12} width="80%" /> : hint}</div>}
    </div>
  );
}
