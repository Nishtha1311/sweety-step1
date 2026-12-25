// Mirrors the backend rules in server/src/routes/readings.js. The server is the source of truth;
// these exist only to give instant feedback in forms.
export const SLOTS = [
  { value: 'fasting', label: 'Morning (fasting)' },
  { value: 'after_breakfast', label: 'After breakfast' },
  { value: 'after_lunch', label: 'After lunch' },
  { value: 'after_dinner', label: 'After dinner' },
];
export const SLOT_LABELS = Object.fromEntries(SLOTS.map((s) => [s.value, s.label]));
export const MIN_VALUE = 40;
export const MAX_VALUE = 600;
export const MAX_PER_DAY = 4;
export const TARGET = { low: 70, high: 180 };

// Dates are plain YYYY-MM-DD strings in the user's local timezone.
export const todayISO = () => new Date().toLocaleDateString('en-CA');
export const currentMonth = () => todayISO().slice(0, 7);

export function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function lastDayOfMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

// Days between two YYYY-MM-DD dates (b - a).
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export const formatDate = (iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, options);

export const formatMonth = (month) => formatDate(`${month}-01`, { month: 'long', year: 'numeric' });

export const formatNumber = (value) =>
  value == null ? '—' : value.toLocaleString(undefined, { maximumFractionDigits: 1 });

export function glucoseStatus(value) {
  if (value < TARGET.low) return { key: 'low', label: 'Low' };
  if (value > TARGET.high) return { key: 'high', label: 'High' };
  return { key: 'ok', label: 'In range' };
}

// Returns { field: message } for a reading form; empty object when valid.
export function validateReading({ date, slot, value }) {
  const errors = {};
  // Same wording as the server and the assignment brief.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) errors.date = 'Please enter a valid date (YYYY-MM-DD).';
  else if (date > todayISO()) errors.date = 'Date cannot be in the future.';
  if (!SLOT_LABELS[slot]) errors.slot = 'Please choose a time slot.';
  const number = Number(value);
  if (value === '' || value == null) errors.value = 'Please enter a glucose value.';
  else if (!Number.isInteger(number) || number < MIN_VALUE || number > MAX_VALUE) errors.value = `Value must be between ${MIN_VALUE} and ${MAX_VALUE} mg/dl.`;
  return errors;
}

// Daily averages from a list of readings, oldest first: [{ date, value, count }].
export function dailyAverages(readings) {
  const byDate = new Map();
  for (const r of readings) {
    const entry = byDate.get(r.date) ?? { sum: 0, count: 0 };
    entry.sum += r.value;
    entry.count += 1;
    byDate.set(r.date, entry);
  }
  return [...byDate.entries()]
    .map(([date, { sum, count }]) => ({ date, value: Math.round((sum / count) * 10) / 10, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
