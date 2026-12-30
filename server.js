/**
 * Real backend for the blog (Node.js built-ins only).
 * - Serves static frontend (index.html, styles.css, app.js)
 * - JSON API for auth + posts
 * - Email/password login with verification code (same flow as worker.js)
 * - Google OAuth sign-in (/api/auth/oauth/google/start + callback)
 * - SQLite persistence (node:sqlite) in ./data.db
 *
 * Run: node server.js
 * Default: http://localhost:3000
 * Local secrets can be placed in .env or .dev.vars (both gitignored and never served):
 *   OAUTH_GOOGLE_CLIENT_ID, OAUTH_GOOGLE_CLIENT_SECRET, PUBLIC_ORIGIN, MAIL_WEBHOOK_URL
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'data.db');
const SESSION_DAYS = 14;
const LOGIN_CODE_TTL_MIN = 10;
const ADMIN_EMAILS = new Set(String(process.env.ADMIN_EMAILS || process.env.BLOG_ADMIN_EMAILS || '').split(',').map(v => normalizeEmail(v)).filter(Boolean));
function isAdmin(user) { return !!(user && user.email && ADMIN_EMAILS.has(normalizeEmail(user.email))); }

function loadLocalEnvFile(fileName) {
  try {
    const content = fs.readFileSync(path.join(ROOT, fileName), 'utf8').replace(/^\uFEFF/, '');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && !process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {}
}
loadLocalEnvFile('.env');
loadLocalEnvFile('.dev.vars');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

function nowIso() { return new Date().toISOString(); }
function uid(prefix = '') { return prefix + crypto.randomBytes(16).toString('hex'); }
function normalizeEmail(email) { return String(email || '').trim().toLowerCase(); }
function isValidEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
function cleanText(v, max = 5000) {
  return String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
}
function safeHttpUrl(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch {}
  return '';
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  try {
    const [algo, salt, hash] = String(stored || '').split('$');
    if (algo !== 'scrypt' || !salt || !hash) return false;
    const actual = Buffer.from(hash, 'hex');
    const expected = crypto.scryptSync(String(password), salt, actual.length);
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i === -1) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}

function readBody(req, limitBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function cookieHeader(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.httpOnly !== false) parts.push('HttpOnly');
  parts.push(`SameSite=${options.sameSite || 'Lax'}`);
  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.expires) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

function clearSessionCookie(secure) {
  return cookieHeader('sid', '', { maxAge: 0, expires: new Date(0), secure });
}

function makeSessionCookie(token, secure) {
  return cookieHeader('sid', token, { maxAge: SESSION_DAYS * 24 * 60 * 60, secure });
}

function oauthStateCookie(value, maxAge, secure) {
  return cookieHeader('oauth_state', value, {
    maxAge,
    path: '/api/auth/oauth',
    sameSite: 'Lax',
    secure
  });
}

function sendRedirect(res, location, cookies = []) {
  const headers = {
    Location: location,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(302, headers);
  res.end();
}

// ---------------------------
// DB
// ---------------------------
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  url TEXT,
  alt TEXT,
  author_name TEXT,
  owner_id TEXT,
  status TEXT NOT NULL DEFAULT 'approved',
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);
CREATE TABLE IF NOT EXISTS login_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_accounts_user_id ON oauth_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_login_codes_user ON login_codes(user_id, purpose, created_at DESC);
`);
try { db.exec("ALTER TABLE posts ADD COLUMN status TEXT NOT NULL DEFAULT 'approved'"); } catch (e) { /* column already exists */ }
db.exec("UPDATE posts SET status = 'approved' WHERE status IS NULL OR status = ''");
db.exec("CREATE INDEX IF NOT EXISTS idx_posts_status_created ON posts(status, created_at DESC);");

const stmtFindUserByEmail = db.prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?');
const stmtFindUserById = db.prepare('SELECT id, name, email, created_at FROM users WHERE id = ?');
const stmtCreateUser = db.prepare('INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)');
const stmtCreateSession = db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)');
const stmtFindSession = db.prepare(`
  SELECT s.token, s.expires_at, u.id as user_id, u.name, u.email
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token = ?
`);
const stmtDeleteSession = db.prepare('DELETE FROM sessions WHERE token = ?');
const stmtDeleteExpiredSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
const stmtListPublicPosts = db.prepare(`
  SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name, p.owner_id, p.status, p.created_at,
         u.name AS owner_name
  FROM posts p LEFT JOIN users u ON u.id = p.owner_id
  WHERE p.status = 'approved'
  ORDER BY datetime(p.created_at) DESC, p.rowid DESC
`);
const stmtListOwnerPendingPosts = db.prepare(`
  SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name, p.owner_id, p.status, p.created_at,
         u.name AS owner_name
  FROM posts p LEFT JOIN users u ON u.id = p.owner_id
  WHERE p.owner_id = ? AND p.status = 'pending'
  ORDER BY datetime(p.created_at) DESC, p.rowid DESC
`);
const stmtListModerationPosts = db.prepare(`
  SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name, p.owner_id, p.status, p.created_at,
         u.name AS owner_name, u.email AS owner_email
  FROM posts p LEFT JOIN users u ON u.id = p.owner_id
  WHERE p.status = ?
  ORDER BY datetime(p.created_at) DESC, p.rowid DESC
`);
const stmtGetPost = db.prepare('SELECT id, owner_id, status FROM posts WHERE id = ?');
const stmtCreatePost = db.prepare(`
  INSERT INTO posts (id, type, title, description, url, alt, author_name, owner_id, status, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtApprovePost = db.prepare("UPDATE posts SET status = 'approved' WHERE id = ?");
const stmtDeletePost = db.prepare('DELETE FROM posts WHERE id = ?');
const stmtCountPosts = db.prepare('SELECT COUNT(*) AS c FROM posts');
const stmtFindOAuthAccount = db.prepare('SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?');
const stmtCreateOAuthAccount = db.prepare('INSERT OR IGNORE INTO oauth_accounts (provider, provider_user_id, user_id, created_at) VALUES (?, ?, ?, ?)');
const stmtInvalidateUserCodes = db.prepare("UPDATE login_codes SET consumed_at = ? WHERE user_id = ? AND purpose = 'login' AND consumed_at IS NULL");
const stmtCreateLoginCode = db.prepare("INSERT INTO login_codes (id, user_id, code_hash, purpose, expires_at, consumed_at, created_at) VALUES (?, ?, ?, 'login', ?, NULL, ?)");
const stmtFindLoginCode = db.prepare("SELECT id, user_id, code_hash, expires_at, consumed_at FROM login_codes WHERE id = ? AND purpose = 'login'");
const stmtConsumeLoginCode = db.prepare('UPDATE login_codes SET consumed_at = ? WHERE id = ?');

function cleanupSessions() {
  try { stmtDeleteExpiredSessions.run(nowIso()); } catch {}
}

function getAuthUser(req) {
  cleanupSessions();
  const cookies = parseCookies(req);
  const token = cookies.sid;
  if (!token) return null;
  const row = stmtFindSession.get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    try { stmtDeleteSession.run(token); } catch {}
    return null;
  }
  return { token, user: { id: row.user_id, name: row.name, email: row.email } };
}

function createSession(userId) {
  const token = uid('sess_');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  stmtCreateSession.run(token, userId, createdAt, expiresAt);
  return token;
}

function publicUser(user) {
  const u = { id: user.id, name: user.name, email: user.email };
  if (isAdmin(user)) u.isAdmin = true;
  return u;
}

// ---------------------------
// OAuth provider (Google only — mirrors worker.js)
// ---------------------------
const OAUTH_PROVIDERS = {
  google: {
    label: 'Google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
    extraAuth: { prompt: 'select_account', access_type: 'online' }
  }
};

function oauthConfig(provider) {
  const base = OAUTH_PROVIDERS[provider];
  if (!base) return null;
  const prefix = 'OAUTH_' + provider.toUpperCase() + '_';
  const clientId = String(process.env[prefix + 'CLIENT_ID'] || '').trim();
  const clientSecret = String(process.env[prefix + 'CLIENT_SECRET'] || '').trim();
  return Object.assign({}, base, {
    provider,
    clientId,
    clientSecret,
    enabled: Boolean(clientId && clientSecret)
  });
}

function oauthAvailability() {
  const out = {};
  for (const p of Object.keys(OAUTH_PROVIDERS)) {
    const cfg = oauthConfig(p);
    out[p] = Boolean(cfg && cfg.enabled);
  }
  return out;
}

async function exchangeOAuthCode(cfg, code, redirectUri) {
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: redirectUri
  });
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString()
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.access_token) throw new Error('token_exchange_failed');
  return data;
}

async function fetchOAuthProfile(cfg, accessToken) {
  const res = await fetch(cfg.userinfoUrl, {
    headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('profile_fetch_failed');
  return res.json();
}

function signInWithOAuthProfile(provider, profile) {
  const sub = String(profile.sub || profile.id || '').trim();
  if (!sub) throw new Error('profile_missing_id');
  let email = normalizeEmail(profile.email || '');
  if (email && !isValidEmail(email)) email = '';
  const name = cleanText(profile.name || profile.given_name || '', 80) || (email ? email.split('@')[0] : provider);

  const account = stmtFindOAuthAccount.get(provider, sub);
  let userId;
  if (account) {
    userId = account.user_id;
  } else {
    if (!email) email = provider + '.' + sub + '@users.noreply.local';
    const existing = stmtFindUserByEmail.get(email);
    if (existing) {
      userId = existing.id;
    } else {
      userId = uid('usr_');
      stmtCreateUser.run(userId, name, email, '', nowIso());
    }
    stmtCreateOAuthAccount.run(provider, sub, userId, nowIso());
  }
  return { userId, name, email };
}

// ---------------------------
// Email login verification code (mirrors worker.js)
// ---------------------------
function maskEmail(email) {
  const e = String(email || '');
  const at = e.indexOf('@');
  if (at <= 1) return '***' + (at >= 0 ? e.slice(at) : '');
  return e.slice(0, 1) + '***' + e.slice(at - 1);
}
function makeLoginCode() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}
function hashLoginCode(code, challengeId) {
  return crypto.createHash('sha256').update(String(challengeId) + ':' + String(code)).digest('hex');
}
async function createLoginChallenge(userId, email) {
  stmtInvalidateUserCodes.run(nowIso(), userId);
  const code = makeLoginCode();
  const id = uid('lc_');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + LOGIN_CODE_TTL_MIN * 60 * 1000).toISOString();
  stmtCreateLoginCode.run(id, userId, hashLoginCode(code, id), expiresAt, createdAt);

  let delivered = false;
  let delivery = 'none';
  const webhook = String(process.env.MAIL_WEBHOOK_URL || '').trim();
  if (webhook) {
    try {
      const r = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: email, subject: 'رمز الدخول / Login code', code, expiresInMinutes: LOGIN_CODE_TTL_MIN })
      });
      delivered = r.ok;
      delivery = delivered ? 'webhook' : 'webhook_failed';
    } catch { delivery = 'webhook_failed'; }
  }
  return { challengeId: id, expiresAt, maskedEmail: maskEmail(email), code, delivered, delivery };
}

function publicPost(row, opts = {}) {
  const out = {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    url: row.url || '',
    alt: row.alt || '',
    author: row.author_name || row.owner_name || '',
    ownerId: row.owner_id || null,
    ownerName: row.owner_name || '',
    status: row.status || 'approved',
    createdAt: row.created_at
  };
  if (opts.includeOwnerEmail && row.owner_email) out.ownerEmail = row.owner_email;
  return out;
}

function seedPostsIfEmpty() {
  const count = stmtCountPosts.get().c;
  if (count > 0) return;
  const now = nowIso();
  const samples = [
    { type:'article', title:'مرحباً بك في المدونة', description:'هذه مقالة تجريبية من الخادم. يمكنك تسجيل الدخول ثم إضافة مقالاتك وصورك وفيديوهاتك وروابطك وشروحاتك.\n\nالمدونة الآن مرتبطة بخادم فعلي وقاعدة بيانات.', url:'', alt:'', author_name:'المدير' },
    { type:'guide', title:'كيف تنشر محتوى؟', description:'1. سجّل الدخول أو أنشئ حساباً.\n2. افتح قسم إضافة عنصر.\n3. اختر النوع وأدخل البيانات.\n4. اضغط نشر العنصر.\n\nسيتم حفظ العنصر في قاعدة بيانات الخادم.', url:'', alt:'', author_name:'المدير' },
    { type:'link', title:'مستودع المشروع على GitHub (بعد الربط)', description:'بعد رفع المشروع إلى GitHub سيظهر هنا رابط المستودع. يمكنك تعديل هذا العنصر أو حذفه.', url:'https://github.com/', alt:'', author_name:'المدير' }
  ];
  for (const p of samples) {
    stmtCreatePost.run(uid('post_'), p.type, p.title, p.description, p.url, p.alt, p.author_name, null, 'approved', now);
  }
}
seedPostsIfEmpty();

// ---------------------------
// API handlers
// ---------------------------
async function handleApi(req, res, url) {
  const method = req.method.toUpperCase();
  const pathname = url.pathname;
  const secure = url.protocol === 'https:' || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  const auth = getAuthUser(req);

  // OAuth
  if (pathname === '/api/auth/providers' && method === 'GET') {
    return sendJson(res, 200, { providers: oauthAvailability() });
  }

  const oauthMatch = pathname.match(/^\/api\/auth\/oauth\/([a-z]+)\/(start|callback)$/);
  if (oauthMatch) {
    const provider = oauthMatch[1];
    const step = oauthMatch[2];
    const cfg = oauthConfig(provider);
    if (!cfg) return sendJson(res, 404, { error: 'Unknown OAuth provider' });

    const base = String(process.env.PUBLIC_ORIGIN || url.origin).replace(/\/+$/, '');
    const redirectUri = base + '/api/auth/oauth/' + provider + '/callback';

    if (!cfg.enabled) {
      return sendRedirect(res, base + '/?oauth_error=not_configured&provider=' + encodeURIComponent(provider));
    }

    if (step === 'start') {
      if (method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
      const state = crypto.randomBytes(16).toString('hex');
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: cfg.scope,
        state
      });
      if (cfg.extraAuth) {
        for (const [k, v] of Object.entries(cfg.extraAuth)) params.set(k, v);
      }
      return sendRedirect(res, cfg.authorizeUrl + '?' + params.toString(), [
        oauthStateCookie(provider + '.' + state, 600, secure)
      ]);
    }

    // callback
    if (method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
    const providerError = url.searchParams.get('error');
    if (providerError) {
      return sendRedirect(res, base + '/?oauth_error=denied&provider=' + encodeURIComponent(provider));
    }
    const code = String(url.searchParams.get('code') || '');
    const state = String(url.searchParams.get('state') || '');
    const saved = String(parseCookies(req).oauth_state || '');
    const dot = saved.indexOf('.');
    const savedProvider = dot === -1 ? '' : saved.slice(0, dot);
    const savedState = dot === -1 ? '' : saved.slice(dot + 1);
    if (!code || !savedState || savedProvider !== provider || savedState !== state) {
      return sendRedirect(res, base + '/?oauth_error=state&provider=' + encodeURIComponent(provider), [
        oauthStateCookie('', 0, secure)
      ]);
    }

    try {
      const tokens = await exchangeOAuthCode(cfg, code, redirectUri);
      const profile = await fetchOAuthProfile(cfg, tokens.access_token);
      const oauthUser = signInWithOAuthProfile(provider, profile);
      const token = createSession(oauthUser.userId);
      return sendRedirect(res, base + '/?oauth=success&provider=' + encodeURIComponent(provider), [
        makeSessionCookie(token, secure),
        oauthStateCookie('', 0, secure)
      ]);
    } catch {
      return sendRedirect(res, base + '/?oauth_error=failed&provider=' + encodeURIComponent(provider), [
        oauthStateCookie('', 0, secure)
      ]);
    }
  }

  // Auth
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const name = cleanText(body.name, 80);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!name || !email || !password) return sendJson(res, 400, { error: 'يرجى تعبئة جميع الحقول المطلوبة.' });
    if (!isValidEmail(email)) return sendJson(res, 400, { error: 'البريد الإلكتروني غير صالح.' });
    if (password.length < 6) return sendJson(res, 400, { error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    if (stmtFindUserByEmail.get(email)) return sendJson(res, 409, { error: 'يوجد حساب بهذا البريد الإلكتروني بالفعل.' });
    const id = uid('usr_');
    stmtCreateUser.run(id, name, email, hashPassword(password), nowIso());
    const token = createSession(id);
    return sendJson(res, 201, { user: publicUser({ id, name, email }) }, { 'Set-Cookie': makeSessionCookie(token, secure) });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!email || !password) return sendJson(res, 400, { error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' });
    const row = stmtFindUserByEmail.get(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      return sendJson(res, 401, { error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
    }
    const challenge = await createLoginChallenge(row.id, row.email);
    const resp = {
      status: 'code_required',
      challengeId: challenge.challengeId,
      expiresAt: challenge.expiresAt,
      maskedEmail: challenge.maskedEmail,
      delivery: challenge.delivery
    };
    if (!challenge.delivered) resp.devCode = challenge.code;
    return sendJson(res, 200, resp);
  }

  if (pathname === '/api/auth/verify-code' && method === 'POST') {
    const body = await readBody(req);
    const challengeId = cleanText(body.challengeId, 120);
    const code = cleanText(body.code, 20).replace(/\s+/g, '');
    if (!challengeId || !code) return sendJson(res, 400, { error: 'يرجى إدخال رمز التفعيل.' });
    const row = stmtFindLoginCode.get(challengeId);
    if (!row) return sendJson(res, 400, { error: 'رمز التفعيل غير صالح. حاول تسجيل الدخول مرة أخرى.' });
    if (row.consumed_at) return sendJson(res, 400, { error: 'تم استخدام هذا الرمز بالفعل. اطلب رمزاً جديداً.' });
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      return sendJson(res, 400, { error: 'انتهت صلاحية الرمز. سجّل الدخول مرة أخرى لطلب رمز جديد.' });
    }
    if (hashLoginCode(code, challengeId) !== row.code_hash) {
      return sendJson(res, 401, { error: 'رمز التفعيل غير صحيح.' });
    }
    stmtConsumeLoginCode.run(nowIso(), challengeId);
    const user = stmtFindUserById.get(row.user_id);
    if (!user) return sendJson(res, 404, { error: 'الحساب غير موجود.' });
    const token = createSession(user.id);
    return sendJson(res, 200, { user: publicUser(user) }, { 'Set-Cookie': makeSessionCookie(token, secure) });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (auth && auth.token) {
      try { stmtDeleteSession.run(auth.token); } catch {}
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie(secure) });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return sendJson(res, 200, { user: auth ? publicUser(auth.user) : null });
  }

  // Posts
  if (pathname === '/api/posts' && method === 'GET') {
    const rows = stmtListPublicPosts.all();
    const items = rows.map(r => publicPost(r));
    if (auth && auth.user) {
      const mine = stmtListOwnerPendingPosts.all(auth.user.id);
      for (const row of mine) {
        if (!items.some(p => p.id === row.id)) items.push(publicPost(row));
      }
      items.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    }
    return sendJson(res, 200, { items });
  }

  if (pathname === '/api/posts' && method === 'POST') {
    if (!auth) return sendJson(res, 401, { error: 'يجب تسجيل الدخول أولاً لنشر المحتوى.' });
    const body = await readBody(req);
    const type = cleanText(body.type, 20).toLowerCase();
    const allowed = new Set(['article', 'image', 'video', 'link', 'guide']);
    if (!allowed.has(type)) return sendJson(res, 400, { error: 'نوع المحتوى غير صالح.' });
    const title = cleanText(body.title, 160);
    const description = cleanText(body.description, 10000);
    const urlValue = safeHttpUrl(body.url);
    const alt = cleanText(body.alt, 300);
    const authorName = cleanText(body.author, 80) || auth.user.name;

    if (!title) return sendJson(res, 400, { error: 'يرجى كتابة عنوان للعنصر.' });
    if (!description) return sendJson(res, 400, { error: 'يرجى كتابة وصف أو نص للعنصر.' });
    if ((type === 'image' || type === 'video' || type === 'link') && !urlValue) {
      return sendJson(res, 400, { error: 'يرجى إدخال رابط مناسب لهذا النوع من العناصر.' });
    }
    if (cleanText(body.url, 2000) && !urlValue) {
      return sendJson(res, 400, { error: 'الرابط غير صالح. استخدم http:// أو https:// فقط.' });
    }
    if (type === 'image' && !alt) {
      return sendJson(res, 400, { error: 'يرجى كتابة نص بديل للصورة (مهم لإتاحة الوصول).' });
    }

    const status = isAdmin(auth.user) ? 'approved' : 'pending';
    const id = uid('post_');
    const createdAt = nowIso();
    stmtCreatePost.run(id, type, title, description, urlValue, alt, authorName, auth.user.id, status, createdAt);
    const row = {
      id, type, title, description, url: urlValue, alt, author_name: authorName,
      owner_id: auth.user.id, status, created_at: createdAt, owner_name: auth.user.name
    };
    return sendJson(res, 201, { item: publicPost(row), status });
  }

  // Moderation (admin only)
  if (pathname === '/api/moderation/posts' && method === 'GET') {
    if (!auth) return sendJson(res, 401, { error: 'يجب تسجيل الدخول أولاً.' });
    if (!isAdmin(auth.user)) return sendJson(res, 403, { error: 'هذه الصفحة مخصّصة للمدير فقط.' });
    const statusQ = cleanText(url.searchParams.get('status') || 'pending', 20).toLowerCase();
    const allowedS = new Set(['pending', 'approved']);
    const safeStatus = allowedS.has(statusQ) ? statusQ : 'pending';
    const rows = stmtListModerationPosts.all(safeStatus);
    return sendJson(res, 200, { items: rows.map(r => publicPost(r, { includeOwnerEmail: true })) });
  }

  const approveMatch = pathname.match(/^\/api\/moderation\/posts\/([A-Za-z0-9_\-]+)\/(approve|reject)$/);
  if (approveMatch && method === 'POST') {
    if (!auth) return sendJson(res, 401, { error: 'يجب تسجيل الدخول أولاً.' });
    if (!isAdmin(auth.user)) return sendJson(res, 403, { error: 'هذه الصفحة مخصّصة للمدير فقط.' });
    const postId = approveMatch[1];
    const action = approveMatch[2];
    const post = stmtGetPost.get(postId);
    if (!post) return sendJson(res, 404, { error: 'العنصر غير موجود.' });
    if (action === 'approve') {
      stmtApprovePost.run(postId);
      return sendJson(res, 200, { ok: true, status: 'approved' });
    }
    stmtDeletePost.run(postId);
    return sendJson(res, 200, { ok: true, status: 'rejected' });
  }

  const postMatch = pathname.match(/^\/api\/posts\/([A-Za-z0-9_\-]+)$/);
  if (postMatch && method === 'DELETE') {
    if (!auth) return sendJson(res, 401, { error: 'يجب تسجيل الدخول أولاً.' });
    const postId = postMatch[1];
    const post = stmtGetPost.get(postId);
    if (!post) return sendJson(res, 404, { error: 'العنصر غير موجود.' });
    const admin = isAdmin(auth.user);
    if (!admin && post.owner_id && post.owner_id !== auth.user.id) {
      return sendJson(res, 403, { error: 'لا يمكنك حذف عنصر لا يملكه حسابك.' });
    }
    if (!admin && !post.owner_id) {
      return sendJson(res, 403, { error: 'لا يمكنك حذف هذا العنصر.' });
    }
    stmtDeletePost.run(postId);
    return sendJson(res, 200, { ok: true });
  }

  // Simple health endpoint
  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, time: nowIso() });
  }

  return sendJson(res, 404, { error: 'Not found' });
}

// ---------------------------
// Static file serving
// ---------------------------
function safePath(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]); } catch { return null; }
  const rel = decoded === '/' ? '/index.html' : decoded;
  const full = path.normalize(path.join(ROOT, rel));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return null;
  return full;
}

// Never serve backend source, secrets, databases, dotfiles, or tooling files
const BLOCKED_STATIC_BASENAMES = new Set([
  'server.js', 'worker.js', 'server.static.js', 'package.json', 'package-lock.json',
  'render.yaml', 'wrangler.toml', 'readme.md'
]);

function isBlockedStaticPath(filePath) {
  const rel = path.relative(ROOT, filePath);
  const segments = rel.split(path.sep).map(s => s.toLowerCase());
  for (const seg of segments) {
    if (!seg) continue;
    if (seg.startsWith('.') || seg === 'node_modules') return true;
  }
  const base = segments[segments.length - 1] || '';
  if (BLOCKED_STATIC_BASENAMES.has(base)) return true;
  if (base.startsWith('data.db') || base.endsWith('.sql') || base.endsWith('.log')) return true;
  if (base.startsWith('_gh.') || base.startsWith('_w.') || base.startsWith('_tail.')) return true;
  return false;
}

function serveStatic(req, res, url) {
  const method = req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return sendText(res, 405, 'Method Not Allowed');
  }

  const filePath = safePath(url.pathname);
  if (!filePath) return sendText(res, 403, 'Forbidden');

  fs.stat(filePath, (err, stat) => {
    let target = filePath;
    if (!err && stat.isDirectory()) target = path.join(filePath, 'index.html');
    if (isBlockedStaticPath(target)) {
      return sendText(res, 404, 'Not found');
    }

    fs.readFile(target, (readErr, data) => {
      if (readErr) {
        return sendText(res, 404, '<!doctype html><meta charset="utf-8"><title>404</title><h1>404 - الملف غير موجود</h1>', 'text/html; charset=utf-8');
      }
      const ext = path.extname(target).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (method === 'HEAD') res.end();
      else res.end(data);
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    serveStatic(req, res, url);
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    const message = status >= 500 ? 'حدث خطأ في الخادم.' : (err.message || 'Request error');
    if (url.pathname.startsWith('/api/')) {
      sendJson(res, status, { error: message });
    } else {
      sendText(res, status, message);
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Blog server (with real backend) running at http://localhost:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  const avail = oauthAvailability();
  console.log(`Google OAuth: ${avail.google ? 'enabled' : 'not configured (add OAUTH_GOOGLE_CLIENT_ID and OAUTH_GOOGLE_CLIENT_SECRET to .dev.vars or .env)'}`);
});
