// Creates a demo account with readings for the previous 59 days (today is left empty to try adding). Safe to re-run:
// it never deletes anything, slots that already have a reading are left alone, and the demo
// account's password is (re)set to DEMO_PASSWORD so the documented credentials always work.
import { pool } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { today } from '../src/dates.js';
import { SLOTS } from '../src/routes/readings.js';

const email = process.env.DEMO_EMAIL ?? 'demo@sweety.local';
const password = process.env.DEMO_PASSWORD ?? 'demo-password';

// Deterministic pseudo-random numbers so every seed produces the same data.
let state = 42;
const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);

const BASE = { fasting: 105, after_breakfast: 150, after_lunch: 160, after_dinner: 145 };

const { rows: [{ id: userId }] } = await pool.query(
  `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
   RETURNING id`,
  ['Demo User', email, await hashPassword(password)],
);

let inserted = 0;
for (let daysAgo = 59; daysAgo >= 1; daysAgo -= 1) {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  const date = d.toISOString().slice(0, 10);
  for (const slot of SLOTS) {
    if (random() < 0.18) continue; // some slots are missed, like real life
    const value = Math.round(Math.min(600, Math.max(40, BASE[slot] + (random() - 0.5) * 90 + (random() < 0.06 ? 90 : 0))));
    const { rowCount } = await pool.query(
      `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, reading_date, slot) DO NOTHING`,
      [userId, date, slot, value],
    );
    inserted += rowCount;
  }
}
await pool.end();
console.log(`Demo account: ${email} / ${password}. Added ${inserted} readings.`);
