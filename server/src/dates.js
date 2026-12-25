// Today's date as YYYY-MM-DD in the server's timezone (set TZ to change it).
// shortcut: "today" is the server's day, not the user's; send the client's timezone if users span timezones.
export const today = () => new Date().toLocaleDateString('en-CA');

// True only for a real calendar date in YYYY-MM-DD form (rejects 2025-02-30).
export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}


// The YYYY-MM month before the month of a YYYY-MM-DD date (January → December of the previous year).
export function previousMonth(date) {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

// Last calendar day of a YYYY-MM month, as YYYY-MM-DD.
export function lastDayOfMonth(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
}
