/**
 * مدونتي الإلكترونية - app.js
 * Frontend connected to real backend API (/api/*).
 * Local-only: appearance settings (localStorage). Auth + content: server (SQLite).
 */
(function () {
  'use strict';

  // ---------------------------
  // Utilities
  // ---------------------------
  function $(id) { return document.getElementById(id); }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normalizeEmail(email) { return String(email || '').trim().toLowerCase(); }
  function safeUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw, window.location.origin);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    } catch (e) {}
    return '';
  }
  function getStorage(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function setStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  async function api(path, options) {
    const opts = Object.assign({ headers: {} }, options || {});
    opts.credentials = 'same-origin';
    opts.headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== 'string') {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    let res;
    try { res = await fetch(path, opts); }
    catch (e) { const err = new Error(t('serverError')); err.status = 0; throw err; }
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');
    if (!res.ok) {
      const msg = (data && data.error) || (typeof data === 'string' && data) || t('serverError');
      const err = new Error(msg); err.status = res.status; err.data = data; throw err;
    }
    return data;
  }

  // ---------------------------
  // i18n
  // ---------------------------
  const I18N = {
    ar: {
      htmlLang:'ar', dir:'rtl',
      pageTitle:'مدونتي — My Blog',
      metaDesc:'مدونة إلكترونية متاحة تدعم المقالات والصور والفيديو والروابط والملفات مع خادم فعلي وتخصيص للواجهة.',
      skipLink:'تخطي إلى المحتوى الرئيسي',
      badge:'مساحتك الرقمية الشخصية',
      welcomeTitle:'مرحباً بك في مدونتي',
      welcomeSub:'منصة بسيطة ومتاحة لنشر المقالات والصور والفيديو والروابط والملفات والشروحات. خصّص الواجهة كما تحب، وتصفّح المحتوى بسهولة مع دعم قارئ الشاشة NVDA.',
      kicker:'واجهة بسيطة، واضحة، ومتجاوبة',
      siteName:'مدونتي',
      siteNameAlt:'My Blog',
      tagline:'مقالات، صور، فيديو، روابط، ملفات، وشروحات في مكان واحد.',
      navContent:'المحتوى', navAdd:'إضافة عنصر', navSettings:'تخصيص', navAbout:'عن المدونة',
      navHome:'الرئيسية', navInfo:'التاريخ والصلاة', navCustomize:'تخصيص', navLabel:'التنقل الرئيسي',
      accountRegion:'حساب المستخدم', guestStatus:'أنت زائر: يمكنك التصفح. سجّل الدخول للنشر.', loggedInAs:'تم تسجيل الدخول باسم: ', loginBtn:'تسجيل الدخول / إنشاء حساب', logoutBtn:'تسجيل الخروج',
      goToContent:'استعرض المحتوى', goToAdd:'أضف عنصراً جديداً', heroNote1:'متوافق مع قارئ الشاشة NVDA', heroNote2:'واجهة قابلة للتخصيص', heroNote3:'حساب ونشر عبر خادم فعلي',
      heroBrowseBtn:'استعرض المحتوى', heroAddBtn:'أضف عنصراً جديداً',
      infoBarLabel:'شريط المعلومات', todayInfoLabel:'معلومات اليوم', dateLabel:'تاريخ اليوم', timeLabel:'الوقت الحالي', hijriLabel:'التاريخ الهجري (تقريبي)',
      weatherLabel:'حالة الطقس', refreshBtn:'تحديث', refreshWeather:'تحديث الطقس', refreshWeatherAria:'تحديث حالة الطقس', refreshPrayerAria:'تحديث مواقيت الصلاة', refreshPrayer:'تحديث المواقيت',
      tempLabel:'درجة الحرارة', weatherStatusLabel:'الحالة', locationLabel:'الموقع', lastUpdateLabel:'آخر تحديث', weatherDesc:'درجة الحرارة الحالية حسب موقعك (يتطلب إذن الموقع).',
      prayerLabel:'مواقيت الصلاة', prayerDesc:'يتم تحديد المواقيت حسب موقعك وطريقة حساب أم القرى.', fajr:'الفجر', sunrise:'الشروق', dhuhr:'الظهر', asr:'العصر', maghrib:'المغرب', isha:'العشاء', prayerNote:'ملاحظة: قد تختلف المواقيت دقائق قليلة حسب إعدادات الجهاز والموقع.',
      contentHeading:'المحتوى المنشور', contentLead:'هنا تظهر المقالات والصور والفيديو والروابط والملفات والشروحات المحفوظة على الخادم.', libraryEyebrow:'المكتبة', libraryTitle:'المحتوى المنشور', libraryLead:'هنا تظهر المقالات والصور والفيديو والروابط والملفات والشروحات المحفوظة على الخادم.',
      filterLabel:'تصفية حسب النوع', searchLabel:'بحث في المحتوى', filterTypeLabel:'تصفية حسب النوع',
      filterAll:'كل الأنواع', filterArticle:'المقالات', filterImage:'الصور', filterVideo:'الفيديو', filterLink:'الروابط/الملفات', filterGuide:'الشروحات', loading:'جارٍ التحميل...',
      noContent:'لا يوجد محتوى بعد. ابدأ بإضافة أول عنصر من نموذج الإضافة أدناه.', emptyState:'لا يوجد محتوى بعد. ابدأ بإضافة أول عنصر من نموذج الإضافة أدناه.', emptyStateLink:'اذهب إلى نموذج الإضافة',
      addHeading:'إضافة عنصر جديد', addLead:'اختر نوع العنصر واملأ البيانات. سيتم حفظ العنصر على الخادم بعد تسجيل الدخول.', addEyebrow:'إنشاء محتوى', addTitle:'إضافة عنصر جديد',
      formType:'نوع العنصر *', itemTypeLabel:'نوع العنصر *', typeArticle:'مقال', typeImage:'صورة', typeVideo:'فيديو', typeLink:'رابط / ملف', typeGuide:'شرح / دليل',
      typeArticles:'مقالات', typeImages:'صور', typeVideos:'فيديو', typeLinks:'روابط/ملفات', typeGuides:'شروحات', typesTitle:'أنواع المحتوى', typeHelp:'يمكنك اختيار نوع المحتوى من القائمة.',
      formTitle:'العنوان *', titleLabel:'العنوان *', formDesc:'الوصف / النص *', descLabel:'الوصف / النص *', formUrl:'الرابط (اختياري)', urlLabel:'الرابط (اختياري)',
      urlHelp:'للصورة ضع رابط الصورة، وللفيديو ضع رابط يوتيوب/فيميو أو ملف فيديو، وللملف ضع رابط التحميل.',
      formImageAlt:'نص بديل للصورة (مهم لذوي الإعاقة البصرية) *', altLabel:'نص بديل للصورة (مهم لذوي الإعاقة البصرية) *', imageAltHelp:'اكتب وصفاً مختصراً وواضحاً لما تحتويه الصورة.', altHelp:'اكتب وصفاً مختصراً وواضحاً لما تحتويه الصورة.',
      formAuthor:'اسم الكاتب (اختياري)', authorLabel:'اسم الكاتب (اختياري)',
      publishBtn:'نشر العنصر', clearBtn:'مسح النموذج', requiredNote:'حقول مطلوبة.',
      publishLoginNote:'النشر يتطلب تسجيل الدخول. يتم حفظ المحتوى والحساب على الخادم (قاعدة بيانات). إعدادات المظهر تُحفظ محلياً على جهازك.',
      settingsHeading:'تخصيص المظهر واللغة', settingsLead:'غيّر لغة الواجهة، اللون، حجم الخط، تخطيط الصفحة، وخيارات العرض. يتم حفظ إعدادات المظهر محلياً على هذا الجهاز.',
      settingsLangColor:'اللغة واللون', settingsLanguage:'لغة الواجهة', settingsTheme:'لون الواجهة', themeTeal:'تركواز', themeBlue:'أزرق', themePurple:'بنفسجي', themeAmber:'كهرماني', themeRose:'وردي', themeCustom:'مخصص',
      colorTeal:'تركواز', colorBlue:'أزرق', colorPurple:'بنفسجي', colorGold:'كهرماني', colorRose:'وردي',
      customColor:'لون مخصص', customColorLabel:'لون مخصص', customColorHelp:'اختر لوناً مخصصاً ثم اضغط تطبيق.', applyColor:'تطبيق اللون', applyColorBtn:'تطبيق اللون',
      settingsLayout:'التخطيط والعرض', fontSize:'حجم الخط', fontSizeLabel:'حجم الخط', fontNormal:'عادي', fontMedium:'عادي', fontLarge:'كبير', fontXLarge:'كبير جداً', fontSmall:'صغير',
      layoutWidth:'عرض الصفحة', layoutWidthLabel:'عرض الصفحة', widthNormal:'عادي', layoutNormal:'عادي', widthWide:'واسع', layoutWide:'واسع', layoutNarrow:'ضيق',
      cardStyle:'كثافة البطاقات', cardStyleLabel:'كثافة البطاقات', cardsComfort:'مريحة', cardsComfortable:'مريحة', cardsCompact:'مضغوطة', cardsSpacious:'واسعة',
      settingsVisibility:'إظهار/إخفاء الأقسام', showSections:'إظهار/إخفاء الأقسام', showHero:'إظهار رسالة الترحيب', showInfo:'إظهار التاريخ والطقس والصلاة', showAbout:'إظهار قسم حول المدونة',
      toggleHero:'إظهار رسالة الترحيب', toggleInfo:'إظهار التاريخ والطقس والصلاة', toggleAbout:'إظهار قسم حول المدونة',
      bgStyle:'نمط الخلفية', bgStyleLabel:'نمط الخلفية', bgDark:'داكن (افتراضي)', bgDarker:'داكن أكثر', bgLight:'فاتح', resetSettingsBtn:'إعادة ضبط الإعدادات', resetBtn:'إعادة ضبط الإعدادات',
      appearanceHeading:'المظهر', appearanceDesc:'غيّر اللون والخط والعرض وكثافة البطاقات.', langHeading:'اللغة', langDesc:'اختر لغة واجهة المدونة.', langLabel:'لغة الواجهة', langNote:'يتم تطبيق اللغة على عناصر الواجهة فوراً.', themeHeading:'لون الواجهة', themeDesc:'اختر لون الواجهة الأساسي.',
      settingsFooterNote:'ملاحظة: تسجيل الدخول والمحتوى يعملان عبر خادم فعلي (API + قاعدة بيانات على الخادم). إعدادات المظهر فقط تُحفظ محلياً على هذا المتصفح. تسجيل الدخول عبر Google/Microsoft/Facebook/Yahoo يعمل بعد إعداد مفاتيح كل مزوّد.',
      aboutHeading:'حول المدونة', aboutTitle:'حول المدونة', aboutEyebrow:'معلومات سريعة',
      aboutWhat:'ماذا تدعم هذه المدونة؟', aboutWhatText:'مقالات، صور، فيديو، روابط ملفات، شروحات وأدلة — مع حذف وتصفية وبحث وحفظ على الخادم.',
      aboutA11y:'إتاحة الوصول (NVDA)', aboutA11yText:'عناوين منظمة، تسميات واضحة، تنقل بلوحة المفاتيح، رسائل حالة مباشرة، ونص بديل للصور.',
      aboutStorage:'التخصيص والحساب', aboutStorageText:'يمكنك تغيير اللغة واللون والتخطيط. حساب النشر والمحتوى محفوظان على الخادم (قاعدة بيانات) مع جلسة تسجيل دخول.',
      storageTitle:'التخصيص والحساب', storageText:'الحساب والمحتوى محفوظان على الخادم. إعدادات المظهر محفوظة محلياً.',
      aboutCard1Title:'ماذا تدعم هذه المدونة؟', aboutCard1Text:'مقالات، صور، فيديو، روابط ملفات، شروحات وأدلة — مع حذف وتصفية وبحث وحفظ على الخادم.',
      aboutCard2Title:'إتاحة الوصول (NVDA)', aboutCard2Text:'عناوين منظمة، تسميات واضحة، تنقل بلوحة المفاتيح، رسائل حالة مباشرة، ونص بديل للصور.',
      aboutCard3Title:'التخصيص والحساب', aboutCard3Text:'يمكنك تغيير اللغة واللون والتخطيط. الحساب والمحتوى محفوظان على الخادم.',
      footerCopy:'© ' + new Date().getFullYear() + ' مدونتي. تصميم بسيط ومتوافق مع NVDA.', footerNote:'متصل بخادم فعلي لحفظ الحسابات والمحتوى.', footerLang:'اللغة', footerLangLabel:'اللغة', footerBy:'يعمل بخادم Node.js وقاعدة بيانات SQLite.', footerSmall:'المحتوى والحساب محفوظان على الخادم. إعدادات المظهر محفوظة محلياً.', footerText:'© ' + new Date().getFullYear() + ' مدونتي. تصميم بسيط ومتوافق مع NVDA.',
      backToTop:'العودة للأعلى',
      modalTitle:'تسجيل الدخول', modalClose:'إغلاق', closeBtn:'إغلاق',
      modalIntro:'سجّل الدخول بالبريد الإلكتروني وكلمة المرور ثم أدخل رمز التفعيل.', authLead:'سجّل الدخول بالبريد الإلكتروني وكلمة المرور، ثم أدخل رمز التفعيل لإكمال الدخول إلى الخدمة.',
      modalOAuthNote:'يمكنك أيضاً الدخول عبر Google.', authNote:'بعد إدخال كلمة المرور سيُطلب منك رمز تفعيل لإكمال الدخول. يمكنك أيضاً استخدام Google.',
      authOr:'أو', orText:'أو', continueWith:'المتابعة باستخدام', codeLabel:'رمز التفعيل', codeSentHint:'تم إنشاء رمز تفعيل لحسابك ({email}). أدخله أدناه لإكمال الدخول.', devCodeHint:'رمزك هو:', codeSentNotice:'أدخل رمز التفعيل لحساب {email} لإكمال الدخول.', verifySubmit:'تأكيد الدخول', backToLogin:'رجوع', codeExpired:'انتهت الجلسة المؤقتة. سجّل الدخول مرة أخرى.', codeInvalid:'رمز التفعيل غير صحيح.', codeRequired:'يرجى إدخال رمز التفعيل.',
      tabLogin:'تسجيل الدخول', tabRegister:'إنشاء حساب', loginTab:'تسجيل الدخول', registerTab:'إنشاء حساب',
      emailLabel:'البريد الإلكتروني', passwordLabel:'كلمة المرور', nameLabel:'الاسم', passwordHint:'6 أحرف على الأقل.', passwordHelp:'6 أحرف على الأقل.', loginSubmit:'دخول', registerSubmit:'إنشاء الحساب',
      tipsTitle:'ملاحظات سريعة', tip1:'متوافق مع قارئ الشاشة NVDA', tip2:'واجهة قابلة للتخصيص', tip3:'حساب ونشر عبر خادم فعلي', tip4:'يمكنك تغيير اللغة من أسفل الصفحة', tip5:'إعدادات المظهر تُحفظ على هذا الجهاز',
      accountEyebrow:'الحساب',
      weatherError:'تعذر جلب الطقس الآن. تحقق من الاتصال أو إذن الموقع.', weatherUnavailable:'المتصفح لا يدعم تحديد الموقع. يمكنك تجربة متصفح آخر.', geoDenied:'تم رفض إذن الموقع. اسمح بالوصول للموقع ثم اضغط تحديث.', geoUnavailable:'تعذر تحديد الموقع حالياً.', geoTimeout:'انتهت مهلة تحديد الموقع. حاول مرة أخرى.', geoUnsupported:'المتصفح لا يدعم تحديد الموقع.',
      prayerError:'تعذر جلب مواقيت الصلاة الآن. تحقق من الاتصال أو إذن الموقع.', nextPrayer:'الصلاة القادمة: ', cachedTimes:'يتم عرض آخر مواقيت محفوظة مؤقتاً.',
      invalidLogin:'البريد الإلكتروني أو كلمة المرور غير صحيحة.', emailExists:'يوجد حساب بهذا البريد الإلكتروني بالفعل.', passwordShort:'كلمة المرور يجب أن تكون 6 أحرف على الأقل.', fillRequired:'يرجى تعبئة جميع الحقول المطلوبة بشكل صحيح.',
      loginSuccess:'تم تسجيل الدخول بنجاح.', registerSuccess:'تم إنشاء الحساب وتسجيل الدخول بنجاح.', logoutSuccess:'تم تسجيل الخروج.', providerLinked:'تم تسجيل الدخول عبر: ', mustLogin:'يجب تسجيل الدخول أولاً لنشر محتوى. اضغط زر تسجيل الدخول بالأعلى.',
      publishSuccess:'تم نشر العنصر وحفظه على الخادم.', publishPending:'تم إرسال العنصر وهو بانتظار موافقة المدير قبل ظهوره للعامة.', pendingBadge:'بانتظار الموافقة', pendingNote:'هذا العنصر بانتظار موافقة المدير ولن يظهر للعامة بعد.', moderationTitle:'مراجعة المنشورات', moderationLead:'منشورات بانتظار موافقة المدير قبل ظهورها للعامة.', moderationEmpty:'لا توجد منشورات بانتظار الموافقة.', moderationApprove:'موافقة ونشر', moderationReject:'رفض وحذف', moderationApproved:'تمت الموافقة على المنشور ونُشر.', moderationRejected:'تم رفض المنشور وحذفه.', moderationRefresh:'تحديث القائمة', moderationCount:'{n} بانتظار المراجعة', moderationForAdmins:'هذه اللوحة تظهر للمدير فقط.',  titleRequired:'يرجى كتابة عنوان للعنصر.', descRequired:'يرجى كتابة وصف أو نص للعنصر.', urlRequired:'يرجى إدخال رابط مناسب لهذا النوع من العناصر.', urlInvalid:'الرابط غير صالح. تأكد أنه يبدأ بـ https:// أو http://', altRequired:'يرجى كتابة نص بديل للصورة (مهم لإتاحة الوصول).',
      deleteConfirm:'هل تريد حذف العنصر: "{name}"؟', postDeleted:'تم حذف العنصر: ', postAdded:'تمت إضافة العنصر: ', shownItems:'عدد العناصر المعروضة الآن: {n}', deleteBtn:'حذف', deleteAria:'حذف العنصر: {title}', untitled:'بدون عنوان', byAuthor:'بواسطة: ', publishedAt:'تاريخ النشر: ',
      openLink:'فتح الرابط', openVideo:'فتح الفيديو', openImage:'فتح الصورة', openFile:'فتح الملف/الرابط', openRef:'فتح المرجع', openRelated:'فتح الرابط المرتبط', opensNewTab:' (يفتح في تبويب جديد)',
      noImageUrl:'لا يوجد رابط صورة.', imgLoadError:'تعذر تحميل الصورة. تحقق من الرابط.', itemsCount:'عرض {shown} من أصل {total} عنصر', oneItem:'عرض عنصر واحد من أصل عنصر واحد', settingsSaved:'تم حفظ الإعدادات.', settingsReset:'تمت إعادة ضبط الإعدادات.',
      urlLabelImage:'رابط الصورة', urlLabelVideo:'رابط الفيديو', urlLabelLink:'رابط الملف/الموقع', urlLabelGuide:'رابط مرجعي (اختياري)', urlLabelArticle:'رابط مرتبط (اختياري)',
      urlHelpImage:'ضع رابطاً مباشراً للصورة (مثلاً ينتهي بـ jpg/png أو رابط صورة صالح).', urlHelpVideo:'يدعم يوتيوب/فيميو أو رابط ملف فيديو مباشر (mp4/webm/ogg).', urlHelpLink:'ضع رابط صفحة أو ملف للتحميل/الفتح.', urlHelpGuide:'يمكنك إضافة رابط مرجعي اختياري.', urlHelpArticle:'يمكنك إضافة رابط مصدر أو مرجع اختياري.',
      serverError:'حدث خطأ في الاتصال بالخادم. تأكد أن الخادم يعمل ثم حاول مرة أخرى.', sessionExpired:'انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى.', saveFailed:'تعذر حفظ العنصر على الخادم.', deleteFailed:'تعذر حذف العنصر.', loadFailed:'تعذر تحميل المحتوى من الخادم.', unauthorizedDelete:'لا يمكنك حذف هذا العنصر لأنك لست صاحبه.',
      oauthNotConfigured:'هذا المزوّد غير مُفعّل حالياً. استخدم البريد الإلكتروني وكلمة المرور.',
      oauthFailed:'تعذر إكمال تسجيل الدخول عبر Google. حاول مرة أخرى أو استخدم البريد وكلمة المرور.',
      providerLoginSuccess:'تم تسجيل الدخول عبر {provider} بنجاح.',
      noscript:'يحتاج هذا الموقع إلى تفعيل JavaScript لعرض الوقت والطقس ومواقيت الصلاة وإدارة المحتوى.'
    },
    en: {
      htmlLang:'en', dir:'ltr',
      pageTitle:'My Blog — مدونتي',
      metaDesc:'An accessible blog supporting articles, images, videos, links and files with a real backend and UI customization.',
      skipLink:'Skip to main content',
      badge:'Your personal digital space',
      welcomeTitle:'Welcome to My Blog',
      welcomeSub:'A simple, accessible platform for publishing articles, images, videos, links, files, and guides. Customize the interface and browse easily with NVDA screen reader support.',
      kicker:'Simple, clear, responsive',
      siteName:'My Blog',
      siteNameAlt:'مدونتي',
      tagline:'Articles, images, videos, links, files, and guides in one place.',
      navContent:'Content', navAdd:'Add Item', navSettings:'Customize', navAbout:'About',
      navHome:'Home', navInfo:'Date & Prayer', navCustomize:'Customize', navLabel:'Main navigation',
      accountRegion:'User account', guestStatus:'You are browsing as a guest. Sign in to publish.', loggedInAs:'Signed in as: ', loginBtn:'Sign in / Create account', logoutBtn:'Sign out',
      goToContent:'Browse content', goToAdd:'Add a new item', heroNote1:'NVDA screen-reader friendly', heroNote2:'Customizable interface', heroNote3:'Real server-backed account & publishing',
      heroBrowseBtn:'Browse content', heroAddBtn:'Add a new item',
      infoBarLabel:'Info bar', todayInfoLabel:"Today's information", dateLabel:"Today's date", timeLabel:'Current time', hijriLabel:'Hijri date (approx.)',
      weatherLabel:'Weather', refreshBtn:'Refresh', refreshWeather:'Refresh weather', refreshWeatherAria:'Refresh weather', refreshPrayerAria:'Refresh prayer times', refreshPrayer:'Refresh prayer times',
      tempLabel:'Temperature', weatherStatusLabel:'Condition', locationLabel:'Location', lastUpdateLabel:'Last updated', weatherDesc:'Current temperature based on your location (requires location permission).',
      prayerLabel:'Prayer times', prayerDesc:'Times are based on your location using Umm Al-Qura calculation.', fajr:'Fajr', sunrise:'Sunrise', dhuhr:'Dhuhr', asr:'Asr', maghrib:'Maghrib', isha:'Isha', prayerNote:'Note: times may differ by a few minutes depending on device/location settings.',
      contentHeading:'Published content', contentLead:'Articles, images, videos, links, files, and guides saved on the server appear here.', libraryEyebrow:'Library', libraryTitle:'Published content', libraryLead:'Articles, images, videos, links, files, and guides saved on the server appear here.',
      filterLabel:'Filter by type', searchLabel:'Search content', filterTypeLabel:'Filter by type',
      filterAll:'All types', filterArticle:'Articles', filterImage:'Images', filterVideo:'Videos', filterLink:'Links/Files', filterGuide:'Guides', loading:'Loading...',
      noContent:'No content yet. Start by adding your first item using the form below.', emptyState:'No content yet. Start by adding your first item using the form below.', emptyStateLink:'Go to the add form',
      addHeading:'Add a new item', addLead:'Choose the item type and fill in the details. The item will be saved on the server after sign-in.', addEyebrow:'Create content', addTitle:'Add a new item',
      formType:'Item type *', itemTypeLabel:'Item type *', typeArticle:'Article', typeImage:'Image', typeVideo:'Video', typeLink:'Link / File', typeGuide:'Guide / Explanation',
      typeArticles:'Articles', typeImages:'Images', typeVideos:'Videos', typeLinks:'Links/Files', typeGuides:'Guides', typesTitle:'Content types', typeHelp:'You can choose the content type from the list.',
      formTitle:'Title *', titleLabel:'Title *', formDesc:'Description / text *', descLabel:'Description / text *', formUrl:'URL (optional)', urlLabel:'URL (optional)',
      urlHelp:'For an image use the image URL, for video use YouTube/Vimeo or a direct video file, for a file use a download link.',
      formImageAlt:'Image alt text (important for accessibility) *', altLabel:'Image alt text (important for accessibility) *', imageAltHelp:'Write a short, clear description of what the image contains.', altHelp:'Write a short, clear description of what the image contains.',
      formAuthor:'Author name (optional)', authorLabel:'Author name (optional)',
      publishBtn:'Publish item', clearBtn:'Clear form', requiredNote:'Required fields.',
      publishLoginNote:'Publishing requires sign-in. Content and accounts are stored on the server (database). Appearance settings are stored locally on your device.',
      settingsHeading:'Appearance & language', settingsLead:'Change interface language, color, font size, layout, and visibility. Appearance settings are saved locally on this device.',
      settingsLangColor:'Language & color', settingsLanguage:'Interface language', settingsTheme:'Interface color', themeTeal:'Teal', themeBlue:'Blue', themePurple:'Purple', themeAmber:'Amber', themeRose:'Rose', themeCustom:'Custom',
      colorTeal:'Teal', colorBlue:'Blue', colorPurple:'Purple', colorGold:'Amber', colorRose:'Rose',
      customColor:'Custom color', customColorLabel:'Custom color', customColorHelp:'Pick a custom color then click Apply.', applyColor:'Apply color', applyColorBtn:'Apply color',
      settingsLayout:'Layout & display', fontSize:'Font size', fontSizeLabel:'Font size', fontNormal:'Normal', fontMedium:'Normal', fontLarge:'Large', fontXLarge:'Extra large', fontSmall:'Small',
      layoutWidth:'Page width', layoutWidthLabel:'Page width', widthNormal:'Normal', layoutNormal:'Normal', widthWide:'Wide', layoutWide:'Wide', layoutNarrow:'Narrow',
      cardStyle:'Card density', cardStyleLabel:'Card density', cardsComfort:'Comfortable', cardsComfortable:'Comfortable', cardsCompact:'Compact', cardsSpacious:'Spacious',
      settingsVisibility:'Show/hide sections', showSections:'Show/hide sections', showHero:'Show welcome message', showInfo:'Show date, weather & prayer section', showAbout:'Show about section',
      toggleHero:'Show welcome message', toggleInfo:'Show date, weather & prayer section', toggleAbout:'Show about section',
      bgStyle:'Background style', bgStyleLabel:'Background style', bgDark:'Dark (default)', bgDarker:'Darker', bgLight:'Light', resetSettingsBtn:'Reset settings', resetBtn:'Reset settings',
      appearanceHeading:'Appearance', appearanceDesc:'Change color, font, width, and card density.', langHeading:'Language', langDesc:'Choose the blog interface language.', langLabel:'Interface language', langNote:'Language applies to the interface immediately.', themeHeading:'Interface color', themeDesc:'Choose the main interface color.',
      settingsFooterNote:'Note: sign-in and content use a real server backend (API + server database). Only appearance settings are stored locally in this browser. Sign-in with Google/Microsoft/Facebook/Yahoo works once each provider key is configured.',
      aboutHeading:'About this blog', aboutTitle:'About this blog', aboutEyebrow:'Quick info',
      aboutWhat:'What does it support?', aboutWhatText:'Articles, images, videos, file links, and guides — with delete, filter, search, and server-side storage.',
      aboutA11y:'Accessibility (NVDA)', aboutA11yText:'Clear headings, labels, keyboard navigation, live status messages, and image alt text.',
      aboutStorage:'Customization & account', aboutStorageText:'Change language, color, and layout. The publishing account and content are stored on the server (database) with a login session.',
      storageTitle:'Customization & account', storageText:'Account and content are stored on the server. Appearance settings are stored locally.',
      aboutCard1Title:'What does it support?', aboutCard1Text:'Articles, images, videos, file links, and guides — with delete, filter, search, and server-side storage.',
      aboutCard2Title:'Accessibility (NVDA)', aboutCard2Text:'Clear headings, labels, keyboard navigation, live status messages, and image alt text.',
      aboutCard3Title:'Customization & account', aboutCard3Text:'Change language, color, and layout. The publishing account and content are stored on the server.',
      footerCopy:'© ' + new Date().getFullYear() + ' My Blog. Simple and NVDA-friendly design.', footerNote:'Connected to a real backend for accounts and content.', footerLang:'Language', footerLangLabel:'Language', footerBy:'Runs on Node.js with a SQLite database.', footerSmall:'Content and accounts are stored on the server. Appearance settings are stored locally.', footerText:'© ' + new Date().getFullYear() + ' My Blog. Simple and NVDA-friendly design.',
      backToTop:'Back to top',
      modalTitle:'Sign in', modalClose:'Close', closeBtn:'Close',
      modalIntro:'Sign in with your email and password, then enter the verification code.', authLead:'Sign in with your email and password, then enter the verification code to access the service.',
      modalOAuthNote:'You can also sign in with Google.', authNote:'After entering your password, a verification code will be required to complete sign-in. You can also use Google.',
      authOr:'or', orText:'or', continueWith:'Continue with', codeLabel:'Verification code', codeSentHint:'A verification code was created for your account ({email}). Enter it below to complete sign-in.', devCodeHint:'Your code is:', codeSentNotice:'Enter the verification code for {email} to complete sign-in.', verifySubmit:'Confirm sign-in', backToLogin:'Back', codeExpired:'Temporary session expired. Please sign in again.', codeInvalid:'Incorrect verification code.', codeRequired:'Please enter the verification code.',
      tabLogin:'Sign in', tabRegister:'Create account', loginTab:'Sign in', registerTab:'Create account',
      emailLabel:'Email', passwordLabel:'Password', nameLabel:'Name', passwordHint:'At least 6 characters.', passwordHelp:'At least 6 characters.', loginSubmit:'Sign in', registerSubmit:'Create account',
      tipsTitle:'Quick notes', tip1:'NVDA screen-reader friendly', tip2:'Customizable interface', tip3:'Real server-backed account & publishing', tip4:'You can change language at the bottom of the page', tip5:'Appearance settings are saved on this device',
      accountEyebrow:'Account',
      weatherError:'Could not load weather right now. Check connection or location permission.', weatherUnavailable:'This browser does not support geolocation. Try another browser.', geoDenied:'Location permission was denied. Allow location access then press refresh.', geoUnavailable:'Location is currently unavailable.', geoTimeout:'Location request timed out. Please try again.', geoUnsupported:'This browser does not support geolocation.',
      prayerError:'Could not load prayer times right now. Check connection or location permission.', nextPrayer:'Next prayer: ', cachedTimes:'Showing last saved prayer times temporarily.',
      invalidLogin:'Incorrect email or password.', emailExists:'An account with this email already exists.', passwordShort:'Password must be at least 6 characters.', fillRequired:'Please fill all required fields correctly.',
      loginSuccess:'Signed in successfully.', registerSuccess:'Account created and signed in successfully.', logoutSuccess:'Signed out.', providerLinked:'Signed in via: ', mustLogin:'You must sign in first to publish content. Use the sign-in button above.',
      publishSuccess:'Item published and saved on the server.', publishPending:'Your item was submitted and is waiting for admin approval before it becomes public.', pendingBadge:'Pending approval', pendingNote:'This item is waiting for admin approval and is not public yet.', moderationTitle:'Post moderation', moderationLead:'Submissions waiting for admin approval before they appear publicly.', moderationEmpty:'No posts are waiting for approval.', moderationApprove:'Approve & publish', moderationReject:'Reject & delete', moderationApproved:'Post approved and published.', moderationRejected:'Post rejected and deleted.', moderationRefresh:'Refresh list', moderationCount:'{n} pending review', moderationForAdmins:'This panel is visible to admins only.',  titleRequired:'Please enter a title.', descRequired:'Please enter a description/text.', urlRequired:'Please enter a valid URL for this item type.', urlInvalid:'Invalid URL. Make sure it starts with https:// or http://', altRequired:'Please provide image alt text (important for accessibility).',
      deleteConfirm:'Delete item: "{name}"?', postDeleted:'Item deleted: ', postAdded:'Item added: ', shownItems:'Items shown now: {n}', deleteBtn:'Delete', deleteAria:'Delete item: {title}', untitled:'Untitled', byAuthor:'By: ', publishedAt:'Published: ',
      openLink:'Open link', openVideo:'Open video', openImage:'Open image', openFile:'Open file/link', openRef:'Open reference', openRelated:'Open related link', opensNewTab:' (opens in a new tab)',
      noImageUrl:'No image URL.', imgLoadError:'Could not load image. Check the URL.', itemsCount:'Showing {shown} of {total} items', oneItem:'Showing 1 of 1 item', settingsSaved:'Settings saved.', settingsReset:'Settings reset.',
      urlLabelImage:'Image URL', urlLabelVideo:'Video URL', urlLabelLink:'File/page URL', urlLabelGuide:'Reference URL (optional)', urlLabelArticle:'Related URL (optional)',
      urlHelpImage:'Provide a direct image URL (e.g. ends with jpg/png or a valid image link).', urlHelpVideo:'Supports YouTube/Vimeo or a direct video file URL (mp4/webm/ogg).', urlHelpLink:'Provide a page or file URL to open/download.', urlHelpGuide:'You can add an optional reference URL.', urlHelpArticle:'You can add an optional source/reference URL.',
      serverError:'Could not connect to the server. Make sure it is running and try again.', sessionExpired:'Your session expired. Please sign in again.', saveFailed:'Could not save the item on the server.', deleteFailed:'Could not delete the item.', loadFailed:'Could not load content from the server.', unauthorizedDelete:'You cannot delete this item because you do not own it.',
      oauthNotConfigured:'This provider is not enabled. Use email and password.',
      oauthFailed:'Could not complete sign-in with Google. Try again or use email and password.',
      providerLoginSuccess:'Signed in with {provider} successfully.',
      noscript:'This site needs JavaScript enabled to show time, weather, prayer times, and manage content.'
    }
  };

  let currentLang = 'ar';
  function t(key, vars) {
    const dict = I18N[currentLang] || I18N.ar;
    let str = (dict && dict[key] != null) ? dict[key] : (I18N.ar[key] != null ? I18N.ar[key] : key);
    if (vars) Object.keys(vars).forEach(k => { str = str.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k])); });
    return str;
  }

  function applyLanguage(lang) {
    currentLang = (lang === 'en') ? 'en' : 'ar';
    const dict = I18N[currentLang];
    document.documentElement.lang = dict.htmlLang;
    document.documentElement.dir = dict.dir;
    document.title = dict.pageTitle;
    const metaDesc = q('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', dict.metaDesc);
    const skip = q('.skip-link');
    if (skip) skip.textContent = dict.skipLink;
    qa('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n'); if (!key) return;
      const val = t(key);
      if (/_html$/.test(key)) el.innerHTML = val; else el.textContent = val;
    });
    qa('[data-i18n-placeholder]').forEach(el => { const key = el.getAttribute('data-i18n-placeholder'); if (key) el.setAttribute('placeholder', t(key)); });
    qa('[data-i18n-aria-label]').forEach(el => { const key = el.getAttribute('data-i18n-aria-label'); if (key) el.setAttribute('aria-label', t(key)); });
    qa('[data-i18n-title]').forEach(el => { const key = el.getAttribute('data-i18n-title'); if (key) el.setAttribute('title', t(key)); });
    const sel = $('language-select'); const sel2 = $('language-select-footer');
    if (sel) sel.value = currentLang; if (sel2) sel2.value = currentLang;
    updateAuthUI();
    updateFormForType();
    renderList(false);
    refreshDateTime(true);
    renderPrayerTimes(lastPrayerPayload);
    renderWeather(lastWeatherPayload);
  }

  // ---------------------------
  // Settings (local only)
  // ---------------------------
  const SETTINGS_KEY = 'blog_settings';
  const defaultSettings = { lang:'ar', theme:'teal', customColor:'#2fb89a', fontSize:'medium', layoutWidth:'normal', cardStyle:'comfortable', bgStyle:'dark', showHero:true, showInfo:true, showAbout:true };
  function loadSettings() { return Object.assign({}, defaultSettings, getStorage(SETTINGS_KEY, {})); }
  function saveSettings(patch) { const next = Object.assign({}, loadSettings(), patch || {}); setStorage(SETTINGS_KEY, next); return next; }
  function themeColorFromSettings(s) { const presets = { teal:'#2fb89a', blue:'#4da3ff', purple:'#9b7dff', amber:'#f0a35a', rose:'#e07a9a' }; return s.theme === 'custom' ? (s.customColor || '#2fb89a') : (presets[s.theme] || presets.teal); }
  function applyAppearance(s) {
    const r = document.documentElement;
    const color = themeColorFromSettings(s);
    r.style.setProperty('--primary', color);
    r.style.setProperty('--primary-strong', color);
    r.style.setProperty('--primary-soft', color + '22');
    r.style.setProperty('--focus', color);
    r.style.setProperty('--font-scale', s.fontSize === 'large' ? '1.08' : (s.fontSize === 'xlarge' ? '1.18' : '1'));
    r.style.setProperty('--content-width', s.layoutWidth === 'wide' ? '1360px' : '1180px');
    document.body.classList.toggle('bg-light', s.bgStyle === 'light');
    document.body.classList.toggle('bg-darker', s.bgStyle === 'darker');
    const grid = $('content-list');
    if (grid) { grid.classList.toggle('cards-compact', s.cardStyle === 'compact'); grid.classList.toggle('cards-spacious', s.cardStyle === 'spacious'); }
    const hero = q('.welcome-hero'); if (hero) hero.hidden = !s.showHero;
    const info = $('info-bar'); if (info) info.hidden = !s.showInfo;
    const about = $('about'); if (about) about.hidden = !s.showAbout;
  }
  function syncSettingsUI(s) {
    const map = { 'language-select': s.lang, 'language-select-footer': s.lang, 'font-size-select': s.fontSize, 'layout-width-select': s.layoutWidth, 'card-style-select': s.cardStyle, 'bg-style-select': s.bgStyle };
    Object.keys(map).forEach(id => { const el = $(id); if (el) el.value = map[id]; });
    const hero = $('toggle-hero'); if (hero) hero.checked = !!s.showHero;
    const info = $('toggle-info'); if (info) info.checked = !!s.showInfo;
    const about = $('toggle-about'); if (about) about.checked = !!s.showAbout;
    const custom = $('custom-color'); if (custom) custom.value = s.customColor || '#2fb89a';
    qa('input[name="theme-color"]').forEach(r => { r.checked = (r.value === s.theme); });
  }
  function announceSettings(msg) { const el = $('settings-saved'); if (el) { el.textContent = msg; setTimeout(()=>{ if(el.textContent===msg) el.textContent=''; }, 2500); } }

  // ---------------------------
  // Date & Time
  // ---------------------------
  let clockTimer = null;
  let lastDateKey = '';
  function formatDate(date, lang) {
    try { return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-EG', { weekday:'long', year:'numeric', month:'long', day:'numeric' }).format(date); }
    catch (e) { return date.toLocaleDateString(); }
  }
  function formatTime(date, lang) {
    try { return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-EG', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:true }).format(date); }
    catch (e) { return date.toLocaleTimeString(); }
  }
  function formatHijri(date, lang) {
    try { return new Intl.DateTimeFormat(lang === 'en' ? 'en-US-u-ca-islamic-umalqura' : 'ar-SA-u-ca-islamic-umalqura', { weekday:'long', year:'numeric', month:'long', day:'numeric' }).format(date); }
    catch (e) { return 'â€”'; }
  }
  function refreshDateTime(forceDate) {
    const now = new Date();
    const dateKey = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
    const d = $('current-date'); const tEl = $('current-time'); const h = $('hijri-date');
    if (tEl) tEl.textContent = formatTime(now, currentLang);
    if ((forceDate || dateKey !== lastDateKey) && d) { d.textContent = formatDate(now, currentLang); lastDateKey = dateKey; }
    if ((forceDate || dateKey !== lastDateKey) && h) { h.textContent = formatHijri(now, currentLang); }
  }
  function startClock() { refreshDateTime(true); if (clockTimer) clearInterval(clockTimer); clockTimer = setInterval(() => refreshDateTime(false), 1000); }

  // ---------------------------
  // Weather (Open-Meteo)
  // ---------------------------
  const LOCATION_KEY = 'blog_location';
  let lastWeatherPayload = null;
  function weatherCodeToText(code) {
    const map = {
      0: {ar:'ط³ظ…ط§ط، طµط§ظپظٹط©', en:'Clear sky'}, 1:{ar:'ط؛ط§ظ„ط¨ط§ظ‹ طµط§ظپظچ',en:'Mainly clear'}, 2:{ar:'ط؛ط§ط¦ظ… ط¬ط²ط¦ظٹط§ظ‹',en:'Partly cloudy'}, 3:{ar:'ط؛ط§ط¦ظ…',en:'Overcast'},
      45:{ar:'ط¶ط¨ط§ط¨',en:'Fog'}, 48:{ar:'ط¶ط¨ط§ط¨ ظ…طھط¬ظ…ط¯',en:'Depositing rime fog'},
      51:{ar:'ط±ط°ط§ط° ط®ظپظٹظپ',en:'Light drizzle'}, 53:{ar:'ط±ط°ط§ط° ظ…طھظˆط³ط·',en:'Moderate drizzle'}, 55:{ar:'ط±ط°ط§ط° ظƒط«ظٹظپ',en:'Dense drizzle'},
      61:{ar:'ظ…ط·ط± ط®ظپظٹظپ',en:'Slight rain'}, 63:{ar:'ظ…ط·ط± ظ…طھظˆط³ط·',en:'Moderate rain'}, 65:{ar:'ظ…ط·ط± ط؛ط²ظٹط±',en:'Heavy rain'},
      71:{ar:'ط«ظ„ط¬ ط®ظپظٹظپ',en:'Slight snow'}, 73:{ar:'ط«ظ„ط¬ ظ…طھظˆط³ط·',en:'Moderate snow'}, 75:{ar:'ط«ظ„ط¬ ظƒط«ظٹظپ',en:'Heavy snow'},
      80:{ar:'ط²ط®ط§طھ ظ…ط·ط± ط®ظپظٹظپط©',en:'Slight rain showers'}, 81:{ar:'ط²ط®ط§طھ ظ…ط·ط± ظ…طھظˆط³ط·ط©',en:'Moderate rain showers'}, 82:{ar:'ط²ط®ط§طھ ظ…ط·ط± ظ‚ظˆظٹط©',en:'Violent rain showers'},
      95:{ar:'ط¹ط§طµظپط© ط±ط¹ط¯ظٹط©',en:'Thunderstorm'}, 96:{ar:'ط¹ط§طµظپط© ط±ط¹ط¯ظٹط© ظ…ط¹ ط¨ط±ط¯ ط®ظپظٹظپ',en:'Thunderstorm with slight hail'}, 99:{ar:'ط¹ط§طµظپط© ط±ط¹ط¯ظٹط© ظ…ط¹ ط¨ط±ط¯ ظ‚ظˆظٹ',en:'Thunderstorm with heavy hail'}
    };
    const item = map[Number(code)];
    if (!item) return currentLang === 'en' ? ('Weather code: ' + code) : ('ط±ظ…ط² ط§ظ„ط·ظ‚ط³: ' + code);
    return currentLang === 'en' ? item.en : item.ar;
  }
  function setWeatherStatus(msg) { const el = $('weather-status-text'); if (el) el.textContent = msg; }
  function renderWeather(payload) {
    lastWeatherPayload = payload || lastWeatherPayload;
    const p = lastWeatherPayload; if (!p) return;
    const tEl = $('weather-temp'); const dEl = $('weather-desc'); const locEl = $('weather-location'); const upEl = $('weather-updated');
    if (tEl) tEl.textContent = (p.temp != null) ? (Math.round(p.temp) + 'آ°C') : 'â€”';
    if (dEl) dEl.textContent = p.desc || 'â€”';
    if (locEl) locEl.textContent = p.locationName || 'â€”';
    if (upEl) upEl.textContent = p.updatedAt ? formatTime(new Date(p.updatedAt), currentLang) : 'â€”';
  }
  function getSavedLocation() { return getStorage(LOCATION_KEY, null); }
  function saveLocation(loc) { setStorage(LOCATION_KEY, loc); }
  function getBrowserLocation() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) { reject(new Error('unsupported')); return; }
      navigator.geolocation.getCurrentPosition(
        pos => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, ts: Date.now() }),
        err => reject(err),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
      );
    });
  }
  async function reverseGeocode(lat, lon) {
    try {
      const url = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&localityLanguage=' + (currentLang === 'en' ? 'en' : 'ar');
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) throw new Error('geo');
      const data = await res.json();
      const parts = [data.city || data.locality || data.principalSubdivision, data.countryName].filter(Boolean);
      return parts.join('طŒ ');
    } catch (e) { return ''; }
  }
  async function fetchWeather(lat, lon, locationName) {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&current=temperature_2m,weather_code&timezone=auto';
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) throw new Error('weather');
    const data = await res.json();
    const current = data.current || {};
    return { temp: current.temperature_2m, desc: weatherCodeToText(current.weather_code), locationName: locationName || (currentLang === 'en' ? 'Your location' : 'ظ…ظˆظ‚ط¹ظƒ'), updatedAt: new Date().toISOString() };
  }
  async function loadWeather(forceRefresh) {
    const btn = $('refresh-weather');
    if (btn) btn.disabled = true;
    setWeatherStatus(t('loading'));
    try {
      let loc = getSavedLocation();
      if (forceRefresh || !loc || !loc.lat || !loc.lon) {
        try {
          const pos = await getBrowserLocation();
          loc = Object.assign({}, loc || {}, pos);
        } catch (geoErr) {
          if (!loc || !loc.lat) {
            const code = geoErr && geoErr.code;
            if (code === 1) setWeatherStatus(t('geoDenied'));
            else if (code === 2) setWeatherStatus(t('geoUnavailable'));
            else if (code === 3) setWeatherStatus(t('geoTimeout'));
            else setWeatherStatus(t('geoUnsupported'));
            renderWeather({ temp:null, desc:'â€”', locationName:'â€”', updatedAt:null });
            return;
          }
        }
      }
      let locationName = loc.name || '';
      if (!locationName && loc.lat && loc.lon) {
        locationName = await reverseGeocode(loc.lat, loc.lon);
        loc.name = locationName;
        saveLocation(loc);
      } else if (loc.lat && loc.lon) { saveLocation(loc); }
      const payload = await fetchWeather(loc.lat, loc.lon, locationName || (currentLang === 'en' ? 'Your location' : 'ظ…ظˆظ‚ط¹ظƒ'));
      renderWeather(payload);
      setWeatherStatus('');
    } catch (e) {
      setWeatherStatus(t('weatherError'));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------------------------
  // Prayer Times (AlAdhan)
  // ---------------------------
  const PRAYER_CACHE_KEY = 'blog_prayer_cache';
  let lastPrayerPayload = null;
  const PRAYER_NAMES = ['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
  function setPrayerStatus(msg) { const el = $('prayer-status-text'); if (el) el.textContent = msg; }
  function formatPrayerClock(timeStr) {
    const m = String(timeStr || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) return 'â€”';
    const d = new Date(); d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return formatTime(d, currentLang).replace(/:\d{2}\s/, ' '); // drop seconds for compactness
  }
  function renderPrayerTimes(payload) {
    lastPrayerPayload = payload || lastPrayerPayload;
    const p = lastPrayerPayload;
    if (!p || !p.timings) return;
    const tmap = p.timings;
    const set = (id, key) => { const el = $(id); if (el) el.textContent = tmap[key] ? formatPrayerClock(tmap[key]) : 'â€”'; };
    set('prayer-fajr','Fajr'); set('prayer-sunrise','Sunrise'); set('prayer-dhuhr','Dhuhr'); set('prayer-asr','Asr'); set('prayer-maghrib','Maghrib'); set('prayer-isha','Isha');
    const loc = $('prayer-location'); if (loc) loc.textContent = p.locationName || 'â€”';
    // next prayer
    const nextEl = $('next-prayer');
    if (nextEl) {
      const now = new Date();
      let nextName = null; let nextTime = null;
      for (const name of PRAYER_NAMES) {
        const m = String(tmap[name] || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) continue;
        const dt = new Date(); dt.setHours(Number(m[1]), Number(m[2]), 0, 0);
        if (dt > now) { nextName = name; nextTime = dt; break; }
      }
      if (!nextName) {
        // tomorrow fajr
        const m = String(tmap['Fajr'] || '').match(/(\d{1,2}):(\d{2})/);
        if (m) { nextName='Fajr'; nextTime = new Date(); nextTime.setDate(nextTime.getDate()+1); nextTime.setHours(Number(m[1]), Number(m[2]), 0, 0); }
      }
      if (nextName && nextTime) {
        const labels = {Fajr:t('fajr'),Sunrise:t('sunrise'),Dhuhr:t('dhuhr'),Asr:t('asr'),Maghrib:t('maghrib'),Isha:t('isha')};
        const diffMs = nextTime - now;
        const mins = Math.max(0, Math.round(diffMs/60000));
        const h = Math.floor(mins/60); const mm = mins%60;
        const rel = currentLang === 'en' ? (h+':'+String(mm).padStart(2,'0')) : (h+':'+String(mm).padStart(2,'0'));
        nextEl.textContent = t('nextPrayer') + (labels[nextName] || nextName) + ' (' + formatPrayerClock(String(nextTime.getHours()).padStart(2,'0')+':'+String(nextTime.getMinutes()).padStart(2,'0')) + ') â€” ' + rel;
      } else {
        nextEl.textContent = '';
      }
    }
  }
  async function fetchPrayerTimes(lat, lon, locationName) {
    const url = 'https://api.aladhan.com/v1/timings?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&method=4';
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    if (!res.ok) throw new Error('prayer');
    const data = await res.json();
    const timings = (data.data && data.data.timings) || {};
    return { timings, locationName: locationName || '', fetchedAt: new Date().toISOString() };
  }
  function savePrayerCache(payload) { setStorage(PRAYER_CACHE_KEY, payload); }
  function loadPrayerCache() { return getStorage(PRAYER_CACHE_KEY, null); }
  async function loadPrayerTimes(forceRefresh) {
    const btn = $('refresh-prayer');
    if (btn) btn.disabled = true;
    setPrayerStatus(t('loading'));
    try {
      let loc = getSavedLocation();
      if (forceRefresh || !loc || !loc.lat || !loc.lon) {
        try {
          const pos = await getBrowserLocation();
          loc = Object.assign({}, loc || {}, pos);
          if (!loc.name) loc.name = await reverseGeocode(loc.lat, loc.lon);
          saveLocation(loc);
        } catch (geoErr) {
          if (!loc || !loc.lat) {
            const code = geoErr && geoErr.code;
            if (code === 1) setPrayerStatus(t('geoDenied'));
            else if (code === 2) setPrayerStatus(t('geoUnavailable'));
            else if (code === 3) setPrayerStatus(t('geoTimeout'));
            else setPrayerStatus(t('geoUnsupported'));
            return;
          }
        }
      }
      let locationName = loc.name || '';
      if (!locationName && loc.lat && loc.lon) { locationName = await reverseGeocode(loc.lat, loc.lon); loc.name = locationName; saveLocation(loc); }
      const payload = await fetchPrayerTimes(loc.lat, loc.lon, locationName);
      savePrayerCache(payload);
      renderPrayerTimes(payload);
      setPrayerStatus('');
    } catch (e) {
      const cached = loadPrayerCache();
      if (cached) { renderPrayerTimes(cached); setPrayerStatus(t('cachedTimes')); }
      else setPrayerStatus(t('prayerError'));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---------------------------
  // Auth (server-backed)
  // ---------------------------
  let currentUser = null; // {id, name, email}
  function isLoggedIn() { return !!(currentUser && currentUser.id); }
  function updateAuthUI() {
    const status = $('auth-status-text') || $('account-status-text');
    const loginBtn = $('btn-open-auth');
    const logoutBtn = $('btn-logout');
    if (status) status.textContent = isLoggedIn() ? (t('loggedInAs') + (currentUser.name || currentUser.email)) : t('guestStatus');
    if (loginBtn) loginBtn.hidden = isLoggedIn();
    if (logoutBtn) logoutBtn.hidden = !isLoggedIn();
  }
  function showAuthNotice(msg, type) {
    const el = document.getElementById('auth-status') || document.getElementById('auth-feedback'); if (!el) return;
    el.textContent = msg || '';
    el.className = 'form-status' + (type === 'error' ? ' is-error' : type === 'success' ? ' is-success' : '');
  }
  function setFormStatus(msg, type) {
    const el = document.getElementById('form-status') || document.getElementById('form-feedback'); if (!el) return;
    el.textContent = msg || '';
    el.className = 'form-status' + (type === 'error' ? ' is-error' : type === 'success' ? ' is-success' : '');
  }

  async function refreshSession() {
    try {
      const data = await api('/api/auth/me', { method: 'GET' });
      currentUser = data && data.user ? data.user : null;
    } catch (e) { currentUser = null; }
    updateAuthUI();
  }

  let pendingLoginChallenge = null;

  function showVerifyStep(challenge) {
    pendingLoginChallenge = challenge;
    const loginForm = $('login-form');
    const verifyForm = $('verify-code-form');
    const hint = $('verify-code-hint');
    if (loginForm) loginForm.hidden = true;
    if (verifyForm) verifyForm.hidden = false;
    if (hint) {
      const base = t('codeSentHint', { email: (challenge && challenge.maskedEmail) || '' });
      hint.textContent = (challenge && challenge.devCode)
        ? (base + ' ' + t('devCodeHint') + ' ' + challenge.devCode)
        : base;
    }
    const codeInput = $('login-code');
    if (codeInput) { codeInput.value = ''; codeInput.focus(); }
  }

  function showLoginStep() {
    pendingLoginChallenge = null;
    const loginForm = $('login-form');
    const verifyForm = $('verify-code-form');
    if (loginForm) loginForm.hidden = false;
    if (verifyForm) verifyForm.hidden = true;
    const codeInput = $('login-code'); if (codeInput) codeInput.value = '';
    const pw = $('login-password'); if (pw) pw.value = '';
  }

  async function handleLogin(e) {
    e.preventDefault();
    showAuthNotice('', '');
    const email = normalizeEmail($('login-email') ? $('login-email').value : '');
    const password = $('login-password') ? $('login-password').value : '';
    if (!email || !password) { showAuthNotice(t('fillRequired'), 'error'); return; }
    const btn = $('login-submit-btn');
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: { email, password } });
      if (data && data.status === 'code_required') {
        showVerifyStep(data);
        showAuthNotice(t('codeSentNotice', { email: data.maskedEmail || '' }), 'success');
        announce(t('codeSentNotice', { email: data.maskedEmail || '' }));
        return;
      }
      if (data && data.user) {
        currentUser = data.user; updateAuthUI(); closeAuthModal(); announce(t('loginSuccess'));
      }
    } catch (err) {
      showAuthNotice(err.message || t('invalidLogin'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleVerifyCode(e) {
    e.preventDefault();
    showAuthNotice('', '');
    const code = ($('login-code') ? $('login-code').value : '').trim();
    if (!pendingLoginChallenge || !pendingLoginChallenge.challengeId) {
      showAuthNotice(t('codeExpired'), 'error');
      showLoginStep();
      return;
    }
    if (!code) { showAuthNotice(t('codeRequired'), 'error'); return; }
    const btn = $('verify-code-btn');
    if (btn) btn.disabled = true;
    try {
      const data = await api('/api/auth/verify-code', { method: 'POST', body: { challengeId: pendingLoginChallenge.challengeId, code } });
      if (data && data.user) {
        currentUser = data.user;
        updateAuthUI();
        closeAuthModal();
        showLoginStep();
        announce(t('loginSuccess'));
      }
    } catch (err) {
      showAuthNotice(err.message || t('codeInvalid'), 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    showAuthNotice('', '');
    const name = ($('register-name') ? $('register-name').value : '').trim();
    const email = normalizeEmail($('register-email') ? $('register-email').value : '');
    const password = $('register-password') ? $('register-password').value : '';
    if (!name || !email || !password) { showAuthNotice(t('fillRequired'), 'error'); return; }
    if (password.length < 6) { showAuthNotice(t('passwordShort'), 'error'); return; }
    try {
      const data = await api('/api/auth/register', { method: 'POST', body: { name, email, password } });
      currentUser = data.user;
      updateAuthUI();
      closeAuthModal();
      announce(t('registerSuccess'));
    } catch (err) {
      showAuthNotice(err.message || t('serverError'), 'error');
    }
  }

  async function handleLogout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    currentUser = null;
    updateAuthUI();
    announce(t('logoutSuccess'));
  }

  const PROVIDER_LABELS = { google: 'Google' };
  function providerLabel(p) { return PROVIDER_LABELS[String(p || '').toLowerCase()] || 'Google'; }

  async function handleProviderLogin(provider) {
    const p = String(provider || '').toLowerCase();
    if (p !== 'google') { showAuthNotice(t('oauthNotConfigured'), 'error'); return; }
    try {
      const data = await api('/api/auth/providers', { method: 'GET' });
      if (data && data.providers && data.providers.google) {
        window.location.assign('/api/auth/oauth/google/start');
        return;
      }
    } catch (e) {}
    showAuthNotice(t('oauthNotConfigured') + ' (Google)', 'error');
  }

  function handleOAuthReturn() {
    const params = new URLSearchParams(window.location.search);
    const success = params.get('oauth');
    const error = params.get('oauth_error');
    const provider = params.get('provider') || 'google';
    if (!success && !error) return;
    try { window.history.replaceState({}, document.title, window.location.pathname + window.location.hash); } catch (e) {}
    if (success === 'success') {
      refreshSession().then(() => { announce(t('providerLoginSuccess', { provider: providerLabel(provider) })); });
      return;
    }
    if (error) {
      const msg = error === 'not_configured'
        ? (t('oauthNotConfigured') + ' (' + providerLabel(provider) + ')')
        : t('oauthFailed');
      openAuthModal();
      showAuthNotice(msg, 'error');
      announce(msg);
    }
  }

  // ---------------------------
  // Auth Modal
  // ---------------------------
  let lastFocusBeforeModal = null;
  function openAuthModal() {
    const modal = $('auth-modal');
    if (!modal) return;
    lastFocusBeforeModal = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('modal-open');
    showAuthNotice('', '');
    showLoginStep();
    const email = $('login-email');
    if (email) email.focus();
  }
  function closeAuthModal() {
    const modal = $('auth-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    showAuthNotice('', '');
    showLoginStep();
    if (lastFocusBeforeModal && typeof lastFocusBeforeModal.focus === 'function') {
      lastFocusBeforeModal.focus();
    }
  }
  function setupAuthModal() {
    const openBtn = $('btn-open-auth');
    const closeBtn = $('auth-modal-close') || $('auth-close');
    const backdrop = q('[data-close-modal]', $('auth-modal')) || $('auth-modal-backdrop');
    if (openBtn) openBtn.addEventListener('click', openAuthModal);
    if (closeBtn) closeBtn.addEventListener('click', closeAuthModal);
    if (backdrop) backdrop.addEventListener('click', closeAuthModal);
    document.addEventListener('keydown', (e) => {
      const modal = $('auth-modal');
      if (e.key === 'Escape' && modal && !modal.hidden) { e.preventDefault(); closeAuthModal(); }
    });
    qa('.auth-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-auth-tab');
        qa('.auth-tab').forEach(t2 => { t2.classList.toggle('is-active', t2 === tab); t2.setAttribute('aria-selected', t2 === tab ? 'true' : 'false'); t2.tabIndex = t2===tab ? 0 : -1; });
        const loginPanel = $('auth-login-panel') || $('auth-panel-login');
        const regPanel = $('auth-register-panel') || $('auth-panel-register');
        if (loginPanel) loginPanel.hidden = target !== 'login';
        if (regPanel) regPanel.hidden = target !== 'register';
        showAuthNotice('', '');
        if (target === 'login') showLoginStep();
      });
    });
    qa('.provider-btn').forEach(btn => {
      btn.addEventListener('click', () => handleProviderLogin(btn.getAttribute('data-provider') || 'google'));
    });
    const loginForm = $('login-form');
    const regForm = $('register-form');
    const verifyForm = $('verify-code-form');
    if (loginForm) loginForm.addEventListener('submit', handleLogin);
    if (regForm) regForm.addEventListener('submit', handleRegister);
    if (verifyForm) verifyForm.addEventListener('submit', handleVerifyCode);
    const backBtn = $('back-to-login-btn');
    if (backBtn) backBtn.addEventListener('click', () => { showLoginStep(); showAuthNotice('', ''); $('login-email') && $('login-email').focus(); });
    const logoutBtn = $('btn-logout');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
  }

  // ---------------------------
  // Content (server-backed)
  // ---------------------------
  let posts = [];
  let isLoadingPosts = false;

  function normalizePost(item) {
    return {
      id: String(item.id || ''),
      type: item.type || 'article',
      title: item.title || '',
      description: item.description || '',
      url: item.url || '',
      alt: item.alt || '',
      author: item.author || item.ownerName || '',
      ownerId: item.ownerId || null,
      createdAt: item.createdAt || new Date().toISOString()
    };
  }

  async function loadPosts() {
    isLoadingPosts = true;
    renderList(false);
    try {
      const data = await api('/api/posts', { method: 'GET' });
      posts = Array.isArray(data.items) ? data.items.map(normalizePost) : [];
    } catch (e) {
      posts = [];
      setContentStatus(t('loadFailed'), true);
    } finally {
      isLoadingPosts = false;
      renderList(false);
    }
  }

  function setContentStatus(msg, isError) {
    const el = $('content-status'); if (!el) return;
    el.textContent = msg || '';
    el.className = 'sr-only' + (isError ? '' : '');
    // also show visually in empty state area when error
    if (isError && msg) {
      const empty = $('empty-state');
      if (empty) { empty.hidden = false; const p = empty.querySelector('p'); if (p) p.textContent = msg; }
    }
  }

  function getFilteredPosts() {
    const filter = $('filter-type') ? $('filter-type').value : 'all';
    const qv = ($('search-input') ? $('search-input').value : '').trim().toLowerCase();
    return posts.filter(p => {
      if (filter !== 'all' && p.type !== filter) return false;
      if (qv) {
        const hay = (p.title + ' ' + p.description + ' ' + p.author).toLowerCase();
        if (!hay.includes(qv)) return false;
      }
      return true;
    });
  }

  function formatDateShort(iso) {
    try {
      const d = new Date(iso);
      return new Intl.DateTimeFormat(currentLang === 'en' ? 'en-US' : 'ar-EG', { year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }).format(d);
    } catch (e) { return ''; }
  }

  function typeLabel(type) {
    const map = { article: t('typeArticle'), image: t('typeImage'), video: t('typeVideo'), link: t('typeLink'), guide: t('typeGuide') };
    return map[type] || type;
  }

  function typeIcon(type) {
    const icons = { article:'ًں“‌', image:'ًں–¼ï¸ڈ', video:'ًںژ¬', link:'ًں”—', guide:'ًں“ک' };
    return icons[type] || 'ًں“„';
  }

  function renderList(announceCount) {
    const list = $('content-list');
    const empty = $('empty-state');
    const count = $('content-count');
    if (!list) return;

    if (isLoadingPosts) {
      list.innerHTML = '<p class="muted" style="padding:12px;">' + escapeHtml(t('loading')) + '</p>';
      if (empty) empty.hidden = true;
      if (count) count.textContent = '';
      return;
    }

    const items = getFilteredPosts();
    list.innerHTML = '';

    if (count) {
      const total = posts.length;
      const shown = items.length;
      count.textContent = (shown === 1 && total === 1) ? t('oneItem') : t('itemsCount', { shown, total });
    }

    if (items.length === 0) {
      if (empty) {
        empty.hidden = false;
        const p = empty.querySelector('p');
        if (p) p.textContent = posts.length === 0 ? t('noContent') : (currentLang === 'en' ? 'No matching items.' : 'ظ„ط§ طھظˆط¬ط¯ ط¹ظ†ط§طµط± ظ…ط·ط§ط¨ظ‚ط©.');
      }
      if (announceCount) announce(t('shownItems', { n: 0 }));
      return;
    }

    if (empty) empty.hidden = true;

    items.forEach(item => {
      const card = document.createElement('article');
      card.className = 'content-card card';
      card.setAttribute('data-id', item.id);
      card.setAttribute('data-type', item.type);
      card.classList.toggle('is-pending', item.status === 'pending');

      const safeTitle = escapeHtml(item.title || t('untitled'));
      const safeDesc = escapeHtml(item.description || '').replace(/\n/g, '<br>');
      const safeAuthor = escapeHtml(item.author || '');
      const url = safeUrl(item.url);
      const when = formatDateShort(item.createdAt);

      let mediaHtml = '';
      if (item.type === 'image' && url) {
        const alt = escapeHtml(item.alt || item.title || t('openImage'));
        mediaHtml = '<div class="card-media"><img src="' + escapeHtml(url) + '" alt="' + alt + '" loading="lazy" class="card-image" onerror="this.style.display=\'none\';this.nextElementSibling&&(this.nextElementSibling.hidden=false)"><p class="muted img-error" hidden>' + escapeHtml(t('imgLoadError')) + '</p></div>';
      } else if (item.type === 'video' && url) {
        const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
        if (yt) {
          const embed = 'https://www.youtube-nocookie.com/embed/' + yt[1];
          mediaHtml = '<div class="card-media video-embed-wrap"><iframe class="video-embed" src="' + escapeHtml(embed) + '" title="' + safeTitle + '" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>';
        } else {
          mediaHtml = '<div class="card-media"><video class="card-video" controls preload="metadata"><source src="' + escapeHtml(url) + '"></video></div>';
        }
      }

      const linkLabel = item.type === 'video' ? t('openVideo') : item.type === 'image' ? t('openImage') : item.type === 'link' ? t('openFile') : item.type === 'guide' ? t('openRef') : t('openRelated');
      const linkHtml = url ? '<p class="card-link-wrap"><a class="card-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(linkLabel) + '<span class="sr-only">' + escapeHtml(t('opensNewTab')) + '</span></a></p>' : (item.type === 'image' ? '<p class="muted small">' + escapeHtml(t('noImageUrl')) + '</p>' : '');

      const canDelete = isLoggedIn() && currentUser && item.ownerId && item.ownerId === currentUser.id;
      const deleteHtml = canDelete ? '<button type="button" class="btn btn-danger btn-small btn-delete" data-action="delete" data-id="' + escapeHtml(item.id) + '" aria-label="' + escapeHtml(t('deleteAria', { title: item.title || t('untitled') })) + '">' + escapeHtml(t('deleteBtn')) + '</button>' : '';

      card.innerHTML =
        '<div class="card-top">' +
          '<span class="type-badge type-' + escapeHtml(item.type) + '"><span aria-hidden="true">' + typeIcon(item.type) + '</span> ' + escapeHtml(typeLabel(item.type)) + '</span>' +
          deleteHtml +
        '</div>' +
        '<h3 class="card-title">' + safeTitle + '</h3>' +
        mediaHtml +
        '<div class="card-desc">' + safeDesc + '</div>' +
        linkHtml +
        '<footer class="card-meta">' +
          (safeAuthor ? '<span class="meta-item">' + escapeHtml(t('byAuthor')) + safeAuthor + '</span>' : '') +
          (when ? '<span class="meta-item"><time datetime="' + escapeHtml(item.createdAt) + '">' + escapeHtml(t('publishedAt')) + when + '</time></span>' : '') +
        '</footer>';

      list.appendChild(card);
    });

    if (announceCount) announce(t('shownItems', { n: items.length }));
  }

  function announce(msg) {
    const el = $('form-status'); // reuse politely where appropriate
    const live = $('content-status');
    if (live) { live.textContent = msg; }
  }

  // ---------------------------
  // Form handling
  // ---------------------------
  function updateFormForType() {
    const typeEl = $('post-type') || $('item-type'); const type = typeEl ? typeEl.value : 'article';
    const urlLabel = $('url-label');
    const urlHelp = $('url-help');
    const altWrap = $('image-alt-wrap') || $('row-image-alt');
    const altInput = $('post-image-alt') || $('item-alt');
    const urlInput = $('post-url') || $('item-url');
    const labelMap = { image: t('urlLabelImage'), video: t('urlLabelVideo'), link: t('urlLabelLink'), guide: t('urlLabelGuide'), article: t('urlLabelArticle') };
    const helpMap = { image: t('urlHelpImage'), video: t('urlHelpVideo'), link: t('urlHelpLink'), guide: t('urlHelpGuide'), article: t('urlHelpArticle') };
    if (urlLabel) urlLabel.textContent = labelMap[type] || t('formUrl');
    if (urlHelp) urlHelp.textContent = helpMap[type] || t('urlHelp');
    const showAlt = type === 'image';
    if (altWrap) altWrap.hidden = !showAlt;
    if (altInput) { altInput.required = showAlt; if (!showAlt) altInput.value = ''; }
    if (urlInput) { urlInput.required = (type === 'image' || type === 'video' || type === 'link'); }
  }

  function clearForm() {
    const form = $('content-form');
    if (form) form.reset();
    updateFormForType();
    setFormStatus('', '');
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setFormStatus('', '');
    if (!isLoggedIn()) {
      setFormStatus(t('mustLogin'), 'error');
      openAuthModal();
      return;
    }
    const type = $('post-type') ? $('post-type').value : 'article';
    const titleEl2 = $('post-title') || $('item-title'); const title = (titleEl2 ? titleEl2.value : '').trim();
    const descEl2 = $('post-description') || $('item-description'); const description = (descEl2 ? descEl2.value : '').trim();
    const urlEl2 = $('post-url') || $('item-url'); const urlRaw = (urlEl2 ? urlEl2.value : '').trim();
    const url = safeUrl(urlRaw);
    const altEl2 = $('post-image-alt') || $('item-alt'); const alt = (altEl2 ? altEl2.value : '').trim();
    const authorEl2 = $('post-author') || $('item-author'); const author = (authorEl2 ? authorEl2.value : '').trim() || (currentUser ? currentUser.name : '');

    if (!title) { setFormStatus(t('titleRequired'), 'error'); (titleEl2) && titleEl2.focus(); return; }
    if (!description) { setFormStatus(t('descRequired'), 'error'); (descEl2) && descEl2.focus(); return; }
    if ((type === 'image' || type === 'video' || type === 'link') && !url) {
      setFormStatus(urlRaw ? t('urlInvalid') : t('urlRequired'), 'error'); (urlEl2) && urlEl2.focus(); return;
    }
    if (urlRaw && !url) { setFormStatus(t('urlInvalid'), 'error'); (urlEl2) && urlEl2.focus(); return; }
    if (type === 'image' && !alt) { setFormStatus(t('altRequired'), 'error'); (altEl2) && altEl2.focus(); return; }

    const submitBtn = q('button[type="submit"]', $('content-form'));
    if (submitBtn) submitBtn.disabled = true;
    try {
      const data = await api('/api/posts', { method: 'POST', body: { type, title, description, url, alt, author } });
      const item = normalizePost(data.item);
      posts.unshift(item);
      renderList(false);
      clearForm();
      setFormStatus(t('publishSuccess'), 'success');
      announce(t('postAdded') + (item.title || t('untitled')));
      // move focus to new item heading for screen reader/users
      const firstCard = q('.content-card');
      if (firstCard) { const h = firstCard.querySelector('h3'); if (h) { h.setAttribute('tabindex','-1'); h.focus({ preventScroll:false }); } }
    } catch (err) {
      if (err.status === 401) { setFormStatus(t('sessionExpired'), 'error'); currentUser = null; updateAuthUI(); openAuthModal(); }
      else setFormStatus(err.message || t('saveFailed'), 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function handleListClick(e) {
    const btn = e.target.closest('[data-action="delete"]');
    if (!btn) return;
    const id = btn.getAttribute('data-id');
    const item = posts.find(p => p.id === id);
    if (!item) return;
    const ok = window.confirm(t('deleteConfirm', { name: item.title || t('untitled') }));
    if (!ok) return;
    btn.disabled = true;
    try {
      await api('/api/posts/' + encodeURIComponent(id), { method: 'DELETE' });
      posts = posts.filter(p => p.id !== id);
      renderList(false);
      announce(t('postDeleted') + (item.title || t('untitled')));
    } catch (err) {
      if (err.status === 401) { currentUser = null; updateAuthUI(); openAuthModal(); announce(t('sessionExpired')); }
      else announce(err.message || t('deleteFailed'));
      btn.disabled = false;
    }
  }

  // ---------------------------
  // Init
  // ---------------------------
  function init() {
    const s = loadSettings();
    applyAppearance(s);
    syncSettingsUI(s);
    applyLanguage(s.lang || 'ar');

    startClock();
    setupAuthModal();

    // settings handlers
    const onChangeSave = () => {
      const patch = {
        fontSize: $('font-size-select') ? $('font-size-select').value : 'medium',
        layoutWidth: $('layout-width-select') ? $('layout-width-select').value : 'normal',
        cardStyle: $('card-style-select') ? $('card-style-select').value : 'comfortable',
        bgStyle: $('bg-style-select') ? $('bg-style-select').value : 'dark',
        showHero: $('toggle-hero') ? $('toggle-hero').checked : true,
        showInfo: $('toggle-info') ? $('toggle-info').checked : true,
        showAbout: $('toggle-about') ? $('toggle-about').checked : true
      };
      const next = saveSettings(patch);
      applyAppearance(next);
      announceSettings(t('settingsSaved'));
    };
    ['font-size-select','layout-width-select','card-style-select','bg-style-select','toggle-hero','toggle-info','toggle-about'].forEach(id => { const el=$(id); if(el) el.addEventListener('change', onChangeSave); });
    qa('input[name="theme-color"]').forEach(r => {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        const next = saveSettings({ theme: r.value, customColor: ($('custom-color')?$('custom-color').value:'#2fb89a') });
        applyAppearance(next);
        announceSettings(t('settingsSaved'));
      });
    });
    const applyCustom = $('apply-custom-color');
    if (applyCustom) applyCustom.addEventListener('click', () => {
      const color = $('custom-color') ? $('custom-color').value : '#2fb89a';
      const next = saveSettings({ theme: 'custom', customColor: color });
      syncSettingsUI(next); applyAppearance(next); announceSettings(t('settingsSaved'));
    });
    function handleLangChange(val) { const lang = val === 'en' ? 'en' : 'ar'; const next = saveSettings({ lang }); applyLanguage(next.lang); announceSettings(t('settingsSaved')); }
    const langSel = $('language-select'); const langSel2 = $('language-select-footer');
    if (langSel) langSel.addEventListener('change', e => handleLangChange(e.target.value));
    if (langSel2) langSel2.addEventListener('change', e => handleLangChange(e.target.value));
    const resetBtn = $('reset-settings');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      setStorage(SETTINGS_KEY, Object.assign({}, defaultSettings));
      const ns = loadSettings(); syncSettingsUI(ns); applyAppearance(ns); applyLanguage(ns.lang); announceSettings(t('settingsReset'));
    });

    // content form + list
    const form = $('content-form');
    if (form) form.addEventListener('submit', handleFormSubmit);
    const clearBtn = $('clear-form') || $('reset-form');
    if (clearBtn) clearBtn.addEventListener('click', clearForm);
    const typeSel = $('post-type') || $('item-type');
    if (typeSel) typeSel.addEventListener('change', updateFormForType);
    const filter = $('filter-type');
    if (filter) filter.addEventListener('change', () => renderList(true));
    const search = $('search-input');
    if (search) search.addEventListener('input', () => renderList(false));
    const list = $('content-list');
    if (list) list.addEventListener('click', handleListClick);

    // weather/prayer
    const rw = $('refresh-weather'); if (rw) rw.addEventListener('click', () => loadWeather(true));
    const rp = $('refresh-prayer'); if (rp) rp.addEventListener('click', () => loadPrayerTimes(true));

    // initial loads
    updateFormForType();
    refreshSession().finally(() => { /* auth UI already updated */ });
    handleOAuthReturn();
    const modList = $('moderation-list'); if (modList) modList.addEventListener('click', handleModerationClick);
    const modRefresh = $('moderation-refresh'); if (modRefresh) modRefresh.addEventListener('click', () => loadModeration());
    loadPosts();
    // Load cached prayer first for quick paint
    const cachedPrayer = loadPrayerCache();
    if (cachedPrayer) { renderPrayerTimes(cachedPrayer); }
    // weather/prayer network (non-blocking)
    loadWeather(false);
    loadPrayerTimes(false);

    // Refresh "next prayer" label periodically
    setInterval(() => { if (lastPrayerPayload) renderPrayerTimes(lastPrayerPayload); }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

})();
