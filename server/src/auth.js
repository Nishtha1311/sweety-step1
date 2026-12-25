import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { HttpError } from './errors.js';

const BCRYPT_ROUNDS = 12;
const SESSION_DAYS = 7;
export const SESSION_COOKIE = 'sid';
// bcrypt only uses the first 72 bytes of a password, so longer ones are rejected at registration.
export const MAX_PASSWORD_BYTES = 72;

// bcrypt hash with a random salt embedded ("$2b$12$...").
export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);
export const verifyPassword = (password, stored) => bcrypt.compare(password, stored);

// Used when the email is unknown, so login takes the same time either way
// and response timing does not reveal which emails are registered.
export const DUMMY_HASH = await hashPassword(randomBytes(16).toString('hex'));

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function readSessionToken(req) {
  return req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`))?.[1];
}

const cookieOptions = () => ({
  httpOnly: true, // not readable from JavaScript, so XSS cannot steal it
  sameSite: 'strict', // not sent on cross-site requests, which blocks CSRF
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

export async function startSession(res, userId) {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + make_interval(days => $3))`,
    [sha256(token), userId, SESSION_DAYS],
  );
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
}

export async function endSession(req, res) {
  const token = readSessionToken(req);
  if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

// The user owning the request's valid, unexpired session, or null.
export async function getSessionUser(req) {
  const token = readSessionToken(req);
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

// Rejects the request with 401 unless it carries a valid session. Sets req.user.
export async function requireAuth(req, res, next) {
  req.user = await getSessionUser(req);
  if (!req.user) throw new HttpError(401, 'Please sign in to continue');
  next();
}

// Simple in-memory brute-force guard for login: 10 failed attempts per email+IP per 15 minutes.
// shortcut: per-process memory, resets on restart; move to Redis/DB if running several instances.
const failedLogins = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

export function checkLoginAllowed(key) {
  const entry = failedLogins.get(key);
  if (entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES) {
    throw new HttpError(429, 'Too many failed sign-in attempts. Please try again in 15 minutes.');
  }
}

export function recordLoginFailure(key) {
  const entry = failedLogins.get(key);
  if (!entry || entry.resetAt <= Date.now()) failedLogins.set(key, { count: 1, resetAt: Date.now() + WINDOW_MS });
  else entry.count += 1;
}

export const clearLoginFailures = (key) => failedLogins.delete(key);
