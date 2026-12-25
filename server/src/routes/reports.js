import { Router } from 'express';
import { pool } from '../db.js';
import { HttpError } from '../errors.js';
import { isValidDate, lastDayOfMonth, previousMonth, today } from '../dates.js';
import { READING_COLUMNS, SLOTS, SLOT_ORDER } from './readings.js';

// Target range used for "time in range" (mg/dL), the common clinical target for people with diabetes.
export const TARGET_RANGE = { low: 70, high: 180 };

const round1 = (n) => Math.round(n * 10) / 10;

export function summarize(readings) {
  const values = readings.map((r) => r.value);
  if (!values.length) return { count: 0, average: null, min: null, max: null, inRangePercent: null };
  const inRange = values.filter((v) => v >= TARGET_RANGE.low && v <= TARGET_RANGE.high).length;
  return {
    count: values.length,
    average: round1(values.reduce((sum, v) => sum + v, 0) / values.length),
    min: Math.min(...values),
    max: Math.max(...values),
    inRangePercent: round1((inRange / values.length) * 100),
  };
}

// One report shape for every period: overall summary, per-slot summary and per-day summary.
async function buildReport(userId, type, from, to) {
  const { rows: readings } = await pool.query(
    `SELECT ${READING_COLUMNS} FROM readings
      WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
      ORDER BY reading_date, ${SLOT_ORDER}`,
    [userId, from, to],
  );
  const dates = [...new Set(readings.map((r) => r.date))];
  return {
    type,
    from,
    to,
    targetRange: TARGET_RANGE,
    summary: { ...summarize(readings), daysLogged: dates.length },
    bySlot: Object.fromEntries(SLOTS.map((slot) => [slot, summarize(readings.filter((r) => r.slot === slot))])),
    days: dates.map((date) => ({ date, ...summarize(readings.filter((r) => r.date === date)) })),
    readings,
  };
}

function parseDateParam(value) {
  const date = value ?? today();
  if (!isValidDate(date)) throw new HttpError(400, 'Please enter a valid date (YYYY-MM-DD).');
  if (date > today()) throw new HttpError(400, 'Date cannot be in the future.');
  return date;
}

export const reportsRouter = Router();

// GET /api/reports/daily?date=YYYY-MM-DD (default today)
reportsRouter.get('/daily', async (req, res) => {
  const date = parseDateParam(req.query.date);
  res.json(await buildReport(req.user.id, 'daily', date, date));
});

// GET /api/reports/month-to-date?date=YYYY-MM-DD (default today): 1st of that month up to the date.
reportsRouter.get('/month-to-date', async (req, res) => {
  const date = parseDateParam(req.query.date);
  res.json(await buildReport(req.user.id, 'month-to-date', `${date.slice(0, 7)}-01`, date));
});

// GET /api/reports/monthly?date=YYYY-MM-DD (default today): the whole month BEFORE the selected date's month,
// as the brief specifies (selected 15 Oct 2026 → 1 Sep – 30 Sep 2026).
reportsRouter.get('/monthly', async (req, res) => {
  const month = previousMonth(parseDateParam(req.query.date));
  res.json(await buildReport(req.user.id, 'monthly', `${month}-01`, lastDayOfMonth(month)));
});
