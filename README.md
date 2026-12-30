# مدونتي (My Blog)

مدونة عربية أولاً، متوافقة مع قارئ الشاشة **NVDA**، مع خادم فعلي وقاعدة بيانات ومصادقة حقيقية.

- **الإنتاج (منشور الآن):** Cloudflare Workers + قاعدة بيانات D1 + HTTPS.
  - الرابط: https://my-blog.ahmedalfied.workers.dev
- **التطوير المحلي:** Node.js + SQLite (بدون حزم خارجية).

## المزايا
- تسجيل حساب/دخول حقيقي (كلمات مرور مُجزّأة + جلسات عبر Cookie).
- التحقق بخطوتين عند الدخول بالبريد وكلمة المرور: كلمة المرور ثم **رمز تفعيل من 6 أرقام** (صالح 10 دقائق).
- الدخول عبر **Google** (OAuth 2.0) — مفعّل على النسخة المنشورة ومدعوم محليًا في `server.js`.
- نشر أنواع متعددة: مقال، صورة، فيديو، رابط، شرح.
- **مراجعة قبل النشر:** منشورات الزوار تُحفظ بحالة «بانتظار الموافقة» ولا تظهر للعامة إلا بعد موافقة المدير. منشورات المدير تُنشر مباشرة.
- حفظ المحتوى في قاعدة بيانات (D1 على Cloudflare، أو SQLite محلياً).
- واجهة داكنة، تبديل لغة، تخصيص ألوان/تخطيط، ورسائل واضحة لقارئ الشاشة.
- بطاقات الطقس والصلاة وتاريخ/وقت.

## التشغيل المحلي (Node.js)
المتطلب: Node.js 24+ (أو 22.5+ مع `--experimental-sqlite`).

```bash
node server.js
```
ثم افتح: <http://localhost:3000> (أو <http://127.0.0.1:3000>).

قاعدة البيانات المحلية `data.db` تُنشأ وتُحدَّث جداولها تلقائياً (`oauth_accounts` و`login_codes`) ومستبعدة من Git.

> **مهم:** لا تفتح `index.html` مباشرة بالنقر عليه (`file:///...` فالطلبات إلى `/api/...` لن تصل للخادم والمزوّد سيظهر «غير مُفعّل»). شغّل `node server.js` أو استخدم الرابط المنشور على Cloudflare.

### تفعيل ربط Google محليًا على `localhost:3000`
رابطا العودة المحليان مسجّلان في تطبيق Google الحالي:
```
http://localhost:3000/api/auth/oauth/google/callback
http://127.0.0.1:3000/api/auth/oauth/google/callback
```
يبقى وضع المفاتيح محليًا (لا يمكن قراءة قيمة `Client Secret` من أسرار Cloudflare بعد حفظها — هي للكتابة فقط):
1. انسخ `.env.example` إلى ملف باسم `.dev.vars` في مجلد المشروع (أو `.env`).
2. ضع فيه `OAUTH_GOOGLE_CLIENT_ID` و`OAUTH_GOOGLE_CLIENT_SECRET` (من Google Cloud Console ← Credentials).
3. شغّل `node server.js` ثم افتح `http://localhost:3000` واضغط «المتابعة باستخدام Google».

ملاحظة رمز التفعيل: ما لم تضبط `MAIL_WEBHOOK_URL` (لإرسال الرمز عبر بوابة بريد خارجية)، يظهر الرمز مباشرة داخل نافذة الدخول — وهذا مطابق لسلوك النسخة المنشورة حاليًا.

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
- `POST /api/auth/register` `{name,email,password}` — إنشاء حساب وفتح جلسة
- `POST /api/auth/login` `{email,password}` — الخطوة 1: يعيد `status: 'code_required'` و`challengeId` (و`devCode` عند عدم وجود بوابة بريد)
- `POST /api/auth/verify-code` `{challengeId,code}` — الخطوة 2: يتحقق من الرمز ويفتح الجلسة
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/auth/providers` — المزوّدات المفعّلة حاليًا (`google`)
- `GET /api/auth/oauth/google/start` — بدء تسجيل الدخول عبر Google
- `GET /api/auth/oauth/google/callback` — عودة Google (تُنشئ الجلسة)
- `GET /api/posts`
- `POST /api/posts` (يتطلب تسجيل الدخول) — ينشر المنشور بحالة `pending` للمستخدم العادي و`approved` للمدير
- `DELETE /api/posts/:id` (يتطلب تسجيل الدخول — صاحب العنصر أو المدير)
- `GET /api/moderation/posts?status=pending` (للمدير)
- `POST /api/moderation/posts/:id/approve` (للمدير)
- `POST /api/moderation/posts/:id/reject` (للمدير)

### تحديد المدير
أضف البريد الإلكتروني للمدير (أو أكثر، مفصولة بفواصل) في `.dev.vars` / متغيرات البيئة:
```
ADMIN_EMAILS=you@example.com
```
على Cloudflare (Worker): أضف نفس المتغير كـ Secret/Variable باسم `ADMIN_EMAILS`.
- `GET /api/health`

## تسجيل الدخول عبر Google
المزوّد المفعّل حاليًا هو **Google** فقط (زر واحد في الواجهة)، ومفاتيحه مضبوطة كأسرار على Cloudflare (`OAUTH_GOOGLE_CLIENT_ID` و`OAUTH_GOOGLE_CLIENT_SECRET`).

**رابط إعادة التوجيه (Redirect URI) المسجّل في Google Cloud:**
```
https://my-blog.ahmedalfied.workers.dev/api/auth/oauth/google/callback
```

**إعادة ضبط المفاتيح على Cloudflare (إن لزم):**
```bash
npx wrangler secret put OAUTH_GOOGLE_CLIENT_ID
npx wrangler secret put OAUTH_GOOGLE_CLIENT_SECRET
```
(أو من لوحة Cloudflare: Workers & Pages → my-blog → Settings → Variables and Secrets. تأكد من أن توكن API المستخدم في `CLOUDFLARE_API_TOKEN` صالح — الملف `.cf_token2` الحالي يعمل بينما `.cf_token` القديم منتهٍ.)

**من أين تحصل على المفاتيح:** Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application). أضف Redirect URI أعلاه (وللمحلي `http://localhost:3000/api/auth/oauth/google/callback`)، وانشر شاشة موافقة OAuth (External).

## الأمان
- كلمات المرور: PBKDF2-SHA256 (100,000 تكرار) على Cloudflare، وscrypt محلياً.
- الجلسات: رموز عشوائية في Cookie من نوع HttpOnly + SameSite، وتُعلَّم Secure على HTTPS.
- OAuth: تحقّق من `state` عبر Cookie قصيرة العمر، ولا تُخزَّن مفاتيح المزوّدين إلا كأسرار على الخادم.
- بعد الانتهاء من الإعداد، يمكنك إبطال أي توكن Cloudflare شاركته في محادثة، مع الإبقاء على التوكن المحلي غير المشارَك.
