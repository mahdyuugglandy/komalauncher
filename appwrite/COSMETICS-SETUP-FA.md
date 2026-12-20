# راه‌اندازی جدول KOMA Clothes در Appwrite (برای همگام‌سازی مولتی‌پلیر)

برای اینکه لباس‌ها، شنل‌ها و اکسسوری‌های بازیکنان KOMA هم در لانچر همگام شوند و هم توسط ماد **KOMA Cosmetics 1.8.9** برای سایر بازیکنان دیده شوند، در همان پروژه و دیتابیس فعلی Appwrite (`6b27c2cb0008f0845006`) جدول زیر را بساز:

## ۱. ساخت جدول (Table)
- **Table ID**: `cosmetics_profiles`
- **Name**: `cosmetics_profiles`

## ۲. ستون‌ها (Columns)
| ستون (Key) | نوع (Type) | اندازه / پیش‌فرض | اجباری |
| --- | --- | --- | --- |
| `playerUuid` | String | `64` | بله |
| `username` | String | `64` | بله |
| `selectedSkinId` | String | `128` | خیر |
| `skinModel` | String | `16` (پیش‌فرض: `Classic`) | خیر |
| `capeId` | String | `128` | خیر |
| `capeColor` | String | `16` | خیر |
| `equippedJson` | String | `4096` | خیر |
| `updatedAt` | String | `64` | خیر |

## ۳. Index (اختیاری)
- Key: `idx_playerUuid`
- Type: `Key`
- Column: `playerUuid` (اگر خطای طول داد، Length را روی `64` بگذار)

## ۴. سطح دسترسی (Security / Permissions)
- **Any**: فقط `Read` (تا ماد 1.8.9 بتواند پروفایل سایر بازیکنان KOMA را بخواند).
- **Users** (یا **Any** در صورت استفاده از پروفایل‌های آفلاین): `Create` و `Update` تا دکمه **Save Changes** در لانچر ذخیره شود.

> **نکته امنیتی:** فایل‌های سه‌بعدی شخصی آپلود شده (`.glb`/`.gltf`) و PNGهای خصوصی به‌صورت خودکار **قبل از ارسال به Appwrite حذف می‌شوند** و هرگز عمومی نمی‌شوند.
