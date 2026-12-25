import { Router } from 'express';
import { pool } from '../db.js';
import { HttpError, validationError } from '../errors.js';
import {
  DUMMY_HASH, MAX_PASSWORD_BYTES, checkLoginAllowed, clearLoginFailures, endSession, hashPassword,
  getSessionUser, recordLoginFailure, startSession, verifyPassword,
} from '../auth.js';

export const authRouter = Router();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

function validateRegistration(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body?.email);
  const password = body?.password;
  const errors = {};
  if (!name) errors.name = 'Name is required';
  else if (name.length > 100) errors.name = 'Name must be 100 characters or fewer';
  if (!EMAIL_PATTERN.test(email) || email.length > 254) errors.email = 'Enter a valid email address';
  if (typeof password !== 'string' || password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) errors.password = 'Password must be 72 characters or fewer';
  if (Object.keys(errors).length) throw validationError(errors);
  return { name, email, password };
}

authRouter.post('/register', async (req, res) => {
  const { name, email, password } = validateRegistration(req.body);
  const passwordHash = await hashPassword(password);
  let user;
  try {
    ({ rows: [user] } = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [name, email, passwordHash],
    ));
  } catch (err) {
    if (err.code === '23505') {
      throw new HttpError(409, 'An account with this email already exists', { email: 'This email is already registered' });
    }
    throw err;
  }
  await startSession(res, user.id);
  res.status(201).json({ user });
});

authRouter.post('/login', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  if (!email || typeof password !== 'string' || !password) {
    throw new HttpError(400, 'Email and password are required');
  }
  const limitKey = `${req.ip}|${email}`;
  checkLoginAllowed(limitKey);

  const { rows: [user] } = await pool.query('SELECT id, name, email, password_hash FROM users WHERE email = $1', [email]);
  const valid = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !valid) {
    recordLoginFailure(limitKey);
    throw new HttpError(401, 'Invalid email or password');
  }
  clearLoginFailures(limitKey);
  await pool.query('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [user.id]);
  await startSession(res, user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email } });
});

authRouter.post('/logout', async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

// Returns { user: null } when signed out (not 401): asking "am I signed in?" is not an error.
authRouter.get('/me', async (req, res) => {
  res.json({ user: await getSessionUser(req) });
});
