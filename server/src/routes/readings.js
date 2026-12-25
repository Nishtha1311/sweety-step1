import { Router } from 'express';
import { pool } from '../db.js';
import { HttpError, validationError } from '../errors.js';
import { isValidDate, today } from '../dates.js';

// Must match the CHECK constraint on readings.slot in db/schema.sql.
export const SLOTS = ['fasting', 'after_breakfast', 'after_lunch', 'after_dinner'];
export const SLOT_LABELS = {
  fasting: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
};
export const MIN_VALUE = 40;
export const MAX_VALUE = 600;
export const MAX_READINGS_PER_DAY = 4;

// SQL fragments shared with the reports routes.
export const READING_COLUMNS = 'id, reading_date AS date, slot, value, created_at AS "createdAt"';
export const SLOT_ORDER = `array_position(ARRAY['${SLOTS.join("','")}']::text[], slot)`;

export const readingsRouter = Router();

// Error messages follow the wording given in the assignment brief.
export const MESSAGES = {
  valueRequired: 'Please enter a glucose value.',
  valueRange: `Value must be between ${MIN_VALUE} and ${MAX_VALUE} mg/dl.`,
  futureDate: 'Date cannot be in the future.',
  invalidDate: 'Please enter a valid date (YYYY-MM-DD).',
  invalidSlot: `Please choose a valid time slot (${SLOTS.join(', ')}).`,
  dailyLimit: `You can add only ${MAX_READINGS_PER_DAY} readings per day.`,
  // "You already have an After lunch reading for this date."
  duplicate: (slot) => {
    const label = SLOT_LABELS[slot];
    return `You already have ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label} reading for this date.`;
  },
};

function validateReading(body) {
  const { date, slot, value } = body ?? {};
  const errors = {};
  if (!isValidDate(date)) errors.date = MESSAGES.invalidDate;
  else if (date > today()) errors.date = MESSAGES.futureDate;
  if (!SLOTS.includes(slot)) errors.slot = MESSAGES.invalidSlot;
  if (value === undefined || value === null || value === '') errors.value = MESSAGES.valueRequired;
  else if (!Number.isInteger(value) || value < MIN_VALUE || value > MAX_VALUE) errors.value = MESSAGES.valueRange;
  if (Object.keys(errors).length) throw validationError(errors);
  return { date, slot, value };
}

// Route ids must be positive integers that fit a Postgres INTEGER; anything else cannot exist.
function parseId(raw) {
  const id = Number(raw);
  if (!/^\d+$/.test(raw) || id < 1 || id > 2147483647) throw new HttpError(404, 'Reading not found');
  return id;
}

const duplicateError = (reading) => new HttpError(409, MESSAGES.duplicate(reading.slot), { slot: MESSAGES.duplicate(reading.slot) });

// Creates (id undefined) or updates a reading inside one transaction.
// The per-user advisory lock serializes concurrent writes by the same user, so the
// daily-limit and duplicate checks cannot race; the UNIQUE constraint is the final backstop.
async function saveReading(userId, reading, id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [userId]);

    if (id !== undefined) {
      const { rowCount } = await client.query(
        'SELECT 1 FROM readings WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, userId],
      );
      if (!rowCount) throw new HttpError(404, 'Reading not found');
    }

    const { rows: sameDay } = await client.query(
      'SELECT slot FROM readings WHERE user_id = $1 AND reading_date = $2 AND id IS DISTINCT FROM $3::int',
      [userId, reading.date, id ?? null],
    );
    if (sameDay.length >= MAX_READINGS_PER_DAY) {
      throw new HttpError(409, MESSAGES.dailyLimit);
    }
    if (sameDay.some((row) => row.slot === reading.slot)) throw duplicateError(reading);

    const { rows: [saved] } = id === undefined
      ? await client.query(
        `INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4) RETURNING ${READING_COLUMNS}`,
        [userId, reading.date, reading.slot, reading.value],
      )
      : await client.query(
        `UPDATE readings SET reading_date = $3, slot = $4, value = $5
          WHERE id = $1 AND user_id = $2 RETURNING ${READING_COLUMNS}`,
        [id, userId, reading.date, reading.slot, reading.value],
      );
    await client.query('COMMIT');
    return saved;
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') throw duplicateError(reading);
    throw err;
  } finally {
    client.release();
  }
}

// GET /api/readings?from=YYYY-MM-DD&to=YYYY-MM-DD — newest first. Both bounds optional.
// shortcut: no pagination; at most 4 readings/day keeps this small (≈1,500/year). Add limit/offset if needed.
readingsRouter.get('/', async (req, res) => {
  const { from, to } = req.query;
  for (const [key, value] of Object.entries({ from, to })) {
    if (value !== undefined && !isValidDate(value)) throw new HttpError(400, `"${key}" must be a valid YYYY-MM-DD date`);
  }
  const { rows } = await pool.query(
    `SELECT ${READING_COLUMNS} FROM readings
      WHERE user_id = $1 AND ($2::date IS NULL OR reading_date >= $2) AND ($3::date IS NULL OR reading_date <= $3)
      ORDER BY reading_date DESC, ${SLOT_ORDER}`,
    [req.user.id, from ?? null, to ?? null],
  );
  res.json({ readings: rows });
});

readingsRouter.post('/', async (req, res) => {
  const reading = await saveReading(req.user.id, validateReading(req.body));
  res.status(201).json({ reading });
});

readingsRouter.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const reading = await saveReading(req.user.id, validateReading(req.body), id);
  res.json({ reading });
});

readingsRouter.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query(
    'DELETE FROM readings WHERE id = $1 AND user_id = $2', [parseId(req.params.id), req.user.id],
  );
  if (!rowCount) throw new HttpError(404, 'Reading not found');
  res.status(204).end();
});
