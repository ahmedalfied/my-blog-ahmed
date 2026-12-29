-- D1 schema for the blog (SQLite compatible)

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
  expires_at TEXT NOT NULL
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
  created_at TEXT NOT NULL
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

-- Seed posts (only inserted once thanks to fixed ids + OR IGNORE)
INSERT OR IGNORE INTO posts (id, type, title, description, url, alt, author_name, owner_id, created_at) VALUES
('post_seed_1', 'article', 'مرحباً بك في مدونتي',
 'هذه مقالة تجريبية من الخادم. يمكنك تسجيل الدخول ثم إضافة مقالاتك وصورك وفيديوهاتك وروابطك وشروحاتك.

المدونة الآن مرتبطة بخادم فعلي وقاعدة بيانات دائمة.',
 '', '', 'المدير', NULL, '2026-12-13T10:00:00.000Z'),
('post_seed_2', 'guide', 'كيف تنشر محتوى؟',
 '1. سجّل الدخول أو أنشئ حساباً.
2. افتح قسم إضافة عنصر.
3. اختر النوع وأدخل البيانات.
4. اضغط نشر العنصر.

سيتم حفظ العنصر في قاعدة بيانات الخادم.',
 '', '', 'المدير', NULL, '2026-12-13T09:00:00.000Z'),
('post_seed_3', 'link', 'مستودع المشروع على GitHub',
 'يمكنك تعديل هذا العنصر أو حذفه. الرابط يفتح مستودع المشروع على GitHub.',
 'https://github.com/ahmedalfied/my-blog-ahmed', '', 'المدير', NULL, '2026-12-13T08:00:00.000Z');
