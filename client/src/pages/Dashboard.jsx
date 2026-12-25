import { useCallback, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Icon } from '../components/Icons.jsx';
import { useReadingActions } from '../components/ReadingActions.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { EmptyState, ErrorState, Skeleton, StatusBadge } from '../components/States.jsx';
import { TrendChart } from '../components/TrendChart.jsx';
import { MAX_PER_DAY, SLOTS, SLOT_LABELS, addDays, dailyAverages, formatDate, formatNumber, todayISO } from '../lib.js';

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function Dashboard() {
  useEffect(() => { document.title = 'Dashboard · Sweety'; }, []);
  const { user } = useAuth();
  const today = todayISO();
  const trendFrom = addDays(today, -29);

  const daily = useApi(`/reports/daily?date=${today}`);
  const mtd = useApi(`/reports/month-to-date?date=${today}`);
  const recent = useApi(`/readings?from=${trendFrom}&to=${today}`);
  const reloadAll = useCallback(() => { daily.reload(); mtd.reload(); recent.reload(); }, [daily.reload, mtd.reload, recent.reload]);
  const actions = useReadingActions(reloadAll);

  const todaySummary = daily.data?.summary;
  const monthSummary = mtd.data?.summary;
  const todayBySlot = Object.fromEntries((daily.data?.readings ?? []).map((r) => [r.slot, r]));
  const dayOfMonth = Number(today.slice(8));
  const recentReadings = recent.data?.readings ?? [];

  return (
    <>
      <header className="page-header">
        <div>
          <h1>{greeting()}, {user.name.split(' ')[0]}</h1>
          <p className="muted">{formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => actions.add({ slot: SLOTS.find((s) => !todayBySlot[s.value])?.value })}>
          <Icon name="plus" size={18} /> Add reading
        </button>
      </header>

      {(daily.error || mtd.error) && <ErrorState error={daily.error ?? mtd.error} onRetry={reloadAll} />}

      <section className="stats" aria-label="Summary">
        <StatCard icon="drop" label="Today's average" loading={daily.loading && !daily.data}
          value={formatNumber(todaySummary?.average)} unit="mg/dL"
          hint={`${todaySummary?.count ?? 0} of ${MAX_PER_DAY} readings logged`} />
        <StatCard icon="calendar" label="Month-to-date average" loading={mtd.loading && !mtd.data}
          value={formatNumber(monthSummary?.average)} unit="mg/dL"
          hint={monthSummary?.count ? `Lowest ${monthSummary.min} · Highest ${monthSummary.max}` : 'No readings this month yet'} />
        <StatCard icon="target" label="Time in range (month)" loading={mtd.loading && !mtd.data}
          value={formatNumber(monthSummary?.inRangePercent)} unit="%"
          hint="Readings between 70–180 mg/dL" />
        <StatCard icon="trend" label="Days logged (month)" loading={mtd.loading && !mtd.data}
          value={monthSummary ? monthSummary.daysLogged : '—'} unit={`/ ${dayOfMonth}`}
          hint={`${monthSummary?.count ?? 0} readings so far`} />
      </section>

      <div className="grid-2">
        <section className="card" aria-labelledby="trend-title">
          <div className="card__header">
            <div>
              <h2 id="trend-title">Last 30 days</h2>
              <p className="muted">Daily average glucose</p>
            </div>
            <Link to="/reports" className="link">View reports</Link>
          </div>
          {recent.error ? <ErrorState error={recent.error} onRetry={recent.reload} />
            : recent.loading && !recent.data ? <Skeleton height={240} />
              : recentReadings.length === 0 ? (
                <EmptyState icon="trend" title="No trend yet">Add readings to see your daily averages over time.</EmptyState>
              ) : <TrendChart points={dailyAverages(recentReadings)} from={trendFrom} to={today} label="Daily average, last 30 days" />}
        </section>

        <section className="card" aria-labelledby="today-title">
          <div className="card__header">
            <div>
              <h2 id="today-title">Today</h2>
              <p className="muted">{todaySummary?.count ?? 0} of {MAX_PER_DAY} slots logged</p>
            </div>
          </div>
          {daily.loading && !daily.data ? (
            <div className="stack">{SLOTS.map((s) => <Skeleton key={s.value} height={56} />)}</div>
          ) : (
            <ul className="slot-list">
              {SLOTS.map((slot) => {
                const reading = todayBySlot[slot.value];
                return (
                  <li key={slot.value} className={`slot-item ${reading ? 'slot-item--done' : ''}`}>
                    <span className="slot-item__check" aria-hidden="true">{reading && <Icon name="check" size={14} />}</span>
                    <span className="slot-item__label">{slot.label}</span>
                    {reading ? (
                      <>
                        <span className="slot-item__value"><strong>{reading.value}</strong> <span className="muted">mg/dL</span></span>
                        <StatusBadge value={reading.value} />
                        <button type="button" className="icon-btn" onClick={() => actions.edit(reading)} aria-label={`Edit ${slot.label} reading`}>
                          <Icon name="edit" size={18} />
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => actions.add({ date: today, slot: slot.value })}
                        aria-label={`Add ${slot.label} reading`}>
                        <Icon name="plus" size={16} /> Add
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="recent-title">
        <div className="card__header">
          <div>
            <h2 id="recent-title">Recent readings</h2>
            <p className="muted">Your latest entries</p>
          </div>
          <Link to="/readings" className="link">View all</Link>
        </div>
        {recent.loading && !recent.data ? (
          <div className="stack">{[0, 1, 2].map((i) => <Skeleton key={i} height={44} />)}</div>
        ) : recentReadings.length === 0 ? (
          <EmptyState title="No readings yet"
            action={<button type="button" className="btn btn--primary" onClick={() => actions.add()}><Icon name="plus" size={18} /> Add your first reading</button>}>
            Log a glucose reading to start building your history.
          </EmptyState>
        ) : (
          <ul className="recent-list">
            {recentReadings.slice(0, 6).map((r) => (
              <li key={r.id}>
                <span className="recent-list__date">{formatDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="recent-list__slot">{SLOT_LABELS[r.slot]}</span>
                <span className="recent-list__value"><strong>{r.value}</strong> <span className="muted">mg/dL</span></span>
                <StatusBadge value={r.value} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {actions.dialogs}
    </>
  );
}
