/**
 * Cloudflare Workers backend for the blog (D1 database).
 * Serves the JSON API under /api/*; static files are served by Workers Assets.
 *
 * Deploy: npx wrangler deploy
 */
const SESSION_DAYS = 14;

function nowIso() { return new Date().toISOString(); }

function toHex(bytes) {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
function fromHex(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function randomHex(nBytes) {
  return toHex(crypto.getRandomValues(new Uint8Array(nBytes)));
}
function uid(prefix = '') { return prefix + randomHex(16); }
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
function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// ---- passwords (PBKDF2 via Web Crypto) ----
async function pbkdf2(password, salt, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveBits']
  );
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, keyMaterial, 256
  );
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 100000;
  const bits = await pbkdf2(password, salt, iterations);
  return `pbkdf2$${iterations}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}
async function verifyPassword(password, stored) {
  try {
    const [algo, iterStr, saltHex, hashHex] = String(stored || '').split('$');
    if (algo !== 'pbkdf2' || !saltHex || !hashHex) return false;
    const iterations = Number(iterStr) || 100000;
    const actual = fromHex(hashHex);
    const bits = await pbkdf2(password, fromHex(saltHex), iterations);
    const expected = new Uint8Array(bits);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

// ---- cookies ----
function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const out = {};
  header.split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i === -1) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  });
  return out;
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

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  for (const [k, v] of Object.entries(extraHeaders)) headers.append(k, v);
  return new Response(JSON.stringify(data), { status, headers });
}

async function readJson(request, limitBytes = 1024 * 1024) {
  const text = await request.text();
  if (!text) return {};
  if (text.length > limitBytes) throw httpError(413, 'Payload too large');
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(400, 'Invalid JSON body');
  }
}

// ---- db helpers ----
async function getAuthUser(request, env) {
  const cookies = parseCookies(request);
  const token = cookies.sid;
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT s.token, s.expires_at, u.id AS user_id, u.name, u.email
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ?`
  ).bind(token).first();
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  return { token, user: { id: row.user_id, name: row.name, email: row.email } };
}

async function createSession(env, userId) {
  const token = uid('sess_');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare(
    'INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
  ).bind(token, userId, createdAt, expiresAt).run();
  return token;
}

function parseAdminEmails(env) {
  return new Set(String((env && (env.ADMIN_EMAILS || env.BLOG_ADMIN_EMAILS)) || '').split(',').map(v => normalizeEmail(v)).filter(Boolean));
}
function isAdmin(user, env) {
  const set = parseAdminEmails(env);
  return !!(user && user.email && set.has(normalizeEmail(user.email)));
}
function publicUser(user, env) {
  const u = { id: user.id, name: user.name, email: user.email };
  if (isAdmin(user, env)) u.isAdmin = true;
  return u;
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

// ---- OAuth provider (Google only) ----
// Credentials: OAUTH_GOOGLE_CLIENT_ID, OAUTH_GOOGLE_CLIENT_SECRET
const OAUTH_PROVIDERS = {
  google: {
    label: 'Google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userinfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
    authStyle: 'body',
    extraAuth: { prompt: 'select_account', access_type: 'online' }
  }
};

function oauthConfig(env, provider) {
  const base = OAUTH_PROVIDERS[provider];
  if (!base) return null;
  const prefix = 'OAUTH_' + provider.toUpperCase() + '_';
  const clientId = String(env[prefix + 'CLIENT_ID'] || '').trim();
  const clientSecret = String(env[prefix + 'CLIENT_SECRET'] || '').trim();
  return Object.assign({}, base, {
    provider,
    clientId,
    clientSecret,
    enabled: Boolean(clientId && clientSecret)
  });
}

function oauthAvailability(env) {
  const out = {};
  for (const p of Object.keys(OAUTH_PROVIDERS)) {
    const cfg = oauthConfig(env, p);
    out[p] = Boolean(cfg && cfg.enabled);
  }
  return out;
}

function oauthStateCookie(value, maxAge, secure) {
  return cookieHeader('oauth_state', value, {
    maxAge,
    path: '/api/auth/oauth',
    sameSite: 'Lax',
    secure
  });
}

function oauthRedirect(base, query) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: base + '/?' + query,
      'Cache-Control': 'no-store'
    }
  });
}

async function exchangeOAuthCode(cfg, code, redirectUri) {
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri
  });
  const headers = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json'
  };
  if (cfg.authStyle === 'basic') {
    headers.Authorization = 'Basic ' + btoa(cfg.clientId + ':' + cfg.clientSecret);
  } else {
    form.set('client_id', cfg.clientId);
    form.set('client_secret', cfg.clientSecret);
    form.set('redirect_uri', redirectUri);
  }
  const res = await fetch(cfg.tokenUrl, { method: 'POST', headers, body: form.toString() });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  if (!data) {
    try {
      const parsed = new URLSearchParams(text);
      data = Object.fromEntries(parsed.entries());
    } catch {}
  }
  if (!res.ok || !data || !data.access_token) {
    throw new Error('token_exchange_failed');
  }
  return data;
}

async function fetchOAuthProfile(cfg, accessToken) {
  const res = await fetch(cfg.userinfoUrl, {
    headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('profile_fetch_failed');
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('profile_parse_failed');
  }
}

async function signInWithOAuthProfile(env, provider, profile) {
  const id = String(profile.sub || profile.id || profile.user_id || '').trim();
  if (!id) throw new Error('profile_missing_id');
  let email = normalizeEmail(profile.email || profile.preferred_username || '');
  if (email && !isValidEmail(email)) email = '';
  const name = cleanText(profile.name || profile.display_name || profile.given_name || '', 80) || (email ? email.split('@')[0] : provider);

  const account = await env.DB.prepare(
    'SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_user_id = ?'
  ).bind(provider, id).first();

  let userId;
  if (account) {
    userId = account.user_id;
  } else {
    if (!email) email = provider + '.' + id + '@users.noreply.local';
    let user = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (!user) {
      userId = uid('usr_');
      await env.DB.prepare(
        'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
      ).bind(userId, name, email, '', nowIso()).run();
    } else {
      userId = user.id;
    }
    await env.DB.prepare(
      'INSERT OR IGNORE INTO oauth_accounts (provider, provider_user_id, user_id, created_at) VALUES (?, ?, ?, ?)'
    ).bind(provider, id, userId, nowIso()).run();
  }
  return { userId, name, email };
}

// ---- email login verification code ----
const LOGIN_CODE_TTL_MIN = 10;
function maskEmail(email) {
  const e = String(email||'');
  const at = e.indexOf('@');
  if (at <= 1) return '***' + (at>=0?e.slice(at):'');
  return e.slice(0,1) + '***' + e.slice(at-1);
}
function makeLoginCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(n).padStart(6,'0');
}
async function hashLoginCode(code, challengeId) {
  const data = new TextEncoder().encode(String(challengeId) + ':' + String(code));
  const bits = await crypto.subtle.digest('SHA-256', data);
  return toHex(new Uint8Array(bits));
}
async function createLoginChallenge(env, userId, email) {
  // invalidate previous pending codes for this user
  await env.DB.prepare("UPDATE login_codes SET consumed_at=? WHERE user_id=? AND purpose='login' AND consumed_at IS NULL")
    .bind(nowIso(), userId).run();
  const code = makeLoginCode();
  const id = uid('lc_');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + LOGIN_CODE_TTL_MIN*60*1000).toISOString();
  const codeHash = await hashLoginCode(code, id);
  await env.DB.prepare(
    "INSERT INTO login_codes (id, user_id, code_hash, purpose, expires_at, consumed_at, created_at) VALUES (?,?,?,?,?,NULL,?)"
  ).bind(id, userId, codeHash, 'login', expiresAt, createdAt).run();

  let delivered = false;
  let delivery = 'none';
  // Optional delivery via MAIL_WEBHOOK_URL (JSON POST). No paid service required by default.
  const webhook = String(env.MAIL_WEBHOOK_URL || '').trim();
  if (webhook) {
    try {
      const r = await fetch(webhook, { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ to: email, subject: 'رمز الدخول / Login code', code, expiresInMinutes: LOGIN_CODE_TTL_MIN }) });
      delivered = r.ok;
      delivery = delivered ? 'webhook' : 'webhook_failed';
    } catch { delivery = 'webhook_failed'; }
  }
  return { challengeId: id, expiresAt, maskedEmail: maskEmail(email), code, delivered, delivery };
}

async function handleApi(request, env, url) {
  const method = request.method.toUpperCase();
  const pathname = url.pathname;
  const secure = url.protocol === 'https:';
  const auth = await getAuthUser(request, env);

  // ---- OAuth ----
  if (pathname === '/api/auth/providers' && method === 'GET') {
    return json({ providers: oauthAvailability(env) });
  }

  const oauthMatch = pathname.match(/^\/api\/auth\/oauth\/([a-z]+)\/(start|callback)$/);
  if (oauthMatch) {
    const provider = oauthMatch[1];
    const step = oauthMatch[2];
    const cfg = oauthConfig(env, provider);
    if (!cfg) return json({ error: 'Unknown OAuth provider' }, 404);

    const base = String(env.PUBLIC_ORIGIN || url.origin).replace(/\/+$/, '');
    const redirectUri = base + '/api/auth/oauth/' + provider + '/callback';

    if (!cfg.enabled) {
      return oauthRedirect(base, 'oauth_error=not_configured&provider=' + encodeURIComponent(provider));
    }

    if (step === 'start') {
      if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
      const state = randomHex(16);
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
      return new Response(null, {
        status: 302,
        headers: {
          Location: cfg.authorizeUrl + '?' + params.toString(),
          'Set-Cookie': oauthStateCookie(provider + '.' + state, 600, secure),
          'Cache-Control': 'no-store'
        }
      });
    }

    // callback
    if (method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const providerError = url.searchParams.get('error');
    if (providerError) {
      return oauthRedirect(base, 'oauth_error=denied&provider=' + encodeURIComponent(provider));
    }
    const code = String(url.searchParams.get('code') || '');
    const state = String(url.searchParams.get('state') || '');
    const cookies = parseCookies(request);
    const saved = String(cookies.oauth_state || '');
    const dot = saved.indexOf('.');
    const savedProvider = dot === -1 ? '' : saved.slice(0, dot);
    const savedState = dot === -1 ? '' : saved.slice(dot + 1);
    if (!code || !savedState || savedProvider !== provider || savedState !== state) {
      return oauthRedirect(base, 'oauth_error=state&provider=' + encodeURIComponent(provider));
    }

    try {
      const tokens = await exchangeOAuthCode(cfg, code, redirectUri);
      const profile = await fetchOAuthProfile(cfg, tokens.access_token);
      const user = await signInWithOAuthProfile(env, provider, profile);
      const token = await createSession(env, user.userId);
      const headers = new Headers();
      headers.append('Set-Cookie', makeSessionCookie(token, secure));
      headers.append('Set-Cookie', oauthStateCookie('', 0, secure));
      headers.set('Location', base + '/?oauth=success&provider=' + encodeURIComponent(provider));
      headers.set('Cache-Control', 'no-store');
      return new Response(null, { status: 302, headers });
    } catch (err) {
      return oauthRedirect(base, 'oauth_error=failed&provider=' + encodeURIComponent(provider));
    }
  }

  // ---- Auth ----
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readJson(request);
    const name = cleanText(body.name, 80);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!name || !email || !password) return json({ error: 'يرجى تعبئة جميع الحقول المطلوبة.' }, 400);
    if (!isValidEmail(email)) return json({ error: 'البريد الإلكتروني غير صالح.' }, 400);
    if (password.length < 6) return json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' }, 400);
    const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (existing) return json({ error: 'يوجد حساب بهذا البريد الإلكتروني بالفعل.' }, 409);
    const id = uid('usr_');
    await env.DB.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(id, name, email, await hashPassword(password), nowIso()).run();
    const token = await createSession(env, id);
    return json({ user: publicUser({ id, name, email }, env) }, 201, { 'Set-Cookie': makeSessionCookie(token, secure) });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJson(request);
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!email || !password) return json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' }, 400);
    const row = await env.DB.prepare(
      'SELECT id, name, email, password_hash FROM users WHERE email = ?'
    ).bind(email).first();
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' }, 401);
    }
    // Step 1: password ok -> issue verification code challenge
    const challenge = await createLoginChallenge(env, row.id, row.email);
    const resp = {
      status: 'code_required',
      challengeId: challenge.challengeId,
      expiresAt: challenge.expiresAt,
      maskedEmail: challenge.maskedEmail,
      delivery: challenge.delivery
    };
    // Fallback: when no mail webhook is configured, return code so the service is usable now.
    if (!challenge.delivered) resp.devCode = challenge.code;
    return json(resp, 200);
  }

  if (pathname === '/api/auth/verify-code' && method === 'POST') {
    const body = await readJson(request);
    const challengeId = cleanText(body.challengeId, 120);
    const code = cleanText(body.code, 20).replace(/\s+/g, '');
    if (!challengeId || !code) return json({ error: 'يرجى إدخال رمز التفعيل.' }, 400);
    const row = await env.DB.prepare(
      "SELECT id, user_id, code_hash, expires_at, consumed_at FROM login_codes WHERE id=? AND purpose='login'"
    ).bind(challengeId).first();
    if (!row) return json({ error: 'رمز التفعيل غير صالح. حاول تسجيل الدخول مرة أخرى.' }, 400);
    if (row.consumed_at) return json({ error: 'تم استخدام هذا الرمز بالفعل. اطلب رمزاً جديداً.' }, 400);
    if (new Date(row.expires_at).getTime() <= Date.now()) return json({ error: 'انتهت صلاحية الرمز. سجّل الدخول مرة أخرى لطلب رمز جديد.' }, 400);
    const expected = await hashLoginCode(code, challengeId);
    if (expected !== row.code_hash) return json({ error: 'رمز التفعيل غير صحيح.' }, 401);
    await env.DB.prepare('UPDATE login_codes SET consumed_at=? WHERE id=?').bind(nowIso(), challengeId).run();
    const user = await env.DB.prepare('SELECT id, name, email FROM users WHERE id=?').bind(row.user_id).first();
    if (!user) return json({ error: 'الحساب غير موجود.' }, 404);
    const token = await createSession(env, user.id);
    return json({ user: publicUser({ id: user.id, name: user.name, email: user.email }, env) }, 200, {
      'Set-Cookie': makeSessionCookie(token, secure)
    });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    if (auth && auth.token) {
      await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(auth.token).run();
    }
    return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(secure) });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    return json({ user: auth ? publicUser(auth.user, env) : null });
  }

  // ---- Posts ----
  if (pathname === '/api/posts' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name,
              p.owner_id, p.status, p.created_at, u.name AS owner_name
       FROM posts p LEFT JOIN users u ON u.id = p.owner_id
       WHERE p.status = 'approved'
       ORDER BY datetime(p.created_at) DESC, p.rowid DESC`
    ).all();
    const items = (results || []).map(r => publicPost(r));
    if (auth && auth.user) {
      const mine = await env.DB.prepare(
        `SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name,
                p.owner_id, p.status, p.created_at, u.name AS owner_name
         FROM posts p LEFT JOIN users u ON u.id = p.owner_id
         WHERE p.owner_id = ? AND p.status = 'pending'
         ORDER BY datetime(p.created_at) DESC, p.rowid DESC`
      ).bind(auth.user.id).all();
      for (const row of (mine.results || [])) {
        if (!items.some(p => p.id === row.id)) items.push(publicPost(row));
      }
      items.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    }
    return json({ items });
  }

  if (pathname === '/api/posts' && method === 'POST') {
    if (!auth) return json({ error: '??? ????? ?????? ????? ???? ???????.' }, 401);
    const body = await readJson(request);
    const type = cleanText(body.type, 20).toLowerCase();
    const allowed = new Set(['article', 'image', 'video', 'link', 'guide']);
    if (!allowed.has(type)) return json({ error: '??? ??????? ??? ????.' }, 400);
    const title = cleanText(body.title, 160);
    const description = cleanText(body.description, 10000);
    const urlValue = safeHttpUrl(body.url);
    const alt = cleanText(body.alt, 300);
    const authorName = cleanText(body.author, 80) || auth.user.name;

    if (!title) return json({ error: '???? ????? ????? ??????.' }, 400);
    if (!description) return json({ error: '???? ????? ??? ?? ?? ??????.' }, 400);
    if ((type === 'image' || type === 'video' || type === 'link') && !urlValue) {
      return json({ error: '???? ????? ???? ????? ???? ????? ?? ???????.' }, 400);
    }
    if (cleanText(body.url, 2000) && !urlValue) {
      return json({ error: '?????? ??? ????. ?????? http:// ?? https:// ???.' }, 400);
    }
    if (type === 'image' && !alt) {
      return json({ error: '???? ????? ?? ???? ?????? (??? ?????? ??????).' }, 400);
    }

    const status = isAdmin(auth.user, env) ? 'approved' : 'pending';
    const id = uid('post_');
    const createdAt = nowIso();
    await env.DB.prepare(
      `INSERT INTO posts (id, type, title, description, url, alt, author_name, owner_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, type, title, description, urlValue, alt, authorName, auth.user.id, status, createdAt).run();
    return json({
      item: publicPost({
        id, type, title, description, url: urlValue, alt, author_name: authorName,
        owner_id: auth.user.id, status, created_at: createdAt, owner_name: auth.user.name
      }),
      status
    }, 201);
  }

  // ---- Moderation (admin only) ----
  if (pathname === '/api/moderation/posts' && method === 'GET') {
    if (!auth) return json({ error: '??? ????? ?????? ?????.' }, 401);
    if (!isAdmin(auth.user, env)) return json({ error: '??? ?????? ?????? ?????? ???.' }, 403);
    const statusQ = cleanText(url.searchParams.get('status') || 'pending', 20).toLowerCase();
    const safeStatus = (statusQ === 'approved' || statusQ === 'pending') ? statusQ : 'pending';
    const { results } = await env.DB.prepare(
      `SELECT p.id, p.type, p.title, p.description, p.url, p.alt, p.author_name,
              p.owner_id, p.status, p.created_at, u.name AS owner_name, u.email AS owner_email
       FROM posts p LEFT JOIN users u ON u.id = p.owner_id
       WHERE p.status = ?
       ORDER BY datetime(p.created_at) DESC, p.rowid DESC`
    ).bind(safeStatus).all();
    return json({ items: (results || []).map(r => publicPost(r, { includeOwnerEmail: true })) });
  }

  const approveMatch = pathname.match(/^\/api\/moderation\/posts\/([A-Za-z0-9_\-]+)\/(approve|reject)$/);
  if (approveMatch && method === 'POST') {
    if (!auth) return json({ error: '??? ????? ?????? ?????.' }, 401);
    if (!isAdmin(auth.user, env)) return json({ error: '??? ?????? ?????? ?????? ???.' }, 403);
    const postId = approveMatch[1];
    const action = approveMatch[2];
    const post = await env.DB.prepare('SELECT id, owner_id, status FROM posts WHERE id = ?').bind(postId).first();
    if (!post) return json({ error: '?????? ??? ?????.' }, 404);
    if (action === 'approve') {
      await env.DB.prepare("UPDATE posts SET status = 'approved' WHERE id = ?").bind(postId).run();
      return json({ ok: true, status: 'approved' });
    }
    await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(postId).run();
    return json({ ok: true, status: 'rejected' });
  }

  const postMatch = pathname.match(/^\/api\/posts\/([A-Za-z0-9_\-]+)$/);
  if (postMatch && method === 'DELETE') {
    if (!auth) return json({ error: 'يجب تسجيل الدخول أولاً.' }, 401);
    const postId = postMatch[1];
    const post = await env.DB.prepare('SELECT id, owner_id FROM posts WHERE id = ?').bind(postId).first();
    if (!post) return json({ error: 'العنصر غير موجود.' }, 404);
    if (post.owner_id && post.owner_id !== auth.user.id) {
      return json({ error: 'لا يمكنك حذف عنصر لا يملكه حسابك.' }, 403);
    }
    await env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(postId).run();
    return json({ ok: true });
  }

  // ---- Health ----
  if (pathname === '/api/health' && method === 'GET') {
    return json({ ok: true, time: nowIso() });
  }

  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        const status = err && err.statusCode ? err.statusCode : 500;
        const message = status >= 500 ? 'حدث خطأ في الخادم.' : (err.message || 'Request error');
        return json({ error: message }, status);
      }
    }
    return env.ASSETS.fetch(request);
  }
};
