# راهنمای خیلی ساده راه‌اندازی سایت و آپدیت خودکار KOMA Launcher روی GitHub (برای افراد کاملاً مبتدی)

هیچ نیازی به خرید دامنه، هاست یا سرور (VPS) نیست! با **GitHub Pages** و **GitHub Releases** هم وب‌سایت رسمی KOMA و هم فایل دانلود و آپدیت خودکار لانچر **کاملاً رایگان** بالا می‌آیند.

---

## مرحله ۱: ساخت حساب گیتهاب (یک‌بار)

1. وارد سایت [github.com](https://github.com) شو و روی **Sign up** بزن.
2. ایمیل، رمز عبور و یک نام کاربری انگلیسی (مثلاً `ali-koma`) وارد کن و حساب را بساز.

---

## مرحله ۲: ساخت یک مخزن (Repository) جدید

1. بعد از ورود به گیتهاب، بالا سمت راست روی علامت **+** بزن و **New repository** را انتخاب کن.
2. در قسمت **Repository name** بنویس: `koma-launcher`
3. حتماً گزینه **Public** را انتخاب کن (برای GitHub Pages رایگان باید Public باشد).
4. روی دکمه سبز **Create repository** بزن.

---

## مرحله ۳: آپلود پروژه با GitHub Desktop (ساده‌ترین راه)

1. برنامه رایگان **GitHub Desktop** را از [desktop.github.com](https://desktop.github.com) دانلود و نصب کن و با حساب گیتهابت وارد شو.
2. از منو روی **File → Clone Repository** بزن و `koma-launcher` را انتخاب کن.
3. فایل ZIP این پروژه را در همان پوشه‌ای که GitHub Desktop ساخت اکسترکت کن (پوشه `node_modules` لازم نیست).
4. توی GitHub Desktop پایین سمت چپ یک توضیح کوتاه (مثلاً `First upload`) بنویس و روی **Commit to main** بزن.
5. بالای صفحه روی **Push origin** بزن. تمام فایل‌های سایت و لانچر رفتند روی گیتهاب!

---

## مرحله ۴: فعال کردن وب‌سایت رایگان (GitHub Pages)

1. توی صفحه مخزن `koma-launcher` در سایت گیتهاب، تب **Settings** را بزن.
2. از منوی سمت چپ روی **Pages** بزن.
3. در بخش **Build and deployment → Source** گزینه **GitHub Actions** را انتخاب کن.
4. چند دقیقه صبر کن (از تب **Actions** می‌تونی وضعیت ساخت را ببینی تا تیک سبز بخورد).
5. بعد از تیک سبز، سایت رسمی فارسی KOMA روی این آدرس رایگان بالا می‌آید:
   `https://YOUR-USERNAME.github.io/koma-launcher/`

*(به جای `YOUR-USERNAME` نام کاربری گیتهاب خودت را بگذار.)*

---

## مرحله ۵: قرار دادن فایل نصب `KOMA-Launcher-Setup.exe` برای دانلود

1. فایل نصبی `KOMA-Launcher-Setup.exe` را با اسکریپت PowerShell یا Inno Setup بساز:
   ```powershell
   .\koma-launcher\scripts\build-and-release.ps1 -Version "1.0.0" -GitHubRepo "YOUR-USERNAME/koma-launcher" -SkipGradleBuild
   ```
   این اسکریپت هم فایل `KOMA-Launcher-Setup.exe` را می‌سازد، هم **SHA-256** را محاسبه می‌کند، و هم فایل `public/data/releases.json` را به‌روز می‌کند.
2. در صفحه مخزن در گیتهاب، سمت راست روی **Releases → Create a new release** بزن.
3. در بخش **Choose a tag** بنویس: `v1.0.0` (و روی Create new tag بزن).
4. عنوان را بنویس: `KOMA Launcher 1.0.0`.
5. فایل `KOMA-Launcher-Setup.exe` را بکش و داخل بخش **Attach binaries** رها کن.
6. روی دکمه سبز **Publish release** بزن.
7. تغییرات فایل `public/data/releases.json` را دوباره با GitHub Desktop Push کن تا سایت و سیستم آپدیت خودکار لینک و SHA-256 واقعی را بخوانند!

---

## مرحله ۶: فعال کردن آپدیت خودکار داخل لانچر

داخل تنظیمات لانچر (**Settings → General → Update Manifest URL**) این آدرس را وارد کن:

```
https://YOUR-USERNAME.github.io/koma-launcher/data/releases.json
```

از این به بعد هر وقت نسخه جدید (مثلاً `1.0.1`) منتشر کنی:
- لانچر نسخه جدید را تشخیص می‌دهد،
- توضیحات تغییرات و حجم فایل را نشان می‌دهد،
- فایل نصب را دانلود کرده و **SHA-256** آن را دقیق بررسی می‌کند،
- بعد از بسته‌شدن کامل لانچر، نصاب Inno Setup به‌صورت بی‌صدا نسخه جدید را روی قبلی نصب می‌کند بدون اینکه دنیاها یا مادهای کاربران پاک شوند!

---

## نکته مهم درباره ثبت‌نام، ورود و پنل مدیریت

**GitHub Pages** فقط فایل‌های استاتیک (HTML/CSS/JS/JSON) را میزبانی می‌کند و سرور بک‌اند اجرا نمی‌کند. بنابراین:
- **صفحه اصلی، دانلود، اخبار، لیست نسخه‌ها و آپدیت خودکار لانچر** با GitHub Pages به‌صورت کاملاً رایگان و بدون هیچ سروری کار می‌کنند.
- اگر بعداً خواستی **ثبت‌نام، ورود، داشبورد کاربری و پنل مدیریت آنلاین** را هم فعال کنی، کافی است همین پروژه را روی یک سرویس رایگان اجرای Node.js (مثل **Render** یا **Railway**) بالا بیاوری و آدرس آن را در متغیر `VITE_API_BASE_URL` داخل تنظیمات GitHub Repository (`Settings → Secrets and variables → Actions → Variables`) قرار دهی.
- فایل `.env.example` شامل تمام متغیرهای لازم بک‌اند است و هیچ رمز یا کلید محرمانه‌ای داخل کد فرانت‌اند یا لانچر قرار ندارد.
