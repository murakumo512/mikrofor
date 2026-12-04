const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const COOKIE_NAME = 'mikrofor_session';
const SECRET_FILE = path.join(DATA_DIR, '.jwt_secret');

function loadOrCreateJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 32) {
    return process.env.JWT_SECRET.trim();
  }
  try {
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {}
  const generated = crypto.randomBytes(64).toString('hex');
  try {
    fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    console.warn('[Security] Could not persist .jwt_secret to disk, using ephemeral secret:', err.message);
  }
  return generated;
}

const JWT_SECRET = loadOrCreateJwtSecret();

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function isHttpsRequest(req) {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setSessionCookie(req, res, token, maxAgeSec = 7 * 24 * 3600) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const parts = [
    `${COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[COOKIE_NAME]) return cookies[COOKIE_NAME];
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return '';
}

function verifyToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

function signToken(payload, expiresIn = '7d') {
  return jwt.sign(payload, JWT_SECRET, { algorithm: 'HS256', expiresIn });
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

// HTTP Security Headers (CSP, Clickjacking, MIME sniffing, HSTS, Permissions-Policy)
function securityHeaders(req, res, next) {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "connect-src 'self' ws: wss:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  if (isHttpsRequest(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

// Strict Origin verification (for CORS & WebSocket CSWSH protection)
const ENV_ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function isOriginAllowed(origin, req) {
  if (!origin) return true; // Same-origin non-CORS or server-to-server request
  const norm = origin.toLowerCase();
  if (ENV_ALLOWED_ORIGINS.length > 0) {
    return ENV_ALLOWED_ORIGINS.includes(norm);
  }
  try {
    const u = new URL(origin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return Boolean(reqHost) && u.host.toLowerCase() === reqHost;
  } catch {
    return false;
  }
}

function strictCors(req, res, next) {
  const origin = req.headers.origin;
  if (origin) {
    if (!isOriginAllowed(origin, req)) {
      return res.status(403).json({ error: 'Cross-origin request blocked by security policy' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
}

// In-memory sliding window rate limiter
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits.entries()) {
      if (now >= v.resetAt) hits.delete(k);
    }
  }, Math.max(30000, windowMs));
  if (timer.unref) timer.unref();

  return function rateLimitMiddleware(req, res, next) {
    const key = getClientIp(req);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: message || `Terlalu banyak request. Coba lagi dalam ${retrySec} detik.`,
      });
    }
    next();
  };
}

// Login Brute-Force Protection (5 failed attempts -> 15 min lockout per IP)
const loginFailures = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;

const loginCleanup = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of loginFailures.entries()) {
    if (now >= v.resetAt) loginFailures.delete(k);
  }
}, 5 * 60 * 1000);
if (loginCleanup.unref) loginCleanup.unref();

function checkLoginLockout(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = loginFailures.get(ip);
  if (!entry || now >= entry.resetAt) return { locked: false, retrySec: 0 };
  if (entry.count >= LOGIN_MAX_FAILS) {
    return { locked: true, retrySec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { locked: false, retrySec: 0 };
}

function recordLoginFailure(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  let entry = loginFailures.get(ip);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    loginFailures.set(ip, entry);
  }
  entry.count += 1;
  return {
    remaining: Math.max(0, LOGIN_MAX_FAILS - entry.count),
    locked: entry.count >= LOGIN_MAX_FAILS,
  };
}

function clearLoginFailures(req) {
  loginFailures.delete(getClientIp(req));
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Akses ditolak: fitur ini hanya untuk role ${roles.join(' / ')}`,
      });
    }
    return next();
  };
}

module.exports = {
  COOKIE_NAME,
  JWT_SECRET,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  extractToken,
  verifyToken,
  signToken,
  getClientIp,
  securityHeaders,
  strictCors,
  isOriginAllowed,
  createRateLimiter,
  checkLoginLockout,
  recordLoginFailure,
  clearLoginFailures,
  requireRole,
};
