# راهنمای استقرار بک‌اند `koma-api` در Appwrite Functions

تمام کدهای بک‌اند فروشگاه، انبار دائمی، همگام‌سازی لانچر و نشست‌های مولتی‌پلیر ماد `1.8.9` در این پوشه آماده است (Node.js 22، بدون نیاز به بیلد TypeScript و بدون وابستگی خارجی).

---

## ۱. جدول‌های موردنیاز در دیتابیس `koma_db` (`6b27c2cb0008f0845006`)

جدول `cosmetics_profiles` که قبلاً ساخته‌اید **کاملاً سازگار است** و نیازی به تغییر ندارد. فقط این **۴ جدول** را با کلیدهای زیر بسازید (در همه جدول‌ها بخش `Security` را فقط برای سرور بگذارید تا کاربران مستقیم نتوانند دستکاری کنند):

### جدول `store_products`
| ستون | نوع | سایز | الزامی |
|---|---|---|---|
| `productId` | String | 128 | بله |
| `slug` | String | 128 | بله |
| `name` | String | 120 | بله |
| `category` | String | 32 | بله |
| `rarity` | String | 16 | بله |
| `description` | String | 1000 | خیر |
| `imageUrl` | String | 512 | خیر |
| `galleryImagesJson` | String | 2048 | خیر |
| `modelUrl` | String | 512 | خیر |
| `modelFormat` | String | 24 | بله |
| `modelTexturesJson` | String | 2048 | خیر |
| `geometryKey` | String | 120 | خیر |
| `attachment` | String | 24 | بله |
| `primaryColor` | String | 16 | خیر |
| `secondaryColor` | String | 16 | خیر |
| `accentColor` | String | 16 | خیر |
| `animated` | Boolean | - | خیر |
| `compatibilityJson` | String | 512 | خیر |
| `enabled` | Boolean | - | بله |
| `featured` | Boolean | - | خیر |
| `claimCount` | Integer | - | خیر |
| `tagsJson` | String | 1024 | خیر |
| `createdAt` | String | 64 | بله |
| `updatedAt` | String | 64 | بله |

### جدول `cosmetics_ownership`
| ستون | نوع | سایز | الزامی |
|---|---|---|---|
| `userId` | String | 128 | بله |
| `productId` | String | 128 | بله |
| `claimedAt` | String | 64 | بله |
| `pricePaid` | Integer | - | بله |
| `status` | String | 16 | بله |
| `equipped` | Boolean | - | بله |
| `equippedSlot` | String | 32 | خیر |
| `equippedAt` | String | 64 | خیر |

*پیشنهاد: یک Index از نوع Key روی `userId` اضافه کنید.*

### جدول `game_tickets`
| ستون | نوع | سایز | الزامی |
|---|---|---|---|
| `ticketHash` | String | 128 | بله |
| `userId` | String | 128 | بله |
| `username` | String | 64 | خیر |
| `playerUuid` | String | 64 | خیر |
| `playerName` | String | 64 | خیر |
| `serverKey` | String | 128 | خیر |
| `createdAt` | String | 64 | بله |
| `expiresAt` | String | 64 | بله |

### جدول `game_sessions`
| ستون | نوع | سایز | الزامی |
|---|---|---|---|
| `sessionId` | String | 64 | بله |
| `tokenHash` | String | 128 | بله |
| `userId` | String | 128 | بله |
| `username` | String | 64 | خیر |
| `playerUuid` | String | 64 | بله |
| `playerName` | String | 64 | خیر |
| `serverKey` | String | 128 | خیر |
| `createdAt` | String | 64 | بله |
| `lastSeenAt` | String | 64 | بله |
| `expiresAt` | String | 64 | بله |

*پیشنهاد: دو Index از نوع Key روی `userId` و `playerUuid` اضافه کنید.*

---

## ۲. بررسی Scopes کلید `KOMA_BACKEND_PRODUCTION`

مطمئن شوید این ۴ دسترسی فعال باشند:
- `databases.read`
- `tables.read` (یا `collections.read`)
- `rows.read` (یا `documents.read`)
- `rows.write` (یا `documents.write`)

---

## ۳. متغیرهای Function `koma-api` (تب Variables)

مقادیر `KOMA_DATABASE_ID` و `KOMA_API_KEY` را قبلاً ساخته‌اید. این دو متغیر اختیاری را هم اضافه کنید:
- `ALLOWED_ORIGINS` = `https://mahdyuugglandy.github.io`
- `KOMA_PUBLIC_CATALOG_URL` = `https://mahdyuugglandy.github.io/komalauncher/data/store-products.json`  
  *(باعث می‌شود حتی قبل از وارد کردن تک‌تک آیتم‌ها در جدول `store_products`، گرفتن رایگان آیتم‌های پک استاتیک هم از طریق سرور تأیید و ثبت شود.)*

---

## ۴. اتصال Git و Deploy در Appwrite Console

در صفحه `koma-api` ← تب `Settings`:
- **Repository:** `mahdyuugglandy/komalauncher`
- **Production branch:** `main`
- **Root directory:** `appwrite-functions/koma-api`
- **Entrypoint:** `src/main.js`
- **Build command:** `npm install`
- **Execute access:** `any`

سپس روی **Redeploy** بزنید و آدرس `/api/health` را باز کنید تا `{ "ok": true, "service": "koma-api", ... }` را ببینید.

---

## ۵. اتصال سایت و ماد ماینکرفت `1.8.9`

- در مخزن GitHub ← `Settings` ← `Secrets and variables` ← `Actions` ← `Variables`:
  - `VITE_API_BASE_URL` = `https://starter-function-c0u3.sgp.appwrite.run`
- در ماد ماینکرفت / لانچر:
  - JVM Argument: `-Dkoma.api.base=https://starter-function-c0u3.sgp.appwrite.run`
  - یا متغیر محیطی: `KOMA_API_BASE=https://starter-function-c0u3.sgp.appwrite.run`
