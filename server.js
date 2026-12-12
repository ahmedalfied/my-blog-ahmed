/**
 * Real backend for the blog (Node.js built-ins only).
 * - Serves static frontend (index.html, styles.css, app.js)
 * - JSON API for auth + posts
 * - SQLite persistence (node:sqlite) in ./data.db
 *
 * Run: node server.js
 * Default: http://127.0.0.1:3000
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

function clearSessionCookie() {
  return cookieHeader('sid', '', { maxAge: 0, expires: new Date(0) });
}

function makeSessionCookie(token) {
  return cookieHeader('sid', token, { maxAge: SESSION_DAYS * 24 * 60 * 60 });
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
  created_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
`);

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
const stmtListPosts = db.prepare(`
  SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name, p.owner_id, p.created_at,
         u.name AS owner_name
  FROM posts p LEFT JOIN users u ON u.id = p.owner_id
  ORDER BY datetime(p.created_at) DESC, p.rowid DESC
`);
const stmtGetPost = db.prepare('SELECT id, owner_id FROM posts WHERE id = ?');
const stmtCreatePost = db.prepare(`
  INSERT INTO posts (id, type, title, description, url, alt, author_name, owner_id, created_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtDeletePost = db.prepare('DELETE FROM posts WHERE id = ?');
const stmtCountPosts = db.prepare('SELECT COUNT(*) AS c FROM posts');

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
  return { id: user.id, name: user.name, email: user.email };
}

function publicPost(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    url: row.url || '',
    alt: row.alt || '',
    author: row.author_name || row.owner_name || '',
    ownerId: row.owner_id || null,
    ownerName: row.owner_name || '',
    createdAt: row.created_at
  };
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
    stmtCreatePost.run(uid('post_'), p.type, p.title, p.description, p.url, p.alt, p.author_name, null, now);
  }
}
seedPostsIfEmpty();

// ---------------------------
// API handlers
// ---------------------------
async function handleApi(req, res, url) {
  const method = req.method.toUpperCase();
  const pathname = url.pathname;
  const auth = getAuthUser(req);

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
    return sendJson(res, 201, { user: { id, name, email } }, { 'Set-Cookie': makeSessionCookie(token) });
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
    const token = createSession(row.id);
    return sendJson(res, 200, { user: publicUser(row) }, { 'Set-Cookie': makeSessionCookie(token) });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (auth && auth.token) {
      try { stmtDeleteSession.run(auth.token); } catch {}
    }
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return sendJson(res, 200, { user: auth ? auth.user : null });
  }

  // Posts
  if (pathname === '/api/posts' && method === 'GET') {
    const rows = stmtListPosts.all();
    return sendJson(res, 200, { items: rows.map(publicPost) });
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

    const id = uid('post_');
    const createdAt = nowIso();
    stmtCreatePost.run(id, type, title, description, urlValue, alt, authorName, auth.user.id, createdAt);
    const row = {
      id, type, title, description, url: urlValue, alt, author_name: authorName,
      owner_id: auth.user.id, created_at: createdAt, owner_name: auth.user.name
    };
    return sendJson(res, 201, { item: publicPost(row) });
  }

  const postMatch = pathname.match(/^\/api\/posts\/([A-Za-z0-9_\-]+)$/);
  if (postMatch && method === 'DELETE') {
    if (!auth) return sendJson(res, 401, { error: 'يجب تسجيل الدخول أولاً.' });
    const postId = postMatch[1];
    const post = stmtGetPost.get(postId);
    if (!post) return sendJson(res, 404, { error: 'العنصر غير موجود.' });
    if (post.owner_id && post.owner_id !== auth.user.id) {
      return sendJson(res, 403, { error: 'لا يمكنك حذف عنصر لا يملكه حسابك.' });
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
  const decoded = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  const rel = decoded === '/' ? '/index.html' : decoded;
  const full = path.normalize(path.join(ROOT, rel));
  if (!full.startsWith(ROOT)) return null;
  return full;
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
    // prevent serving source/db files
    const base = path.basename(target).toLowerCase();
    if (base === 'data.db' || base === 'server.js' || base === 'server.static.js' || base === '.env' || base.startsWith('.git')) {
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
  console.log(`Blog server (with real backend) running at http://${HOST}:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
});
