import { before, after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pool } from '../src/db.js';
import { app } from '../src/app.js';
import { lastDayOfMonth, previousMonth, today } from '../src/dates.js';

// These tests wipe every table, so refuse to run against anything but a *_test database.
const dbName = new URL(process.env.DATABASE_URL ?? 'postgres://x/none').pathname.slice(1);
if (!dbName.endsWith('_test')) {
  throw new Error(`Refusing to run tests against database "${dbName}". Point DATABASE_URL at a *_test database.`);
}

let server;
let baseUrl;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

beforeEach(async () => {
  await pool.query('TRUNCATE users, sessions, readings RESTART IDENTITY CASCADE');
});

// A tiny HTTP client that keeps the session cookie between requests, like a browser.
function client() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(baseUrl + path, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = res.headers.getSetCookie()[0];
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, setCookie };
  };
}

const USER = { name: 'Asha Rao', email: 'asha@example.com', password: 'correct-horse-1' };

async function signedInClient(user = USER) {
  const api = client();
  const res = await api('POST', '/api/auth/register', user);
  assert.equal(res.status, 201);
  return api;
}

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

describe('auth', () => {
  test('register returns the user, sets an httpOnly session cookie and never returns the hash', async () => {
    const api = client();
    const res = await api('POST', '/api/auth/register', { ...USER, email: '  Asha@Example.COM ' });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.user, { id: 1, name: 'Asha Rao', email: 'asha@example.com' });
    assert.match(res.setCookie, /HttpOnly/i);
    assert.match(res.setCookie, /SameSite=Strict/i);

    const me = await api('GET', '/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'asha@example.com');

    const { rows: [row] } = await pool.query('SELECT password_hash FROM users');
    assert.match(row.password_hash, /^\$2[aby]\$12\$/); // bcrypt, cost 12
    assert.ok(!row.password_hash.includes(USER.password));
  });

  test('register validates fields', async () => {
    const res = await client()('POST', '/api/auth/register', { name: ' ', email: 'not-an-email', password: 'short' });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.details).sort(), ['email', 'name', 'password']);
  });

  test('register rejects a duplicate email (case-insensitive)', async () => {
    await signedInClient();
    const res = await client()('POST', '/api/auth/register', { ...USER, email: 'ASHA@example.com' });
    assert.equal(res.status, 409);
  });

  test('login succeeds with correct credentials', async () => {
    await signedInClient();
    const api = client();
    const res = await api('POST', '/api/auth/login', { email: USER.email, password: USER.password });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, USER.email);
    assert.equal((await api('GET', '/api/auth/me')).status, 200);
  });

  test('login fails with a wrong password or unknown email, with the same message', async () => {
    await signedInClient();
    const wrong = await client()('POST', '/api/auth/login', { email: USER.email, password: 'wrong-password' });
    const unknown = await client()('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'whatever1' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error, unknown.body.error);
  });

  test('login is rate limited after repeated failures', async () => {
    await signedInClient();
    const api = client();
    const email = 'limit@example.com';
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await api('POST', '/api/auth/login', { email, password: 'bad-password' })).status, 401);
    }
    assert.equal((await api('POST', '/api/auth/login', { email, password: 'bad-password' })).status, 429);
  });

  test('protected routes reject missing and forged sessions', async () => {
    assert.equal((await client()('GET', '/api/readings')).status, 401);
    const forged = await fetch(`${baseUrl}/api/readings`, { headers: { Cookie: 'sid=forged-token' } });
    assert.equal(forged.status, 401);
  });

  test('logout revokes the session on the server', async () => {
    const api = await signedInClient();
    const { rows: [{ count: before }] } = await pool.query('SELECT count(*)::int FROM sessions');
    assert.equal(before, 1);
    assert.equal((await api('POST', '/api/auth/logout')).status, 204);
    const { rows: [{ count: afterLogout }] } = await pool.query('SELECT count(*)::int FROM sessions');
    assert.equal(afterLogout, 0);
    assert.equal((await api('GET', '/api/readings')).status, 401);
  });

  test('/me reports a signed-out visitor as user null', async () => {
    const res = await client()('GET', '/api/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.body.user, null);
  });

  test('malformed JSON returns 400', async () => {
    assert.equal((await client()('POST', '/api/auth/login', '{bad json')).status, 400);
  });
});

describe('readings', () => {
  const reading = { date: '2025-03-10', slot: 'fasting', value: 110 };

  test('create, list, update and delete a reading', async () => {
    const api = await signedInClient();

    const created = await api('POST', '/api/readings', reading);
    assert.equal(created.status, 201);
    assert.deepEqual({ ...created.body.reading, createdAt: undefined }, { id: 1, ...reading, createdAt: undefined });

    const list = await api('GET', '/api/readings');
    assert.equal(list.body.readings.length, 1);

    const updated = await api('PUT', '/api/readings/1', { ...reading, slot: 'after_lunch', value: 175 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.reading.value, 175);
    assert.equal(updated.body.reading.slot, 'after_lunch');

    assert.equal((await api('DELETE', '/api/readings/1')).status, 204);
    assert.equal((await api('GET', '/api/readings')).body.readings.length, 0);
    assert.equal((await api('DELETE', '/api/readings/1')).status, 404);
  });

  test('accepts the boundary values 40 and 600', async () => {
    const api = await signedInClient();
    assert.equal((await api('POST', '/api/readings', { ...reading, value: 40 })).status, 201);
    assert.equal((await api('POST', '/api/readings', { ...reading, slot: 'after_lunch', value: 600 })).status, 201);
  });

  // Messages are the exact wording from the assignment brief.
  const RANGE = 'Value must be between 40 and 600 mg/dl.';
  const REQUIRED = 'Please enter a glucose value.';
  for (const [value, message] of [[39, RANGE], [601, RANGE], [120.5, RANGE], ['120', RANGE], [null, REQUIRED], [undefined, REQUIRED], ['', REQUIRED]]) {
    test(`rejects value ${JSON.stringify(value)} with "${message}"`, async () => {
      const api = await signedInClient();
      const res = await api('POST', '/api/readings', { ...reading, value });
      assert.equal(res.status, 400);
      assert.deepEqual(res.body, { error: message, details: { value: message } });
    });
  }

  for (const slot of ['lunch', 'FASTING', '', undefined]) {
    test(`rejects invalid slot ${JSON.stringify(slot)}`, async () => {
      const api = await signedInClient();
      const res = await api('POST', '/api/readings', { ...reading, slot });
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Please choose a valid time slot (fasting, after_breakfast, after_lunch, after_dinner).');
    });
  }

  test('rejects invalid and future dates, accepts today', async () => {
    const api = await signedInClient();
    for (const date of ['2025-02-30', '10-03-2025', addDays(today(), 1)]) {
      const res = await api('POST', '/api/readings', { ...reading, date });
      assert.equal(res.status, 400, date);
      assert.ok(res.body.details.date);
    }
    assert.equal((await api('POST', '/api/readings', { ...reading, date: addDays(today(), 1) })).body.error, 'Date cannot be in the future.');
    assert.equal((await api('POST', '/api/readings', { ...reading, date: today() })).status, 201);
  });

  test('rejects a duplicate slot on the same day, allows it on another day', async () => {
    const api = await signedInClient();
    await api('POST', '/api/readings', reading);
    const dup = await api('POST', '/api/readings', { ...reading, value: 150 });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error, 'You already have a Morning (fasting) reading for this date.');
    await api('POST', '/api/readings', { ...reading, slot: 'after_lunch' });
    const lunchDup = await api('POST', '/api/readings', { ...reading, slot: 'after_lunch' });
    assert.equal(lunchDup.body.error, 'You already have an After lunch reading for this date.');
    assert.equal((await api('POST', '/api/readings', { ...reading, date: '2025-03-11' })).status, 201);
  });

  test('rejects an update that would create a duplicate, allows re-saving the same slot', async () => {
    const api = await signedInClient();
    await api('POST', '/api/readings', reading);
    await api('POST', '/api/readings', { ...reading, slot: 'after_dinner' });
    assert.equal((await api('PUT', '/api/readings/2', { ...reading, slot: 'fasting' })).status, 409);
    assert.equal((await api('PUT', '/api/readings/2', { ...reading, slot: 'after_dinner', value: 99 })).status, 200);
  });

  test('allows at most four readings per day', async () => {
    const api = await signedInClient();
    for (const slot of ['fasting', 'after_breakfast', 'after_lunch', 'after_dinner']) {
      assert.equal((await api('POST', '/api/readings', { ...reading, slot })).status, 201);
    }
    const fifth = await api('POST', '/api/readings', reading);
    assert.equal(fifth.status, 409);
    assert.deepEqual(fifth.body, { error: 'You can add only 4 readings per day.' });
    const { rows: [{ count }] } = await pool.query('SELECT count(*)::int FROM readings');
    assert.equal(count, 4);
  });

  test('concurrent duplicate creates store only one reading', async () => {
    const api = await signedInClient();
    const results = await Promise.all(Array.from({ length: 5 }, () => api('POST', '/api/readings', reading)));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 4);
  });

  test('users cannot see or change each other\'s readings', async () => {
    const asha = await signedInClient();
    await asha('POST', '/api/readings', reading);
    const ravi = await signedInClient({ name: 'Ravi', email: 'ravi@example.com', password: 'another-pass-2' });
    assert.equal((await ravi('GET', '/api/readings')).body.readings.length, 0);
    assert.equal((await ravi('PUT', '/api/readings/1', reading)).status, 404);
    assert.equal((await ravi('DELETE', '/api/readings/1')).status, 404);
    // The same slot/day is free for a different user.
    assert.equal((await ravi('POST', '/api/readings', reading)).status, 201);
  });

  test('non-numeric ids return 404', async () => {
    const api = await signedInClient();
    assert.equal((await api('PUT', '/api/readings/abc', reading)).status, 404);
    assert.equal((await api('DELETE', '/api/readings/99999999999')).status, 404);
  });

  test('list filters by date range', async () => {
    const api = await signedInClient();
    for (const date of ['2025-02-28', '2025-03-01', '2025-03-31', '2025-04-01']) {
      await api('POST', '/api/readings', { ...reading, date });
    }
    const res = await api('GET', '/api/readings?from=2025-03-01&to=2025-03-31');
    assert.deepEqual(res.body.readings.map((r) => r.date), ['2025-03-31', '2025-03-01']);
    assert.equal((await api('GET', '/api/readings?from=nope')).status, 400);
  });
});

describe('reports', () => {
  // March 2025 data set (values chosen to make the arithmetic easy to check by hand).
  const DATA = [
    { date: '2025-02-28', slot: 'fasting', value: 300 }, // previous month: must never be counted
    { date: '2025-03-01', slot: 'fasting', value: 100 },
    { date: '2025-03-01', slot: 'after_lunch', value: 200 },
    { date: '2025-03-05', slot: 'fasting', value: 90 },
    { date: '2025-03-05', slot: 'after_breakfast', value: 150 },
    { date: '2025-03-05', slot: 'after_dinner', value: 60 },
    { date: '2025-03-20', slot: 'fasting', value: 120 },
    { date: '2025-04-01', slot: 'fasting', value: 500 }, // next month: must never be counted
  ];

  async function seeded() {
    const api = await signedInClient();
    for (const r of DATA) assert.equal((await api('POST', '/api/readings', r)).status, 201);
    return api;
  }

  test('daily report', async () => {
    const api = await seeded();
    const { status, body } = await api('GET', '/api/reports/daily?date=2025-03-05');
    assert.equal(status, 200);
    assert.equal(body.from, '2025-03-05');
    assert.equal(body.to, '2025-03-05');
    // 90, 150, 60 → avg 100, 2 of 3 in 70–180
    assert.deepEqual(body.summary, { count: 3, average: 100, min: 60, max: 150, inRangePercent: 66.7, daysLogged: 1 });
    assert.deepEqual(body.readings.map((r) => r.slot), ['fasting', 'after_breakfast', 'after_dinner']);
    assert.equal(body.bySlot.after_lunch.count, 0);
    assert.equal(body.bySlot.after_lunch.average, null);
  });

  test('daily report for a day without readings is empty, not an error', async () => {
    const api = await seeded();
    const { status, body } = await api('GET', '/api/reports/daily?date=2025-03-02');
    assert.equal(status, 200);
    assert.deepEqual(body.summary, { count: 0, average: null, min: null, max: null, inRangePercent: null, daysLogged: 0 });
  });

  test('month-to-date report covers the 1st up to the given date only', async () => {
    const api = await seeded();
    const { body } = await api('GET', '/api/reports/month-to-date?date=2025-03-05');
    assert.equal(body.from, '2025-03-01');
    assert.equal(body.to, '2025-03-05');
    // 100, 200, 90, 150, 60 → sum 600, avg 120; in range: 100, 90, 150 → 60%
    assert.deepEqual(body.summary, { count: 5, average: 120, min: 60, max: 200, inRangePercent: 60, daysLogged: 2 });
    assert.deepEqual(body.bySlot.fasting, { count: 2, average: 95, min: 90, max: 100, inRangePercent: 100 });
    assert.deepEqual(body.days.map((d) => [d.date, d.average]), [['2025-03-01', 150], ['2025-03-05', 100]]);
  });

  test('monthly report covers the whole month before the selected date', async () => {
    const api = await seeded();
    const { body } = await api('GET', '/api/reports/monthly?date=2025-04-15');
    assert.equal(body.from, '2025-03-01');
    assert.equal(body.to, '2025-03-31');
    // 100, 200, 90, 150, 60, 120 → sum 720, avg 120; in range: 100, 90, 150, 120 → 66.7%
    assert.deepEqual(body.summary, { count: 6, average: 120, min: 60, max: 200, inRangePercent: 66.7, daysLogged: 3 });
    assert.deepEqual(body.bySlot.fasting, { count: 3, average: 103.3, min: 90, max: 120, inRangePercent: 100 });
    assert.equal(body.days.length, 3);
  });

  test('monthly report matches the brief: selected 15 Oct 2026 → 1 Sep – 30 Sep 2026', async () => {
    const api = await signedInClient();
    for (const r of [
      { date: '2026-08-31', slot: 'fasting', value: 500 }, // excluded: August
      { date: '2026-09-01', slot: 'fasting', value: 101 },
      { date: '2026-09-01', slot: 'after_dinner', value: 190 },
      { date: '2026-09-30', slot: 'after_lunch', value: 140 },
      { date: '2026-10-01', slot: 'fasting', value: 45 }, // excluded: the selected month itself
    ]) assert.equal((await api('POST', '/api/readings', r)).status, 201);

    const { status, body } = await api('GET', '/api/reports/monthly?date=2026-10-15');
    assert.equal(status, 200);
    assert.equal(body.from, '2026-09-01');
    assert.equal(body.to, '2026-09-30');
    // 101, 190, 140 → sum 431, avg 143.666… → 143.7; in range: 101, 140 → 66.7%
    assert.deepEqual(body.summary, { count: 3, average: 143.7, min: 101, max: 190, inRangePercent: 66.7, daysLogged: 2 });

    // Same selected date for the other two reports, as in the brief's table.
    const mtd = (await api('GET', '/api/reports/month-to-date?date=2026-10-15')).body;
    assert.deepEqual([mtd.from, mtd.to, mtd.summary.count], ['2026-10-01', '2026-10-15', 1]);
    const daily = (await api('GET', '/api/reports/daily?date=2026-10-15')).body;
    assert.deepEqual([daily.from, daily.to, daily.summary.count], ['2026-10-15', '2026-10-15', 0]);
  });

  test('monthly report defaults to the month before today', async () => {
    const api = await signedInClient();
    const prev = previousMonth(today());
    await api('POST', '/api/readings', { date: lastDayOfMonth(prev), slot: 'fasting', value: 99 });
    const { body } = await api('GET', '/api/reports/monthly');
    assert.deepEqual([body.from, body.to, body.summary.count], [`${prev}-01`, lastDayOfMonth(prev), 1]);
  });

  test('monthly report with no readings returns nulls, not an error', async () => {
    const api = await signedInClient();
    const { status, body } = await api('GET', '/api/reports/monthly?date=2025-06-10');
    assert.equal(status, 200);
    assert.deepEqual(body.summary, { count: 0, average: null, min: null, max: null, inRangePercent: null, daysLogged: 0 });
    assert.deepEqual(body.days, []);
    assert.deepEqual(body.readings, []);
  });

  test('previousMonth rolls January back to December of the previous year', () => {
    assert.equal(previousMonth('2026-01-15'), '2025-12');
    assert.equal(previousMonth('2026-03-31'), '2026-02');
  });

  test('monthly report handles February in a leap year', async () => {
    const api = await signedInClient();
    const { body } = await api('GET', '/api/reports/monthly?date=2024-03-05');
    assert.equal(body.to, '2024-02-29');
  });

  test('reports only include the signed-in user\'s readings', async () => {
    await seeded();
    const ravi = await signedInClient({ name: 'Ravi', email: 'ravi@example.com', password: 'another-pass-2' });
    const { body } = await ravi('GET', '/api/reports/monthly?date=2025-04-01');
    assert.equal(body.summary.count, 0);
  });

  test('reports reject invalid and future periods', async () => {
    const api = await signedInClient();
    assert.equal((await api('GET', '/api/reports/daily?date=2025-13-01')).status, 400);
    assert.equal((await api('GET', `/api/reports/daily?date=${addDays(today(), 1)}`)).status, 400);
    assert.equal((await api('GET', `/api/reports/month-to-date?date=${addDays(today(), 1)}`)).status, 400);
    assert.equal((await api('GET', '/api/reports/monthly?date=2025-3-01')).status, 400);
    const future = await api('GET', `/api/reports/monthly?date=${addDays(today(), 1)}`);
    assert.deepEqual([future.status, future.body], [400, { error: 'Date cannot be in the future.' }]);
    assert.equal((await api('GET', '/api/reports/daily')).status, 200); // defaults to today
  });

  test('reports require authentication', async () => {
    assert.equal((await client()('GET', '/api/reports/daily')).status, 401);
  });
});

test('unknown routes return a JSON 404', async () => {
  const res = await client()('GET', '/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'Not found');
});
