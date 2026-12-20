# راهنمای سیستم Startup Bootstrapper و آپدیت تفاضلی (Differential Update) — KOMA Launcher

این راهنما توضیح می‌دهد چطور ساختار **KOMA-UPDATE**، امضای دیجیتال **Ed25519** و انتشار نسخه‌های جدید را بدون نیاز به سرور پولی (با GitHub Pages) یا با بک‌اند `server.ts` مدیریت کنید.

## ۱. ساختار پوشه‌های سرور آپدیت

```text
KOMA-UPDATE/
├── stable/
│   ├── manifest.json          # مانیفست امضاشده نسخه پایدار فعلی
│   └── files/                 # فایل‌های نسخه فعلی لانچر (برای دانلود تک‌به‌تک فایل‌های تغییریافته)
├── versions/
│   └── 1.0.1/
│       └── manifest.json      # آرشیو مانیفست هر نسخه
└── patches/
    └── 1.0.0-to-1.0.1/
        └── files/             # فقط فایل‌های تغییریافته نسبت به نسخه قبلی
```

در حالت **GitHub Pages**، آدرس‌های پیش‌فرض لانچر:
- `https://mahdyuugglandy.github.io/komalauncher/data/status.json` (وضعیت سرور و Maintenance Mode)
- `https://mahdyuugglandy.github.io/komalauncher/data/manifest.json` (مانیفست آپدیت تفاضلی)
- `https://mahdyuugglandy.github.io/komalauncher/data/releases.json` (فول‌بک سازگار با نسخه‌های قبلی)

در حالت **سرور Express (`server.ts`)**:
- `GET /api/launcher/status`
- `GET /api/launcher/manifest`
- `GET /api/launcher/maintenance`
- `PUT /api/admin/maintenance` (فقط مدیر احرازهویت‌شده)

## ۲. تولید کلید امضای دیجیتال Ed25519 (یک بار روی سیستم خودتان)

```bash
node scripts/generate-update-keys.mjs
```

- فایل خصوصی `.koma-signing-keys/koma-update-private.pem` **هرگز نباید در مخزن گیتهاب یا داخل لانچر قرار بگیرد**.
- مقدار Base64 کلید عمومی چاپ‌شده را در `DEFAULT_PUBLIC_KEY_B64` داخل فایل `ManifestVerifier.java` قرار دهید.

## ۳. ساخت مانیفست تفاضلی برای نسخه جدید (مثلاً `1.0.1`)

پس از بیلد گرفتن app-image روی ویندوز (`.\koma-launcher\gradlew.bat packageWindowsAppImage`):

```bash
node scripts/build-update-manifest.mjs \
  --input "./koma-launcher/build/jpackage/app-image/KOMA Launcher" \
  --version 1.0.1 \
  --prev-manifest "./public/data/manifest.json" \
  --base-url "https://mahdyuugglandy.github.io/komalauncher/KOMA-UPDATE/stable/files" \
  --out "./public/KOMA-UPDATE" \
  --installer "./koma-launcher/installer/Output/KOMA-Launcher-Setup.exe" \
  --installer-url "https://github.com/mahdyuugglandy/komalauncher/releases/download/v1.0.1/KOMA-Launcher-Setup.exe" \
  --notes "بهبود سرعت|رفع باگ آپدیت" \
  --private-key "./.koma-signing-keys/koma-update-private.pem"
```

سپس فایل `public/KOMA-UPDATE/stable/manifest.json` را در `public/data/manifest.json` کپی و روی گیتهاب Push کنید.

## ۴. فعال‌سازی حالت تعمیرات (Maintenance Mode)

در فایل `public/data/status.json` (روی GitHub Pages) مقدار زیر را تغییر دهید و Push کنید:

```json
{
  "online": true,
  "maintenance": true,
  "maintenanceMessage": "سرورها در حال بروزرسانی هستند.",
  "estimatedReturn": "ساعت ۲۲:۰۰ به وقت تهران"
}
```

یا اگر سرور `server.ts` فعال است، با توکن ادمین به `PUT /api/admin/maintenance` ارسال کنید.

## ۵. نکات امنیتی

- دانلودها فقط از **HTTPS** و دامنه‌های مجاز (Allowlist) انجام می‌شوند.
- تمامی فایل‌ها با **SHA-256** بررسی می‌شوند؛ فایل خراب یا ناقص رد و دوباره دانلود می‌شود.
- مسیرهای مشکوک (`..`، مسیر مطلق، لینک سمبلیک، و پوشه‌های اطلاعات کاربر مثل `saves/` و `instances/` و `settings.json`) مسدود می‌شوند.
- نصب آپدیت توسط اسکریپت مستقل **PowerShell** خارج از فرآیند اصلی انجام می‌شود و در صورت بروز هر خطایی، فایل‌های قبلی به‌صورت خودکار **Rollback** می‌شوند.
