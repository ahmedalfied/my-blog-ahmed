# مدونتي (My Blog)

مدونة عربية أولاً، متوافقة مع قارئ الشاشة **NVDA**، مع خادم فعلي وقاعدة بيانات ومصادقة حقيقية.

- **الإنتاج (منشور الآن):** Cloudflare Workers + قاعدة بيانات D1 + HTTPS.
  - الرابط: https://my-blog.ahmedalfied.workers.dev
- **التطوير المحلي:** Node.js + SQLite (بدون حزم خارجية).

## المزايا
- تسجيل حساب/دخول حقيقي (كلمات مرور مُجزّأة + جلسات عبر Cookie).
- نشر أنواع متعددة: مقال، صورة، فيديو، رابط، شرح.
- حفظ المحتوى في قاعدة بيانات (D1 على Cloudflare، أو SQLite محلياً).
- واجهة داكنة، تبديل لغة، تخصيص ألوان/تخطيط، ورسائل واضحة لقارئ الشاشة.
- بطاقات الطقس والصلاة وتاريخ/وقت.

> ملاحظة: أزرار OAuth (Google/Facebook/Microsoft/Yahoo/Apple) تعرض تنبيهاً صريحاً حتى تتوفر مفاتيح المزوّدين ونطاق منشور مع روابط callback.

## التشغيل المحلي (Node.js)
المتطلب: Node.js 24+ (أو 22.5+ مع `--experimental-sqlite`).

```bash
node server.js
```
ثم افتح: http://127.0.0.1:3000

قاعدة البيانات المحلية `data.db` تُنشأ تلقائياً ومستبعدة من Git.

## النشر على Cloudflare (Workers + D1)
الملفات: `worker.js` (الـ API)، `schema.sql` (المخطط)، `wrangler.toml` (الإعداد).

```bash
# أول مرة فقط
npx wrangler d1 create my-blog
# ضع database_id الناتج في wrangler.toml ثم:
npx wrangler d1 execute my-blog --file=schema.sql --remote

# كل نشر
npx wrangler deploy
```

المصادقة عبر متغير البيئة `CLOUDFLARE_API_TOKEN` (توكن API بصلاحيات D1 وWorkers Scripts).
ملف التوكن المحلي `.cf_token2` **مستبعد** من Git ومن الأصول العامة — لا ترفعه.

## ملفات المشروع
- `worker.js` — خادم Cloudflare Workers + واجهة `/api/*` (D1).
- `server.js` — خادم Node.js المحلي + SQLite.
- `app.js` — واجهة المستخدم المتصلة بـ `/api/*`.
- `index.html`, `styles.css` — البنية والتنسيقات.
- `schema.sql` — مخطط قاعدة D1 + بيانات أولية.
- `wrangler.toml` — إعداد Cloudflare.
- `render.yaml` — خيار نشر بديل على Render (يتطلب بطاقة للتحقق).

## واجهة API
- `POST /api/auth/register` {name,email,password}
- `POST /api/auth/login` {email,password}
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/providers` — أي مزوّدات OAuth مفعّلة
- `GET /api/auth/oauth/:provider/start` — بدء تسجيل الدخول عبر المزوّد
- `GET /api/auth/oauth/:provider/callback` — عودة المزوّد (تُنشئ الجلسة)
- `GET /api/posts`
- `POST /api/posts` (يتطلب تسجيل الدخول)
- `DELETE /api/posts/:id` (يتطلب تسجيل الدخول)
- `GET /api/health`

## تفعيل تسجيل الدخول عبر Google/Microsoft/Facebook/Yahoo
الكود جاهز على الخادم. يبقى إنشاء تطبيق لدى كل مزوّد وإضافة مفاتيحه كأسرار (Secrets) على Cloudflare.

**رابط إعادة التوجيه (Redirect URI) لكل مزوّد:**
```
https://my-blog.ahmedalfied.workers.dev/api/auth/oauth/google/callback
https://my-blog.ahmedalfied.workers.dev/api/auth/oauth/microsoft/callback
https://my-blog.ahmedalfied.workers.dev/api/auth/oauth/facebook/callback
https://my-blog.ahmedalfied.workers.dev/api/auth/oauth/yahoo/callback
```

**إضافة المفاتيح (مرة واحدة لكل مزوّد):**
```bash
npx wrangler secret put OAUTH_GOOGLE_CLIENT_ID
npx wrangler secret put OAUTH_GOOGLE_CLIENT_SECRET
# وبالمثل: OAUTH_MICROSOFT_*, OAUTH_FACEBOOK_*, OAUTH_YAHOO_*
```
(أو من لوحة Cloudflare: Workers & Pages → my-blog → Settings → Variables and Secrets.)

**من أين تحصل على المفاتيح:**
- **Google:** console.cloud.google.com → APIs & Services → Credentials → Create OAuth client ID (Web application). أضف Redirect URI أعلاه. أنشئ OAuth consent screen (External) وانشر التطبيق.
- **Microsoft:** entra.microsoft.com → App registrations → New registration (الحسابات الشخصية + المؤسسية) → Redirect URI (Web) أعلاه → Certificates & secrets → New client secret.
- **Facebook:** developers.facebook.com/apps → Create app (Consumer) → Facebook Login → Settings → Valid OAuth Redirect URIs أعلاه → Settings → Basic (App ID/Secret).
- **Yahoo:** developer.yahoo.com/apps/create → Redirect URI أعلاه → Scopes: OpenID Connect (Email, Profile) → Client ID/Secret.

> Apple غير مدعوم هنا لأنه يتطلب حساب Apple Developer مدفوعاً (99$/سنة).

## الأمان
- كلمات المرور: PBKDF2-SHA256 (100,000 تكرار) على Cloudflare، وscrypt محلياً.
- الجلسات: رموز عشوائية في Cookie من نوع HttpOnly + SameSite، وتُعلَّم Secure على HTTPS.
- OAuth: تحقّق من `state` عبر Cookie قصيرة العمر، ولا تُخزَّن مفاتيح المزوّدين إلا كأسرار على الخادم.
- بعد الانتهاء من الإعداد، يمكنك إبطال أي توكن Cloudflare شاركته في محادثة، مع الإبقاء على التوكن المحلي غير المشارَك.
