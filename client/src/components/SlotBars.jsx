import { SLOTS, formatNumber } from '../lib.js';

// Average per slot as horizontal bars, each directly labelled with its value.
// bySlot: { fasting: { count, average, ... }, ... } as returned by the reports API.
export function SlotBars({ bySlot }) {
  const max = Math.max(250, ...SLOTS.map((s) => bySlot[s.value].average ?? 0));
  return (
    <ul className="slot-bars">
      {SLOTS.map(({ value, label }) => {
        const stats = bySlot[value];
        return (
          <li key={value}>
            <div className="slot-bars__head">
              <span>{label}</span>
              <span>
                <strong>{stats.average == null ? '—' : `${formatNumber(stats.average)} mg/dL`}</strong>
                <span className="muted"> · {stats.count} reading{stats.count === 1 ? '' : 's'}</span>
              </span>
            </div>
            <div className="slot-bars__track">
              {stats.average != null && <span className="slot-bars__fill" style={{ width: `${(stats.average / max) * 100}%` }} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
