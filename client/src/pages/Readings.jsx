import { useEffect, useState } from 'react';
import { useApi } from '../api.js';
import { Icon } from '../components/Icons.jsx';
import { ReadingsTable, useReadingActions } from '../components/ReadingActions.jsx';
import { EmptyState, ErrorState, Skeleton } from '../components/States.jsx';
import { addMonths, currentMonth, formatMonth, formatNumber, lastDayOfMonth } from '../lib.js';

export function Readings() {
  useEffect(() => { document.title = 'Readings · Sweety'; }, []);
  const [month, setMonth] = useState(currentMonth());
  const { data, error, loading, reload } = useApi(`/readings?from=${month}-01&to=${lastDayOfMonth(month)}`);
  const actions = useReadingActions(reload);

  const readings = data?.readings ?? [];
  const average = readings.length ? readings.reduce((s, r) => s + r.value, 0) / readings.length : null;
  const isCurrent = month >= currentMonth();

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Readings</h1>
          <p className="muted">View, add, edit and delete your glucose readings.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => actions.add()}>
          <Icon name="plus" size={18} /> Add reading
        </button>
      </header>

      <section className="card" aria-labelledby="readings-title">
        <div className="toolbar">
          <div className="month-picker">
            <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
              <Icon name="left" />
            </button>
            <h2 id="readings-title" className="month-picker__label">{formatMonth(month)}</h2>
            <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={isCurrent} aria-label="Next month">
              <Icon name="right" />
            </button>
          </div>
          <label className="toolbar__month">
            <span className="sr-only">Jump to month</span>
            <input type="month" className="input input--sm" value={month} max={currentMonth()}
              onChange={(e) => e.target.value && setMonth(e.target.value > currentMonth() ? currentMonth() : e.target.value)} />
          </label>
          {data && readings.length > 0 && (
            <p className="toolbar__meta">
              {readings.length} reading{readings.length === 1 ? '' : 's'} · average <strong>{formatNumber(Math.round(average * 10) / 10)} mg/dL</strong>
            </p>
          )}
        </div>

        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <div className="stack" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={44} />)}</div>
        ) : readings.length === 0 ? (
          <EmptyState title={`No readings in ${formatMonth(month)}`}
            action={<button type="button" className="btn btn--primary" onClick={() => actions.add()}><Icon name="plus" size={18} /> Add a reading</button>}>
            Readings you log for this month will appear here.
          </EmptyState>
        ) : (
          <ReadingsTable readings={readings} actions={actions} />
        )}
      </section>
      {actions.dialogs}
    </>
  );
}
