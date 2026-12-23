# راه‌اندازی جدول KOMA Clothes و پک کازمتیک (Apps & Sync)

## ۱. محل قرار دادن پک `minecraft-700-cosmetics-and-capes-pack`
محتوای داخل پوشه `minecraft-700-cosmetics-and-capes-pack` (یعنی پوشه `assets` و فایل‌های `pack.mcmeta` و `README.txt`) را دقیقاً در مسیر زیر کپی کن:

```
public/cosmetics-pack/
├── assets/
│   └── minecraft/
│       ├── models/item/*.json
│       └── textures/
│           ├── capes/*.webp
│           └── item/...
├── pack.mcmeta
└── README.txt
```

### اضافه یا حذف کردن آیتم‌ها
- هر زمان خواستی **شنل جدید** اضافه کنی، فایل `.webp` یا `.png` را داخل `public/cosmetics-pack/assets/minecraft/textures/capes/` بگذار (و برای حذف، همان فایل را پاک کن).
- هر زمان خواستی **مدل سه‌بعدی جدید** اضافه/حذف کنی، فایل `.json` را در `models/item/` و تکسچرهایش را در `textures/item/` بگذار یا بردار.
- بعد از هر تغییر، یکی از این دو کار را انجام بده:
  1. در ترمینال دستور `npm run scan:cosmetics` را اجرا کن، یا
  2. در سایت، تب **پنل مدیریت ← فروشگاه** روی دکمه **«اسکن و همگام‌سازی پک»** بزن.
- اگر می‌خواهی بدون پاک کردن فایل، یک آیتم را مخفی یا ویژه کنی، فایل `public/cosmetics-pack/pack-overrides.json` بساز:
```json
{
  "disabled": ["bot-anime-01-magical_platform"],
  "featured": ["archangel-aegis-wings", "cape-epic-001-wave_gradient"],
  "items": {
    "abyss-demon-wings": { "name": "Abyss Demon Wings", "rarity": "MYTHIC" }
  }
}
```

---

## ۲. رفع خطای Appwrite در جدول `cosmetics_profiles`
در پروژه و دیتابیس فعلی Appwrite (`6b27c2cb0008f0845006`):

1. وارد **Databases ← `koma_db` ← جدول `cosmetics_profiles` ← تب Security** شو.
2. در بخش **Permissions**:
   - برای نقش **`Any`**: اگر لانچر با پروفایل آفلاین هم استفاده می‌شود، علاوه بر `Read`، تیک‌های **`Create`** و **`Update`** را هم بزن.
   - اگر فقط کاربران واردشده باید ذخیره کنند، **`Any`** را روی `Read` نگه دار و دکمه **Add role** ← **`Users`** را اضافه کن و تیک **`Create`** و **`Update`** را بزن.
3. دکمه **`Update`** زیر جدول Permissions را حتماً بزن تا ذخیره شود.

### ستون‌های جدول (Columns)
| ستون (Key) | نوع (Type) | اندازه | اجباری |
| --- | --- | --- | --- |
| `playerUuid` | String | `64` | بله |
| `username` | String | `64` | بله |
| `selectedSkinId` | String | `128` | خیر |
| `skinModel` | String | `16` | خیر |
| `capeId` | String | `128` | خیر |
| `capeColor` | String | `16` | خیر |
| `equippedJson` | String | `4096` | خیر |
| `updatedAt` | String | `64` | خیر |

> **نکته امنیتی:** فایل‌های سه‌بعدی شخصی آپلود شده (`.glb`/`.gltf`/`.json`) و PNG/WEBPهای خصوصی قبل از ارسال به Appwrite به‌صورت خودکار حذف می‌شوند و هرگز عمومی نمی‌شوند.
