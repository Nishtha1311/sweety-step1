import { useEffect, useState } from 'react';
import { useApi } from '../api.js';
import { Icon } from '../components/Icons.jsx';
import { ReadingsTable, useReadingActions } from '../components/ReadingActions.jsx';
import { SlotBars } from '../components/SlotBars.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { EmptyState, ErrorState, Skeleton } from '../components/States.jsx';
import { TrendChart } from '../components/TrendChart.jsx';
import { addDays, addMonths, formatDate, formatNumber, lastDayOfMonth, todayISO } from '../lib.js';

const TYPES = [
  { key: 'daily', label: 'Daily' },
  { key: 'month-to-date', label: 'Month to date' },
  { key: 'monthly', label: 'Monthly' },
];

const clampDate = (d) => (d > todayISO() ? todayISO() : d);

export function Reports() {
  useEffect(() => { document.title = 'Reports · Sweety'; }, []);
  const [type, setType] = useState('daily');
  const [date, setDate] = useState(todayISO());
  const { data, error, loading, reload } = useApi(`/reports/${type}?date=${date}`);
  const actions = useReadingActions(reload);
  const s = data?.summary;
  const ready = data && data.type === type;

  // All three reports use one selected date (as in the brief): daily = that day, month-to-date = 1st → that day,
  // monthly = the whole previous month (selected 15 Oct 2026 → 1 Sep – 30 Sep 2026).
  const previousMonth = addMonths(date.slice(0, 7), -1);
  const shortDate = (iso) => formatDate(iso, { day: 'numeric', month: 'short' });
  const periodLabel = type === 'daily' ? formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : type === 'monthly' ? `${shortDate(`${previousMonth}-01`)} – ${formatDate(lastDayOfMonth(previousMonth))}`
      : `${shortDate(`${date.slice(0, 7)}-01`)} – ${formatDate(date)}`;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Reports</h1>
          <p className="muted">Averages, ranges and time in range, calculated from your readings.</p>
        </div>
      </header>

      <div className="card toolbar toolbar--report">
        <div className="segmented" role="group" aria-label="Report period">
          {TYPES.map((t) => (
            <button key={t.key} type="button" aria-pressed={type === t.key} onClick={() => setType(t.key)}>{t.label}</button>
          ))}
        </div>
        <div className="month-picker">
          <button type="button" className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><Icon name="left" /></button>
          <label>
            <span className="sr-only">Selected date</span>
            <input type="date" className="input input--sm" value={date} max={todayISO()}
              onChange={(e) => e.target.value && setDate(clampDate(e.target.value))} />
          </label>
          <button type="button" className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= todayISO()} aria-label="Next day"><Icon name="right" /></button>
        </div>
      </div>

      <h2 className="period-title">{periodLabel}</h2>

      {error ? <ErrorState error={error} onRetry={reload} /> : (
        <>
          <section className="stats stats--6" aria-label="Report summary" aria-busy={loading}>
            <StatCard icon="drop" label="Average" value={formatNumber(s?.average)} unit="mg/dL" loading={!ready} />
            <StatCard icon="trend" label="Lowest" value={formatNumber(s?.min)} unit="mg/dL" loading={!ready} />
            <StatCard icon="trend" label="Highest" value={formatNumber(s?.max)} unit="mg/dL" loading={!ready} />
            <StatCard icon="target" label="Time in range" value={formatNumber(s?.inRangePercent)} unit="%" loading={!ready} />
            <StatCard icon="list" label="Readings" value={s?.count ?? '—'} loading={!ready} />
            <StatCard icon="calendar" label="Days logged" value={s?.daysLogged ?? '—'} loading={!ready} />
          </section>

          {!ready ? <Skeleton height={280} className="card" /> : s.count === 0 ? (
            <section className="card">
              <EmptyState icon="chart" title="No readings for this period"
                action={<button type="button" className="btn btn--primary" onClick={() => actions.add(type === 'daily' ? { date } : undefined)}><Icon name="plus" size={18} /> Add a reading</button>}>
                Choose another date or add a reading to see this report.
              </EmptyState>
            </section>
          ) : type === 'daily' ? (
            <section className="card" aria-labelledby="daily-readings">
              <div className="card__header"><h2 id="daily-readings">Readings</h2></div>
              <ReadingsTable readings={data.readings} actions={actions} showDate={false} />
            </section>
          ) : (
            <>
              <div className="grid-2">
                <section className="card" aria-labelledby="report-trend">
                  <div className="card__header">
                    <div><h2 id="report-trend">Daily average</h2><p className="muted">Each point is one day&apos;s average</p></div>
                  </div>
                  <TrendChart points={data.days.map((d) => ({ date: d.date, value: d.average, count: d.count }))}
                    from={data.from} to={data.to > todayISO() ? todayISO() : data.to} label={`Daily average, ${periodLabel}`} />
                </section>
                <section className="card" aria-labelledby="report-slots">
                  <div className="card__header">
                    <div><h2 id="report-slots">By time of day</h2><p className="muted">Average per slot</p></div>
                  </div>
                  <SlotBars bySlot={data.bySlot} />
                </section>
              </div>
              <section className="card" aria-labelledby="report-days">
                <div className="card__header"><h2 id="report-days">Day by day</h2></div>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col" className="num">Readings</th>
                        <th scope="col" className="num">Average</th>
                        <th scope="col" className="num">Lowest</th>
                        <th scope="col" className="num">Highest</th>
                        <th scope="col" className="num">In range</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.days].reverse().map((d) => (
                        <tr key={d.date}>
                          <td data-label="Date">{formatDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                          <td data-label="Readings" className="num">{d.count}</td>
                          <td data-label="Average" className="num"><strong>{formatNumber(d.average)}</strong></td>
                          <td data-label="Lowest" className="num">{d.min}</td>
                          <td data-label="Highest" className="num">{d.max}</td>
                          <td data-label="In range" className="num">{formatNumber(d.inRangePercent)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}
      {actions.dialogs}
    </>
  );
}
