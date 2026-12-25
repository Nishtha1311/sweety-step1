import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { requireAuth } from './auth.js';
import { errorHandler, notFound } from './errors.js';
import { authRouter } from './routes/auth.js';
import { readingsRouter } from './routes/readings.js';
import { reportsRouter } from './routes/reports.js';

export const app = express();

app.disable('x-powered-by');
// Behind a reverse proxy, set TRUST_PROXY=1 so req.ip (used by the login limiter) is the client's IP.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Basic hardening headers for a JSON API.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
  });
  next();
});
// Wildcard CORS without credentials: other origins can never send the session cookie.
app.use(cors());
app.use(express.json({ limit: '10kb' }));

// Confirms that both the API and the database are reachable.
app.get('/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api/readings', requireAuth, readingsRouter);
app.use('/api/reports', requireAuth, reportsRouter);

app.use(notFound);
app.use(errorHandler);
