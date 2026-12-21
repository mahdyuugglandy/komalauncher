import { Account, Client, Databases, Teams } from 'appwrite';

const endpoint = (
  (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined) ||
  'https://sgp.cloud.appwrite.io/v1'
)
  .trim()
  .replace(/\/+$/, '');

const projectId = (
  (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined) ||
  '6b27c21f000868e9a7bc'
).trim();

export const APPWRITE_DATABASE_ID = (
  (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined) ||
  '6b27c2cb0008f0845006'
).trim();

export const APPWRITE_COLLECTIONS = {
  releases: 'releases',
  news: 'news',
  status: 'site_status',
} as const;

export const APPWRITE_STATUS_DOC_ID = 'status';
export const APPWRITE_ADMIN_TEAM_ID = 'admins';

export function isAppwriteConfigured(): boolean {
  return Boolean(endpoint && projectId);
}

const client = new Client();
if (isAppwriteConfigured()) {
  client.setEndpoint(endpoint).setProject(projectId);
}

export const appwriteClient = isAppwriteConfigured() ? client : null;
export const appwriteAccount = isAppwriteConfigured() ? new Account(client) : null;
export const appwriteDatabases = isAppwriteConfigured() ? new Databases(client) : null;
export const appwriteTeams = isAppwriteConfigured() ? new Teams(client) : null;

export function getFriendlyAppwriteError(error: unknown, fallback: string): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error);

  const lower = raw.toLowerCase();
  if (lower.includes('invalid credentials') || lower.includes('invalid `email`') || lower.includes('invalid `password`')) {
    return 'ایمیل یا رمز عبور نادرست است.';
  }
  if (lower.includes('user with the same') || lower.includes('already exists')) {
    return 'حسابی با این ایمیل قبلاً ثبت شده است. از تب ورود استفاده کن.';
  }
  if (lower.includes('password must be between')) {
    return 'رمز عبور باید حداقل ۸ کاراکتر باشد.';
  }
  if (lower.includes('not authorized') || lower.includes('unauthorized') || lower.includes('missing scope')) {
    return 'این حساب دسترسی مدیر ندارد. در Appwrite برچسب (Label) با نام admin یا عضویت تیم admins را برای حساب خود اضافه کن.';
  }
  if (
    lower.includes('collection with the requested id could not be found') ||
    lower.includes('table with the requested id could not be found')
  ) {
    return 'جدول مورد نظر در Appwrite هنوز ساخته نشده است. فایل راهنمای appwrite/SETUP-FA.md را دنبال کن.';
  }
  if (lower.includes('database with the requested id could not be found')) {
    return `دیتابیس ${APPWRITE_DATABASE_ID} در Appwrite پیدا نشد.`;
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'اتصال به سرور Appwrite برقرار نشد. آدرس Endpoint و پلتفرم مجاز (Web Platform) را در کنسول Appwrite بررسی کن.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'تعداد درخواست‌ها زیاد است؛ کمی صبر کن و دوباره تلاش کن.';
  }
  if (raw && fallback) {
    return `${fallback} (${raw})`;
  }
  return fallback || raw;
}
