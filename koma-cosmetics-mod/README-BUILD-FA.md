# ساخت ماد KOMA Cosmetics برای Minecraft 1.8.9 Forge

این پوشه سورس کامل ماد کلاینت‌ساید **KOMA Cosmetics** (مخصوص `1.8.9-forge1.8.9-11.15.1.2318-1.8.9`) است.

## چرا قبلاً ارور می‌داد؟
در لاگ بیلد، خطای اصلی **`java.lang.OutOfMemoryError: Java heap space`** در مرحله `:applySourcePatches` بود چون ForgeGradle 2.1 روی جاوا ۸ به‌صورت پیش‌فرض رم کافی نداشت. فایل `gradle.properties` با مقدار **`-Xmx2G`** اضافه شد تا این خطا برطرف شود.

## پیش‌نیازها
- **JDK 8** (مثل `C:\Program Files\Eclipse Adoptium\jdk-8.0.514.1-hotspot`)
- فایل `gradle-wrapper.jar` داخل `gradle\wrapper\` (همان کاری که خودتان انجام دادید درست بود)

## مراحل بیلد (PowerShell)
```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-8.0.514.1-hotspot"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
.\gradlew.bat setupDecompWorkspace build --no-daemon
```
فایل خروجی در مسیر زیر ساخته می‌شود:
```
koma-cosmetics-mod\build\libs\koma-cosmetics-1.8.9-1.0.0.jar
```
سپس این فایل `.jar` را در پوشه `koma-launcher\src\main\resources\koma-client\mods\` قرار دهید.

> برای نسخه **Minecraft 1.20.1 Forge** (قابل استفاده روی همه پروفایل‌های 1.20.1)، از پوشه `koma-cosmetics-mod-1.20.1` استفاده کنید (نیازمند JDK 17).
