# ساخت ماد KOMA Cosmetics برای Minecraft 1.20.1 Forge (قابل استفاده برای همه پروفایل‌های 1.20.1)

این ماد کلاینت‌ساید روی **تمام پروفایل‌ها و مادپک‌های Minecraft 1.20.1 Forge** کار می‌کند و کیپ‌ها (شامل `.webp` تبدیل‌شده به `.png` توسط لانچر) و مدل‌های سه‌بعدی `custom_mcjson` (مثل بال‌ها، کلاه‌ها و اکسسوری‌ها) را مستقیماً از کش محلی لانچر (`%APPDATA%\KOMA-Launcher\koma-cosmetics\`) لود می‌کند.

## پیش‌نیازها
- **JDK 17** (مثل `C:\Program Files\Java\jdk-17.0.21.1`)
- Gradle 8.1+ (یا استفاده از Wrapper لانچر)

## مراحل بیلد (PowerShell)
```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-17.0.21.1"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
gradle build --no-daemon
```
فایل خروجی در مسیر زیر ساخته می‌شود:
```
koma-cosmetics-mod-1.20.1\build\libs\koma-cosmetics-1.20.1-1.2.0.jar
```
این فایل `.jar` را می‌توانید داخل پوشه `mods\` هر پروفایل یا مادپک **1.20.1 Forge** کپی کنید.
