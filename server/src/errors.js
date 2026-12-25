// An error whose message is safe to show to the client.
// `details` maps field names to messages, so forms can show errors next to fields.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(req, res) {
  res.status(404).json({ error: 'Not found' });
}

// Express 5 forwards errors thrown in async handlers here.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details && { details: err.details }) });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  // Other body-parser errors (e.g. payload too large) carry a safe status and message.
  if (err.expose && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

// 400 whose `error` states every failed rule (e.g. "Value must be ..."), with the same messages per field in `details`.
export const validationError = (errors) => new HttpError(400, Object.values(errors).join(' '), errors);
