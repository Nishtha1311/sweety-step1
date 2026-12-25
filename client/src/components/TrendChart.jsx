import { useLayoutEffect, useRef, useState } from 'react';
import { TARGET, daysBetween, formatDate, formatNumber } from '../lib.js';

const HEIGHT = 240;
const PAD = { top: 16, right: 16, bottom: 28, left: 40 };

// Tracks an element's width so the SVG is drawn at real pixel size (text never stretches).
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceTicks(min, max) {
  const step = max - min > 300 ? 100 : 50;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);
  return ticks;
}

// Daily-average line over a date range, with the target band shaded and a hover crosshair.
// points: [{ date, value, count }] sorted by date; from/to: YYYY-MM-DD x-axis bounds.
export function TrendChart({ points, from, to, label }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);

  const span = Math.max(daysBetween(from, to), 1);
  const values = points.map((p) => p.value);
  const yMin = Math.min(50, ...values.map((v) => Math.floor((v - 10) / 50) * 50));
  const yMax = Math.max(250, ...values.map((v) => Math.ceil((v + 10) / 50) * 50));
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (date) => PAD.left + (daysBetween(from, date) / span) * innerW;
  const y = (v) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;

  const xTickCount = Math.min(span, width < 480 ? 3 : 5);
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Math.round((span * i) / xTickCount));
    return d.toISOString().slice(0, 10);
  });

  function handleMove(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    let nearest = null;
    for (const p of points) {
      if (!nearest || Math.abs(x(p.date) - px) < Math.abs(x(nearest.date) - px)) nearest = p;
    }
    setHover(nearest);
  }

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p.value)}`).join(' ');
  const summary = points.length
    ? `${label}: ${points.length} days with readings between ${formatDate(from)} and ${formatDate(to)}. Daily averages range from ${Math.min(...values)} to ${Math.max(...values)} mg/dL.`
    : `${label}: no readings.`;

  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="img" aria-label={summary}>
          <rect className="chart__band" x={PAD.left} width={innerW} y={y(TARGET.high)} height={y(TARGET.low) - y(TARGET.high)} />
          <text className="chart__band-label" x={PAD.left + 6} y={y(TARGET.low) - 6}>
            Target {TARGET.low}–{TARGET.high}
          </text>
          {niceTicks(yMin, yMax).map((t) => (
            <g key={t}>
              <line className="chart__grid" x1={PAD.left} x2={PAD.left + innerW} y1={y(t)} y2={y(t)} />
              <text className="chart__tick" x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{t}</text>
            </g>
          ))}
          {xTicks.map((d, i) => (
            <text key={d} className="chart__tick" x={x(d)} y={HEIGHT - 8}
              textAnchor={i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'}>
              {formatDate(d, { day: 'numeric', month: 'short' })}
            </text>
          ))}
          {hover && <line className="chart__crosshair" x1={x(hover.date)} x2={x(hover.date)} y1={PAD.top} y2={PAD.top + innerH} />}
          <path className="chart__line" d={path} />
          {points.map((p) => (
            <circle key={p.date} className="chart__dot" cx={x(p.date)} cy={y(p.value)} r={hover?.date === p.date ? 6 : 4} />
          ))}
          {/* Hit area larger than the marks so hovering anywhere in the plot finds the nearest day. */}
          {points.length > 0 && (
            <rect x={PAD.left - 8} y={0} width={innerW + 16} height={HEIGHT} fill="transparent"
              onPointerMove={handleMove} onPointerLeave={() => setHover(null)} />
          )}
        </svg>
      )}
      {hover && (
        <div className="chart__tooltip" style={{ left: Math.min(Math.max(x(hover.date), 70), width - 70), top: y(hover.value) }}>
          <span>{formatDate(hover.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <strong>{formatNumber(hover.value)} mg/dL</strong>
          <span>{hover.count} reading{hover.count === 1 ? '' : 's'} · daily avg</span>
        </div>
      )}
    </div>
  );
}
