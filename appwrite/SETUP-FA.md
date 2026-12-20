# راهنمای راه‌اندازی Appwrite برای سایت KOMA Launcher

این تنظیم فقط **یک بار** (حدود ۳ دقیقه) انجام می‌شود و نیاز به هیچ سروری (VPS) ندارد.

---

## ۱. ساخت پروژه و ثبت دامنه GitHub Pages
1. در [Appwrite Console](https://cloud.appwrite.io) یک پروژه جدید بساز.
2. از صفحه اصلی پروژه روی **Add Platform → Web** بزن و Hostname را دقیقاً این بگذار:
   ```
   mahdyuugglandy.github.io
   ```
   *(برای تست لوکال می‌توانی `localhost` هم اضافه کنی.)*
3. از بخش **Settings**، مقدار **Project ID** و **API Endpoint** (مثلاً `https://cloud.appwrite.io/v1`) را کپی کن.

---

## ۲. ساخت دیتابیس و کالکشن‌ها
از منوی چپ برو به **Databases → Create Database** و **Database ID** را دقیقاً این بگذار:
```
koma_db
```

سپس این ۳ کالکشن را داخل `koma_db` بساز:

### الف) کالکشن با ID: `releases`
**Permissions (بخش Settings کالکشن):**
- `Any` → ✅ **Read**
- `Label: admin` (یا `Team: admins`) → ✅ **Create, Read, Update, Delete**

**Attributes:**
| Key | Type | Size | Required | Array |
|---|---|---|---|---|
| `version` | String | 32 | Yes | No |
| `name` | String | 120 | Yes | No |
| `channel` | String | 16 | Yes | No |
| `releaseDate` | String | 32 | Yes | No |
| `releaseDateFa` | String | 60 | Yes | No |
| `fileName` | String | 120 | Yes | No |
| `fileSizeBytes` | Integer | - | No | No |
| `fileSizeLabel` | String | 80 | No | No |
| `os` | String | 80 | No | No |
| `downloadUrl` | String | 500 | Yes | No |
| `sha256` | String | 128 | No | No |
| `mandatory` | Boolean | - | No | No |
| `isLatest` | Boolean | - | No | No |
| `changelog` | String | 300 | No | **Yes** |

**Index:** یک Index با نام `idx_releaseDate` از نوع **Key** روی `releaseDate` (`DESC`) بساز.

---

### ب) کالکشن با ID: `news`
**Permissions:**
- `Any` → ✅ **Read**
- `Label: admin` (یا `Team: admins`) → ✅ **Create, Read, Update, Delete**

**Attributes:**
| Key | Type | Size | Required | Array |
|---|---|---|---|---|
| `slug` | String | 120 | Yes | No |
| `title` | String | 200 | Yes | No |
| `category` | String | 60 | Yes | No |
| `author` | String | 80 | Yes | No |
| `date` | String | 32 | Yes | No |
| `dateFa` | String | 60 | Yes | No |
| `readTime` | String | 40 | No | No |
| `imageUrl` | String | 500 | No | No |
| `summary` | String | 500 | Yes | No |
| `content` | String | 4000 | Yes | **Yes** |
| `pinned` | Boolean | - | No | No |

**Index:** یک Index با نام `idx_newsDate` از نوع **Key** روی `date` (`DESC`) بساز.

---

### پ) کالکشن با ID: `site_status`
**Permissions:**
- `Any` → ✅ **Read**
- `Label: admin` (یا `Team: admins`) → ✅ **Create, Read, Update, Delete**

**Attributes:**
| Key | Type | Size | Required |
|---|---|---|---|
| `online` | Boolean | - | Yes |
| `maintenance` | Boolean | - | Yes |
| `maintenanceMessage` | String | 300 | No |
| `estimatedReturn` | String | 80 | No |
| `latestVersion` | String | 32 | No |
| `minimumVersion` | String | 32 | No |

---

## ۳. اضافه کردن متغیرها در GitHub
در مخزن `mahdyuugglandy/komalauncher` برو به:
**Settings → Secrets and variables → Actions → تب Variables**

این متغیرها را بساز:
- `VITE_APPWRITE_ENDPOINT` → مقدار API Endpoint (مثلاً `https://cloud.appwrite.io/v1` یا آدرس ریجن خودت مثل `https://fra.cloud.appwrite.io/v1`)
- `VITE_APPWRITE_PROJECT_ID` → مقدار Project ID
- `VITE_APPWRITE_DATABASE_ID` → `koma_db`

---

## ۴. مدیر کردن حساب خودت
1. بعد از Push کردن کد و سبز شدن GitHub Pages، از صفحه ثبت‌نام سایت یک حساب بساز.
2. در **Appwrite Console → Auth → Users** روی حساب خودت بزن.
3. در بخش **Labels** کلمه دقیق `admin` را اضافه کن و **Update** بزن (یا در بخش **Teams** یک تیم با ID `admins` بساز و خودت را عضوش کن).
4. در سایت یک بار رفرش بزن — **پنل مدیریت** باز می‌شود و هر نسخه یا خبر جدیدی ثبت کنی برای همه ذخیره و نمایش داده می‌شود!
