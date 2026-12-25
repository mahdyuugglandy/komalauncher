# راهنمای ساخت جدول‌های KOMA Referral و KOMA Coin در Appwrite

این راهنما جدول‌های جدید موردنیاز برای سیستم **دعوت دوستان (KOMA Referral)** و **اقتصاد سکه (KOMA Coin)** را در همان دیتابیس فعلی `koma_db` (`6b27c2cb0008f0845006`) مستند می‌کند.

> **امنیت مهم:** روی **همه** این ۶ جدول، دسترسی **Client (Role Any / Users)** را **غیرفعال (هیچ تیکی نزنید)** بگذارید. تمام خواندن و نوشتن‌ها فقط از طریق Function سمت سرور (`koma-api`) با کلید `KOMA_API_KEY` انجام می‌شود.

---

## 1. جدول `economy_settings`
تنظیمات کل سیستم دعوت و اقتصاد. یک سند با `$id = default` به‌صورت خودکار ایجاد/به‌روزرسانی می‌شود.

| Attribute | Type | Size / Default | Required |
| --- | --- | --- | --- |
| `referralEnabled` | Boolean | `true` | Yes |
| `inviterReward` | Integer | `min: 0, max: 100000` (default `50`) | Yes |
| `inviteeReward` | Integer | `min: 0, max: 100000` (default `25`) | Yes |
| `maxReferralsPerIpPerDay` | Integer | `min: 1, max: 100` (default `5`) | Yes |
| `requireManualReviewOnFlag` | Boolean | `true` | Yes |
| `updatedAt` | String | `64` | Yes |
| `updatedBy` | String | `128` | No |

---

## 2. جدول `coin_wallets`
کیف پول دائمی هر کاربر KOMA. `$id` به‌صورت قطعی از `userId` ساخته می‌شود (`wal_<hash>`).

| Attribute | Type | Size / Range | Required |
| --- | --- | --- | --- |
| `userId` | String | `128` | Yes |
| `username` | String | `120` | Yes |
| `email` | String | `200` | No |
| `balance` | Integer | `min: 0, max: 100000000` | Yes |
| `totalEarned` | Integer | `min: 0, max: 100000000` | Yes |
| `totalSpent` | Integer | `min: 0, max: 100000000` | Yes |
| `version` | Integer | `min: 1, max: 100000000` | Yes |
| `createdAt` | String | `64` | Yes |
| `updatedAt` | String | `64` | Yes |

**Indexes:**
- `idx_wallet_userId` (Unique): `userId` (ASC)

---

## 3. جدول `referral_codes`
کد دعوت یکتای هر کاربر. `$id` به‌صورت قطعی از `code` ساخته می‌شود (`rc_<hash>`).

| Attribute | Type | Size | Required |
| --- | --- | --- | --- |
| `code` | String | `32` | Yes |
| `userId` | String | `128` | Yes |
| `username` | String | `120` | Yes |
| `email` | String | `200` | No |
| `active` | Boolean | default `true` | Yes |
| `createdAt` | String | `64` | Yes |

**Indexes:**
- `idx_refcode_code` (Unique): `code` (ASC)
- `idx_refcode_userId` (Unique): `userId` (ASC)

---

## 4. جدول `referrals`
ارتباط دعوت‌کننده و دعوت‌شونده. `$id` به‌صورت قطعی از `inviteeUserId` ساخته می‌شود (`ref_<hash>`) تا هر کاربر فقط **یک بار** بتواند توسط یک دعوت‌کننده ثبت شود.

| Attribute | Type | Size / Range | Required |
| --- | --- | --- | --- |
| `code` | String | `32` | Yes |
| `inviterUserId` | String | `128` | Yes |
| `inviterUsername` | String | `120` | Yes |
| `inviteeUserId` | String | `128` | Yes |
| `inviteeUsername` | String | `120` | Yes |
| `inviteeEmail` | String | `200` | No |
| `status` | String | `24` (`PENDING` / `COMPLETED` / `FLAGGED` / `REJECTED`) | Yes |
| `flagReason` | String | `256` | No |
| `inviterReward` | Integer | `min: 0, max: 100000` | Yes |
| `inviteeReward` | Integer | `min: 0, max: 100000` | Yes |
| `rewardedAt` | String | `64` | No |
| `ipHash` | String | `64` | No |
| `createdAt` | String | `64` | Yes |
| `updatedAt` | String | `64` | Yes |

**Indexes:**
- `idx_ref_invitee` (Unique): `inviteeUserId` (ASC)
- `idx_ref_inviter` (Key): `inviterUserId` (ASC)
- `idx_ref_status` (Key): `status` (ASC)

---

## 5. جدول `referral_rewards`
قفل ضدپاداش تکراری. `$id` به‌صورت قطعی از `${referralId}:${role}` ساخته می‌شود (`rew_<hash>`).

| Attribute | Type | Size / Range | Required |
| --- | --- | --- | --- |
| `referralId` | String | `64` | Yes |
| `userId` | String | `128` | Yes |
| `role` | String | `16` (`INVITER` / `INVITEE`) | Yes |
| `amount` | Integer | `min: 0, max: 100000` | Yes |
| `transactionId` | String | `64` | Yes |
| `createdAt` | String | `64` | Yes |

**Indexes:**
- `idx_rew_referral_role` (Unique): `referralId` (ASC), `role` (ASC)
- `idx_rew_userId` (Key): `userId` (ASC)

---

## 6. جدول `coin_transactions`
دفترکل (Ledger) دائمی همه تراکنش‌های سکه. `$id` از `idempotencyKey` (در صورت ارسال) یا شناسه یکتا ساخته می‌شود.

| Attribute | Type | Size / Range | Required |
| --- | --- | --- | --- |
| `userId` | String | `128` | Yes |
| `username` | String | `120` | No |
| `type` | String | `40` | Yes |
| `amount` | Integer | `min: -100000000, max: 100000000` | Yes |
| `balanceAfter` | Integer | `min: 0, max: 100000000` | Yes |
| `reason` | String | `400` | Yes |
| `referenceId` | String | `128` | No |
| `actorUserId` | String | `128` | No |
| `idempotencyKey` | String | `128` | No |
| `createdAt` | String | `64` | Yes |

**Indexes:**
- `idx_tx_userId` (Key): `userId` (ASC)
- `idx_tx_type` (Key): `type` (ASC)
- `idx_tx_createdAt` (Key): `createdAt` (DESC)

---

## 7. تغییر اختیاری در جدول‌های موجود
برای ذخیره قیمت سکه در فروشگاه و خریدها (در صورت نبود، سرور به‌صورت ایمن مقدار `0` = رایگان در نظر می‌گیرد):

- در **`store_products`**: یک Attribute جدید اضافه کنید:
  - `priceCoins` — Type: `Integer`, min: `0`, max: `1000000`, default: `0`, Required: `No`
- در **`cosmetics_ownership`**: یک Attribute جدید اضافه کنید:
  - `currency` — Type: `String`, size: `24`, default: `KOMA_COIN`, Required: `No`

---

## 8. متغیرهای محیطی پیشنهادی Function (`koma-api`)
- `KOMA_PUBLIC_SITE_URL` — آدرس پایه سایت برای تولید لینک دعوت (پیش‌فرض: `https://mahdyuugglandy.github.io/komalauncher`)
- `KOMA_API_KEY` — کلید API سرور با دسترسی Read/Write به جداول بالا
- `KOMA_DATABASE_ID` — `6b27c2cb0008f0845006`

> پس از ساخت جدول‌ها، نسخه جدید `appwrite-functions/koma-api` را دوباره Deploy کنید.
