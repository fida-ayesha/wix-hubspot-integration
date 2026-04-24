/**
 * Safe structured logger — never logs tokens, secrets, or PII.
 * Strips known sensitive keys before emitting.
 */

const REDACTED = '[REDACTED]';
const SENSITIVE_KEYS = new Set([
  'accessToken', 'refreshToken', 'access_token', 'refresh_token',
  'token', 'secret', 'password', 'authorization', 'Authorization',
  'hubspotAccessToken', 'hubspotRefreshToken', 'wixAccessToken', 'wixRefreshToken',
  'email', 'firstName', 'lastName', 'phone',
  'ENCRYPTION_KEY', 'HUBSPOT_CLIENT_SECRET', 'WIX_APP_SECRET',
]);

function scrub(obj: unknown, depth = 0): unknown {
  if (depth > 5 || obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map((v) => scrub(v, depth + 1));
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    clean[k] = SENSITIVE_KEYS.has(k) ? REDACTED : scrub(v, depth + 1);
  }
  return clean;
}

type Level = 'info' | 'warn' | 'error' | 'debug';

function emit(level: Level, message: string, meta?: unknown) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta !== undefined ? { meta: scrub(meta) } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export const log = {
  info:  (msg: string, meta?: unknown) => emit('info',  msg, meta),
  warn:  (msg: string, meta?: unknown) => emit('warn',  msg, meta),
  error: (msg: string, meta?: unknown) => emit('error', msg, meta),
  debug: (msg: string, meta?: unknown) => {
    if (process.env.NODE_ENV !== 'production') emit('debug', msg, meta);
  },
};
