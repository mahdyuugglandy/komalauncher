# ساخت ماد KOMA Cosmetics برای Minecraft 1.8.9 Forge

این پوشه سورس کامل ماد کلاینت‌ساید **KOMA Cosmetics** (مخصوص `1.8.9-forge1.8.9-11.15.1.2318-1.8.9`) است که فقط جنبه ظاهری دارد (بدون هیچ مزیت گیم‌پلی).

## پیش‌نیازها
- **JDK 8** (برای بیلد Forge 1.8.9)
- **Gradle 4.x** (یا Wrapper مربوط به Forge 1.8.9 MDK)

## مراحل بیلد
1. داخل پوشه `koma-cosmetics-mod/` ترمینال باز کن و دستور زیر را بزن:
   ```bash
   gradle setupDecompWorkspace build
   ```
2. فایل خروجی در مسیر زیر ساخته می‌شود:
   ```
   koma-cosmetics-mod/build/libs/koma-cosmetics-1.8.9-1.0.0.jar
   ```
3. فایل `.jar` را داخل این پوشه کپی کن تا به‌صورت خودکار همراه **koma-Client 1.8.9** بارگذاری شود:
   ```
   koma-launcher/src/main/resources/koma-client/mods/
   ```

## نحوه کارکرد
- پروفایل کاربر شما به‌صورت محلی از `koma-cosmetics/<uuid>.json` خوانده می‌شود (فوری و آفلاین).
- برای دیدن لباس و اکسسوری **سایر بازیکنان KOMA**، ماد به‌صورت غیرهمزمان (Async) از جدول `cosmetics_profiles` در Appwrite استعلام می‌گیرد و با کش ۵ دقیقه‌ای ذخیره می‌کند تا فایل‌ها دوباره دانلود نشوند.
