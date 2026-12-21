import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSeedStoreProducts,
  formatMinecraftUuidDashed,
  isValidMinecraftUuid,
  mapStoreCategoryToClothesSlot,
  STORE_CATEGORIES,
  type ClaimHistoryRecord,
  type CosmeticOwnershipRecord,
  type MinecraftAccountRecord,
  type StoreCategoryId,
  type StoreProductRecord,
  type StoreRarity,
} from './server/storeSchema.ts';
import {
  consumeOAuthState,
  exchangeMicrosoftCodeForMinecraftProfile,
  getAppBaseUrl,
  getMicrosoftRedirectUri,
  isMicrosoftOAuthConfigured,
  renderOAuthCallbackHtml,
  startMicrosoftOAuth,
} from './server/minecraftAuth.ts';
import { verifyAppwriteJwt, type VerifiedActor } from './server/appwriteVerify.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type UserRole = 'USER' | 'ADMIN';

interface StoredUser {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  createdAt: string;
  createdAtFa: string;
}

interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredResetRequest {
  id: string;
  email: string;
  createdAt: number;
}

interface ReleaseRecord {
  id: string;
  version: string;
  name: string;
  channel: 'stable' | 'beta';
  releaseDate: string;
  releaseDateFa: string;
  fileName: string;
  fileSizeBytes: number;
  fileSizeLabel: string;
  os: string;
  downloadUrl: string;
  sha256: string;
  mandatory: boolean;
  isLatest: boolean;
  changelog: string[];
}

interface NewsRecord {
  id: string;
  slug: string;
  title: string;
  category: string;
  author: string;
  date: string;
  dateFa: string;
  readTime: string;
  imageUrl: string;
  summary: string;
  content: string[];
  pinned: boolean;
}

interface MaintenanceState {
  maintenance: boolean;
  maintenanceMessage: string;
  estimatedReturn: string;
  minimumVersion: string;
}

interface ServerStore {
  users: StoredUser[];
  sessions: StoredSession[];
  resetRequests: StoredResetRequest[];
  releases: ReleaseRecord[];
  news: NewsRecord[];
  adminClaimed: boolean;
  maintenanceState?: MaintenanceState;
  storeProducts: StoreProductRecord[];
  minecraftAccounts: MinecraftAccountRecord[];
  cosmeticOwnership: CosmeticOwnershipRecord[];
  claimHistory: ClaimHistoryRecord[];
}

interface AuthedRequest extends Request {
  user?: StoredUser;
  actor?: VerifiedActor;
  rawToken?: string;
}

const DATA_DIR = path.resolve(__dirname, '.koma-server-data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const STORE_ASSETS_DIR = path.join(DATA_DIR, 'store-assets');
const SEED_RELEASES_PATH = path.resolve(__dirname, 'public', 'data', 'releases.json');
const SEED_NEWS_PATH = path.resolve(__dirname, 'public', 'data', 'news.json');
const SEED_MANIFEST_PATH = path.resolve(__dirname, 'public', 'data', 'manifest.json');

const ENV_ADMIN_PASSWORD = (process.env.KOMA_ADMIN_PASSWORD || '').trim();
const ENV_ADMIN_EMAIL = (process.env.KOMA_ADMIN_EMAIL || 'admin@koma.local').trim().toLowerCase();
const ENV_ADMIN_USERNAME = (process.env.KOMA_ADMIN_USERNAME || 'koma-admin').trim();

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatPersianDate(dateIso: string): string {
  try {
    const dt = new Date(`${dateIso}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return dateIso;
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(dt);
  } catch {
    return dateIso;
  }
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('./') || trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9._\u0600-\u06FF-]{3,32}$/.test(username);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

let store: ServerStore = loadStore();

function loadStore(): ServerStore {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const seedReleases = readJsonFile<ReleaseRecord[]>(SEED_RELEASES_PATH, []);
  const seedNews = readJsonFile<NewsRecord[]>(SEED_NEWS_PATH, []);

  const loaded = readJsonFile<Partial<ServerStore>>(STORE_PATH, {});
  const next: ServerStore = {
    users: Array.isArray(loaded.users) ? loaded.users : [],
    sessions: Array.isArray(loaded.sessions)
      ? loaded.sessions.filter((s) => s.expiresAt > Date.now())
      : [],
    resetRequests: Array.isArray(loaded.resetRequests) ? loaded.resetRequests : [],
    releases: Array.isArray(loaded.releases) && loaded.releases.length > 0 ? loaded.releases : seedReleases,
    news: Array.isArray(loaded.news) && loaded.news.length > 0 ? loaded.news : seedNews,
    adminClaimed: Boolean(loaded.adminClaimed),
    maintenanceState: loaded.maintenanceState || {
      maintenance: false,
      maintenanceMessage: '',
      estimatedReturn: '',
      minimumVersion: '1.0.0',
    },
    storeProducts:
      Array.isArray(loaded.storeProducts) && loaded.storeProducts.length > 0
        ? loaded.storeProducts
        : buildSeedStoreProducts(),
    minecraftAccounts: Array.isArray(loaded.minecraftAccounts) ? loaded.minecraftAccounts : [],
    cosmeticOwnership: Array.isArray(loaded.cosmeticOwnership) ? loaded.cosmeticOwnership : [],
    claimHistory: Array.isArray(loaded.claimHistory) ? loaded.claimHistory : [],
  };
  fs.mkdirSync(STORE_ASSETS_DIR, { recursive: true });

  // Optional env-configured admin account always overrides any fallback claim
  if (ENV_ADMIN_PASSWORD.length >= 8 && isValidEmail(ENV_ADMIN_EMAIL)) {
    const existing = next.users.find(
      (u) => u.email.toLowerCase() === ENV_ADMIN_EMAIL || u.username.toLowerCase() === ENV_ADMIN_USERNAME.toLowerCase()
    );
    const { hash, salt } = hashPassword(ENV_ADMIN_PASSWORD);
    if (existing) {
      existing.role = 'ADMIN';
      existing.passwordHash = hash;
      existing.passwordSalt = salt;
    } else {
      const iso = todayIso();
      next.users.push({
        id: 'usr-admin-env',
        username: ENV_ADMIN_USERNAME,
        email: ENV_ADMIN_EMAIL,
        passwordHash: hash,
        passwordSalt: salt,
        role: 'ADMIN',
        createdAt: iso,
        createdAtFa: formatPersianDate(iso),
      });
    }
    next.adminClaimed = true;
  }

  saveStore(next);
  return next;
}

function saveStore(target: ServerStore = store): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

function publicUser(u: StoredUser) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    createdAt: u.createdAt,
    createdAtFa: u.createdAtFa,
  };
}

function issueSession(userId: string, rememberMe: boolean): string {
  const token = crypto.randomBytes(32).toString('hex');
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  store.sessions = store.sessions.filter((s) => s.expiresAt > Date.now());
  store.sessions.push({
    tokenHash: hashToken(token),
    userId,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  });
  saveStore();
  return token;
}

function isAdminSetupRequired(): boolean {
  if (ENV_ADMIN_PASSWORD.length >= 8) return false;
  if (store.adminClaimed) return false;
  return !store.users.some((u) => u.role === 'ADMIN');
}

// Lightweight per-IP sliding window rate limiter for auth endpoints
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxHits) {
      res.status(429).json({
        error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
      });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

function extractBearer(req: Request): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'برای انجام این عملیات ابتدا وارد حساب کاربری شوید.' });
    return;
  }
  const hashed = hashToken(token);
  const session = store.sessions.find((s) => s.tokenHash === hashed && s.expiresAt > Date.now());
  if (!session) {
    res.status(401).json({ error: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.' });
    return;
  }
  const user = store.users.find((u) => u.id === session.userId);
  if (!user) {
    res.status(401).json({ error: 'حساب کاربری یافت نشد.' });
    return;
  }
  req.user = user;
  req.rawToken = token;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'ADMIN') {
      res.status(403).json({ error: 'شما دسترسی مدیر برای این بخش را ندارید.' });
      return;
    }
    next();
  });
}

async function resolveOptionalActor(req: AuthedRequest): Promise<VerifiedActor | null> {
  const token = extractBearer(req);
  if (token) {
    const hashed = hashToken(token);
    const session = store.sessions.find((s) => s.tokenHash === hashed && s.expiresAt > Date.now());
    if (session) {
      const user = store.users.find((u) => u.id === session.userId);
      if (user) {
        req.user = user;
        req.rawToken = token;
        return {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          provider: 'api',
        };
      }
    }
  }
  const appwriteActor = await verifyAppwriteJwt(req);
  if (appwriteActor) {
    req.actor = appwriteActor;
    return appwriteActor;
  }
  return null;
}

function requireStoreAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  void resolveOptionalActor(req)
    .then((actor) => {
      if (!actor) {
        res.status(401).json({ error: 'برای انجام این عملیات ابتدا وارد حساب کاربری KOMA شوید.' });
        return;
      }
      req.actor = actor;
      next();
    })
    .catch(() => {
      res.status(401).json({ error: 'خطا در بررسی نشست کاربری.' });
    });
}

function requireStoreAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireStoreAuth(req, res, () => {
    if (!req.actor || req.actor.role !== 'ADMIN') {
      res.status(403).json({ error: 'شما دسترسی مدیر برای مدیریت فروشگاه را ندارید.' });
      return;
    }
    next();
  });
}

function sortReleases(list: ReleaseRecord[]): ReleaseRecord[] {
  return [...list].sort((a, b) => {
    if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
    return b.releaseDate.localeCompare(a.releaseDate);
  });
}

function sortNews(list: NewsRecord[]): NewsRecord[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.date.localeCompare(a.date);
  });
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
const globalJsonParser = express.json({ limit: '256kb' });
app.use((req, res, next) => {
  if (req.path === '/api/admin/store/upload') {
    next();
    return;
  }
  globalJsonParser(req, res, next);
});

// Security headers & strict allowlisted CORS
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  const origin = req.headers.origin;
  if (origin) {
    const clean = origin.replace(/\/+$/, '');
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const sameOrigin = host && (clean === `https://${host}` || clean === `http://${host}`);
    if (sameOrigin || ALLOWED_ORIGINS.has(clean)) {
      res.setHeader('Access-Control-Allow-Origin', clean);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Appwrite-JWT');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// --- Health ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'koma-launcher-api', version: '1.0.0' });
});

// --- Public Auth & Admin Bootstrap ---
app.get('/api/auth/admin-setup-status', (_req, res) => {
  res.json({ setupRequired: isAdminSetupRequired() });
});

app.post('/api/auth/setup-admin', rateLimit(10, 10 * 60 * 1000), (req, res) => {
  if (!isAdminSetupRequired()) {
    res.status(409).json({ error: 'حساب مدیر قبلاً پیکربندی شده است.' });
    return;
  }
  const username = sanitizeText(req.body?.username, 32);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!isValidUsername(username)) {
    res.status(400).json({ error: 'نام کاربری باید بین ۳ تا ۳۲ کاراکتر معتبر باشد.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'ایمیل واردشده معتبر نیست.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'رمز عبور مدیر باید حداقل ۸ کاراکتر باشد.' });
    return;
  }
  const { hash, salt } = hashPassword(password);
  const iso = todayIso();
  const adminUser: StoredUser = {
    id: `usr-${crypto.randomUUID()}`,
    username,
    email,
    passwordHash: hash,
    passwordSalt: salt,
    role: 'ADMIN',
    createdAt: iso,
    createdAtFa: formatPersianDate(iso),
  };
  store.users.push(adminUser);
  store.adminClaimed = true;
  saveStore();
  const token = issueSession(adminUser.id, false);
  res.status(201).json({ token, user: publicUser(adminUser), message: 'حساب مدیر با موفقیت ایجاد شد.' });
});

app.post('/api/auth/register', rateLimit(20, 10 * 60 * 1000), (req, res) => {
  const username = sanitizeText(req.body?.username, 32);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : password;

  if (!isValidUsername(username)) {
    res.status(400).json({ error: 'نام کاربری باید بین ۳ تا ۳۲ کاراکتر (حروف، عدد، خط تیره یا نقطه) باشد.' });
    return;
  }
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'نشانی ایمیل معتبر نیست.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'رمز عبور باید بین ۸ تا ۱۲۸ کاراکتر باشد.' });
    return;
  }
  if (password !== confirmPassword) {
    res.status(400).json({ error: 'رمز عبور و تکرار آن یکسان نیستند.' });
    return;
  }
  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ error: 'این ایمیل قبلاً ثبت شده است.' });
    return;
  }
  if (store.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    res.status(409).json({ error: 'این نام کاربری قبلاً انتخاب شده است.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const iso = todayIso();
  const user: StoredUser = {
    id: `usr-${crypto.randomUUID()}`,
    username,
    email,
    passwordHash: hash,
    passwordSalt: salt,
    role: 'USER',
    createdAt: iso,
    createdAtFa: formatPersianDate(iso),
  };
  store.users.push(user);
  saveStore();

  const token = issueSession(user.id, Boolean(req.body?.rememberMe));
  res.status(201).json({
    token,
    user: publicUser(user),
    message: 'ثبت‌نام با موفقیت انجام شد.',
  });
});

app.post('/api/auth/login', rateLimit(30, 10 * 60 * 1000), (req, res) => {
  const identifier = sanitizeText(req.body?.identifier || req.body?.email || req.body?.username, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!identifier || !password) {
    res.status(400).json({ error: 'لطفاً ایمیل یا نام کاربری و رمز عبور را وارد کنید.' });
    return;
  }

  const user = store.users.find(
    (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier
  );
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'ایمیل/نام کاربری یا رمز عبور اشتباه است.' });
    return;
  }

  const token = issueSession(user.id, rememberMe);
  res.json({
    token,
    user: publicUser(user),
    message: 'ورود با موفقیت انجام شد.',
  });
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  const token = extractBearer(req);
  if (token) {
    const hashed = hashToken(token);
    store.sessions = store.sessions.filter((s) => s.tokenHash !== hashed);
    saveStore();
  }
  res.json({ ok: true, message: 'با موفقیت از حساب کاربری خارج شدید.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: publicUser(req.user!) });
});

app.post('/api/auth/forgot-password', rateLimit(10, 15 * 60 * 1000), (req, res) => {
  const email = sanitizeText(req.body?.email, 160).toLowerCase();
  if (!isValidEmail(email)) {
    res.status(400).json({ error: 'لطفاً یک ایمیل معتبر وارد کنید.' });
    return;
  }
  // Always return a generic success message to prevent account enumeration
  if (store.users.some((u) => u.email.toLowerCase() === email)) {
    store.resetRequests.push({
      id: `rst-${crypto.randomUUID()}`,
      email,
      createdAt: Date.now(),
    });
    if (store.resetRequests.length > 200) {
      store.resetRequests = store.resetRequests.slice(-200);
    }
    saveStore();
  }
  res.json({
    ok: true,
    message: 'اگر حسابی با این ایمیل ثبت شده باشد، درخواست بازیابی ثبت شد. در حال حاضر ارسال خودکار ایمیل (SMTP) پیکربندی نشده است.',
  });
});

app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const username = sanitizeText(req.body?.username, 32);
  const email = sanitizeText(req.body?.email, 160).toLowerCase();

  if (username && !isValidUsername(username)) {
    res.status(400).json({ error: 'نام کاربری واردشده معتبر نیست.' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'ایمیل واردشده معتبر نیست.' });
    return;
  }
  if (username && username.toLowerCase() !== user.username.toLowerCase()) {
    if (store.users.some((u) => u.id !== user.id && u.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'این نام کاربری قبلاً استفاده شده است.' });
      return;
    }
    user.username = username;
  }
  if (email && email !== user.email.toLowerCase()) {
    if (store.users.some((u) => u.id !== user.id && u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'این ایمیل قبلاً استفاده شده است.' });
      return;
    }
    user.email = email;
  }
  saveStore();
  res.json({ user: publicUser(user), message: 'اطلاعات حساب با موفقیت به‌روزرسانی شد.' });
});

app.put('/api/auth/password', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : newPassword;

  if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
    res.status(400).json({ error: 'رمز عبور فعلی اشتباه است.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.' });
    return;
  }
  if (newPassword !== confirmPassword) {
    res.status(400).json({ error: 'رمز عبور جدید و تکرار آن یکسان نیستند.' });
    return;
  }
  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  saveStore();
  res.json({ ok: true, message: 'رمز عبور با موفقیت تغییر کرد.' });
});

// --- Public Launcher Releases ---
app.get('/api/launcher/releases/latest', (_req, res) => {
  const sorted = sortReleases(store.releases);
  const latest = sorted[0] || null;
  if (!latest) {
    res.status(404).json({ error: 'هنوز هیچ نسخه‌ای منتشر نشده است.' });
    return;
  }
  res.json(latest);
});

app.get('/api/launcher/releases', (_req, res) => {
  res.json(sortReleases(store.releases));
});

// --- Public Launcher Status, Maintenance & Differential Manifest ---
app.get('/api/launcher/status', (_req, res) => {
  const latest = sortReleases(store.releases)[0] || null;
  const m = store.maintenanceState || {
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    minimumVersion: '1.0.0',
  };
  res.json({
    online: true,
    apiVersion: '1.0.0',
    maintenance: Boolean(m.maintenance),
    maintenanceMessage: m.maintenanceMessage || '',
    estimatedReturn: m.estimatedReturn || '',
    latestVersion: latest?.version || '1.0.0',
    minimumVersion: m.minimumVersion || '1.0.0',
    serverTime: new Date().toISOString(),
  });
});

app.get('/api/launcher/maintenance', (_req, res) => {
  const m = store.maintenanceState || {
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    minimumVersion: '1.0.0',
  };
  res.json({
    maintenance: Boolean(m.maintenance),
    maintenanceMessage: m.maintenanceMessage || '',
    estimatedReturn: m.estimatedReturn || '',
    minimumVersion: m.minimumVersion || '1.0.0',
  });
});

app.get('/api/launcher/manifest', (_req, res) => {
  const latest = sortReleases(store.releases)[0] || null;
  const m = store.maintenanceState || {
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    minimumVersion: '1.0.0',
  };
  const fileManifest = readJsonFile<Record<string, unknown> | null>(SEED_MANIFEST_PATH, null);
  if (fileManifest && typeof fileManifest === 'object') {
    res.json({
      ...fileManifest,
      maintenance: Boolean(m.maintenance || fileManifest.maintenance),
      maintenanceMessage: m.maintenance ? m.maintenanceMessage : String(fileManifest.maintenanceMessage || ''),
      estimatedReturn: m.maintenance ? m.estimatedReturn : String(fileManifest.estimatedReturn || ''),
      minimumVersion: m.minimumVersion || String(fileManifest.minimumVersion || '1.0.0'),
    });
    return;
  }
  res.json({
    version: latest?.version || '1.0.0',
    minimumVersion: m.minimumVersion || '1.0.0',
    channel: latest?.channel || 'stable',
    releaseDate: latest?.releaseDate || todayIso(),
    mandatory: Boolean(latest?.mandatory),
    maintenance: Boolean(m.maintenance),
    maintenanceMessage: m.maintenanceMessage || '',
    estimatedReturn: m.estimatedReturn || '',
    releaseNotes: latest?.changelog || [],
    fullInstallerUrl: latest?.downloadUrl || '',
    fullInstallerSha256: latest?.sha256 || '',
    fullInstallerSize: latest?.fileSizeBytes || 0,
    files: [],
    signature: '',
  });
});

app.put('/api/admin/maintenance', requireAdmin, (req: AuthedRequest, res) => {
  const maintenance = Boolean(req.body?.maintenance);
  const maintenanceMessage = sanitizeText(req.body?.maintenanceMessage, 320);
  const estimatedReturn = sanitizeText(req.body?.estimatedReturn, 80);
  const minVerRaw = sanitizeText(req.body?.minimumVersion, 32);
  const minimumVersion = /^\d+\.\d+\.\d+$/.test(minVerRaw)
    ? minVerRaw
    : (store.maintenanceState?.minimumVersion || '1.0.0');

  store.maintenanceState = {
    maintenance,
    maintenanceMessage,
    estimatedReturn,
    minimumVersion,
  };
  saveStore();
  res.json({ ok: true, maintenanceState: store.maintenanceState });
});

// --- Public News ---
app.get('/api/news', (req, res) => {
  const category = sanitizeText(req.query.category, 40);
  let items = sortNews(store.news);
  if (category && category !== 'همه') {
    items = items.filter((n) => n.category === category);
  }
  res.json(items);
});

app.get('/api/news/:id', (req, res) => {
  const key = sanitizeText(req.params.id, 120);
  const item = store.news.find((n) => n.id === key || n.slug === key);
  if (!item) {
    res.status(404).json({ error: 'خبر موردنظر یافت نشد.' });
    return;
  }
  res.json(item);
});

// --- Admin News CRUD (Server-enforced RBAC) ---
app.post('/api/admin/news', requireAdmin, (req: AuthedRequest, res) => {
  const title = sanitizeText(req.body?.title, 180);
  const category = sanitizeText(req.body?.category, 40) || 'اطلاعیه';
  const summary = sanitizeText(req.body?.summary, 400);
  const imageUrl = safeUrl(req.body?.imageUrl);
  const rawContent = Array.isArray(req.body?.content)
    ? req.body.content
    : typeof req.body?.content === 'string'
      ? req.body.content.split(/\n{2,}/)
      : [];
  const content = rawContent
    .map((p: unknown) => sanitizeText(p, 2000))
    .filter(Boolean)
    .slice(0, 40);

  if (title.length < 3 || !summary || content.length === 0) {
    res.status(400).json({ error: 'عنوان، خلاصه و متن خبر الزامی هستند.' });
    return;
  }

  const date = sanitizeText(req.body?.date, 10) || todayIso();
  const id = `news-${crypto.randomUUID().slice(0, 8)}`;
  const item: NewsRecord = {
    id,
    slug: id,
    title,
    category,
    author: req.user!.username,
    date,
    dateFa: formatPersianDate(date),
    readTime: sanitizeText(req.body?.readTime, 24) || '۲ دقیقه',
    imageUrl,
    summary,
    content,
    pinned: Boolean(req.body?.pinned),
  };
  store.news.unshift(item);
  saveStore();
  res.status(201).json(item);
});

app.put('/api/admin/news/:id', requireAdmin, (req: AuthedRequest, res) => {
  const target = store.news.find((n) => n.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'خبر یافت نشد.' });
    return;
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim().length >= 3) {
    target.title = sanitizeText(req.body.title, 180);
  }
  if (typeof req.body?.category === 'string') {
    target.category = sanitizeText(req.body.category, 40) || target.category;
  }
  if (typeof req.body?.summary === 'string' && req.body.summary.trim()) {
    target.summary = sanitizeText(req.body.summary, 400);
  }
  if (typeof req.body?.imageUrl === 'string') {
    target.imageUrl = safeUrl(req.body.imageUrl);
  }
  if (req.body?.content !== undefined) {
    const arr = Array.isArray(req.body.content)
      ? req.body.content
      : String(req.body.content).split(/\n{2,}/);
    const cleaned = arr.map((p: unknown) => sanitizeText(p, 2000)).filter(Boolean).slice(0, 40);
    if (cleaned.length > 0) target.content = cleaned;
  }
  if (typeof req.body?.pinned === 'boolean') {
    target.pinned = req.body.pinned;
  }
  saveStore();
  res.json(target);
});

app.delete('/api/admin/news/:id', requireAdmin, (req: AuthedRequest, res) => {
  const idx = store.news.findIndex((n) => n.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'خبر یافت نشد.' });
    return;
  }
  store.news.splice(idx, 1);
  saveStore();
  res.json({ ok: true });
});

// --- Admin Releases CRUD (Server-enforced RBAC) ---
app.post('/api/admin/releases', requireAdmin, (req: AuthedRequest, res) => {
  const version = sanitizeText(req.body?.version, 32);
  const downloadUrl = safeUrl(req.body?.downloadUrl);
  const sha256 = sanitizeText(req.body?.sha256, 128);
  const rawChangelog = Array.isArray(req.body?.changelog)
    ? req.body.changelog
    : typeof req.body?.changelog === 'string'
      ? req.body.changelog.split(/\r?\n/)
      : [];
  const changelog = rawChangelog.map((c: unknown) => sanitizeText(c, 400)).filter(Boolean).slice(0, 50);

  if (!/^\d+\.\d+\.\d+([-.][a-zA-Z0-9]+)?$/.test(version)) {
    res.status(400).json({ error: 'فرمت شماره نسخه باید مانند 1.0.1 باشد.' });
    return;
  }
  if (!downloadUrl) {
    res.status(400).json({ error: 'لینک دانلود معتبر (HTTPS) الزامی است.' });
    return;
  }

  const releaseDate = sanitizeText(req.body?.releaseDate, 10) || todayIso();
  const isLatest = req.body?.isLatest !== false;
  if (isLatest) {
    for (const r of store.releases) r.isLatest = false;
  }
  const sizeBytes = Number(req.body?.fileSizeBytes) || 0;
  const rel: ReleaseRecord = {
    id: `rel-${version}-${crypto.randomUUID().slice(0, 4)}`,
    version,
    name: sanitizeText(req.body?.name, 80) || `KOMA Launcher ${version}`,
    channel: req.body?.channel === 'beta' ? 'beta' : 'stable',
    releaseDate,
    releaseDateFa: formatPersianDate(releaseDate),
    fileName: sanitizeText(req.body?.fileName, 120) || 'KOMA-Launcher-Setup.exe',
    fileSizeBytes: Math.max(0, sizeBytes),
    fileSizeLabel:
      sanitizeText(req.body?.fileSizeLabel, 60) ||
      (sizeBytes > 0 ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB` : 'نامشخص'),
    os: sanitizeText(req.body?.os, 60) || 'Windows 10 / 11 (x64)',
    downloadUrl,
    sha256: sha256 || 'PENDING_SHA256',
    mandatory: Boolean(req.body?.mandatory),
    isLatest,
    changelog: changelog.length > 0 ? changelog : ['بهبود پایداری و رفع خطاها'],
  };
  store.releases.unshift(rel);
  saveStore();
  res.status(201).json(rel);
});

app.put('/api/admin/releases/:id', requireAdmin, (req: AuthedRequest, res) => {
  const target = store.releases.find((r) => r.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'نسخه یافت نشد.' });
    return;
  }
  if (typeof req.body?.downloadUrl === 'string') {
    const clean = safeUrl(req.body.downloadUrl);
    if (!clean) {
      res.status(400).json({ error: 'لینک دانلود نامعتبر است.' });
      return;
    }
    target.downloadUrl = clean;
  }
  if (typeof req.body?.sha256 === 'string') target.sha256 = sanitizeText(req.body.sha256, 128);
  if (typeof req.body?.fileSizeLabel === 'string') target.fileSizeLabel = sanitizeText(req.body.fileSizeLabel, 60);
  if (typeof req.body?.mandatory === 'boolean') target.mandatory = req.body.mandatory;
  if (req.body?.changelog !== undefined) {
    const arr = Array.isArray(req.body.changelog)
      ? req.body.changelog
      : String(req.body.changelog).split(/\r?\n/);
    const cleaned = arr.map((c: unknown) => sanitizeText(c, 400)).filter(Boolean).slice(0, 50);
    if (cleaned.length > 0) target.changelog = cleaned;
  }
  if (req.body?.isLatest === true) {
    for (const r of store.releases) r.isLatest = false;
    target.isLatest = true;
  }
  saveStore();
  res.json(target);
});

app.delete('/api/admin/releases/:id', requireAdmin, (req: AuthedRequest, res) => {
  const idx = store.releases.findIndex((r) => r.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'نسخه یافت نشد.' });
    return;
  }
  store.releases.splice(idx, 1);
  if (store.releases.length > 0 && !store.releases.some((r) => r.isLatest)) {
    store.releases[0].isLatest = true;
  }
  saveStore();
  res.json({ ok: true });
});

// --- Admin Users Management (Server-enforced RBAC) ---
app.get('/api/admin/users', requireAdmin, (_req, res) => {
  res.json(store.users.map(publicUser));
});

app.patch('/api/admin/users/:id/role', requireAdmin, (req: AuthedRequest, res) => {
  const role = req.body?.role === 'ADMIN' ? 'ADMIN' : req.body?.role === 'USER' ? 'USER' : null;
  if (!role) {
    res.status(400).json({ error: 'نقش کاربر نامعتبر است.' });
    return;
  }
  const target = store.users.find((u) => u.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'کاربر یافت نشد.' });
    return;
  }
  if (target.id === req.user!.id && role !== 'ADMIN') {
    res.status(400).json({ error: 'نمی‌توانید دسترسی مدیر را از حساب خودتان بردارید.' });
    return;
  }
  target.role = role;
  saveStore();
  res.json({ user: publicUser(target), message: 'نقش کاربر با موفقیت تغییر کرد.' });
});

// =====================================================================
// KOMA STORE, INVENTORY, MINECRAFT OAUTH & LAUNCHER SYNC
// =====================================================================

const VALID_STORE_CATEGORIES = new Set<Exclude<StoreCategoryId, 'all'>>([
  'skins',
  'capes',
  'glasses',
  'hats',
  'back',
  'wings',
  'accessories',
  'other',
]);
const VALID_RARITIES = new Set<StoreRarity>(['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC']);
const VALID_ATTACHMENTS = new Set<StoreProductRecord['attachment']>([
  'head',
  'face',
  'body',
  'back',
  'rightShoulder',
  'leftShoulder',
  'world',
]);
const VALID_MODEL_FORMATS = new Set<StoreProductRecord['modelFormat']>(['procedural', 'glb', 'gltf', 'texture']);
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const SAFE_ASSET_NAME_RE = /^[a-z0-9][a-z0-9_-]{4,80}\.(png|jpg|jpeg|webp|glb|gltf)$/i;
const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_MODEL_UPLOAD_BYTES = 8 * 1024 * 1024;

function normalizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

function getMinecraftAccountForUser(userId: string): MinecraftAccountRecord | null {
  return store.minecraftAccounts.find((a) => a.userId === userId) || null;
}

function isProductOwnedByUser(userId: string, productId: string): boolean {
  return store.cosmeticOwnership.some((o) => o.userId === userId && o.productId === productId);
}

function linkVerifiedMinecraftAccount(
  userId: string,
  identity: {
    minecraftUuid: string;
    minecraftUuidNoDash: string;
    minecraftUsername: string;
    avatarUrl: string;
    xboxGamertag?: string;
    verifiedAt: string;
  }
): { ok: true; account: MinecraftAccountRecord } | { ok: false; status: number; error: string } {
  const normalizedUuid = formatMinecraftUuidDashed(identity.minecraftUuid);
  if (!normalizedUuid || !isValidMinecraftUuid(normalizedUuid)) {
    return { ok: false, status: 400, error: 'فرمت Minecraft UUID نامعتبر است.' };
  }

  // Prevent one Minecraft UUID from being linked to multiple KOMA accounts
  const uuidConflict = store.minecraftAccounts.find(
    (a) => a.minecraftUuid.toLowerCase() === normalizedUuid.toLowerCase() && a.userId !== userId
  );
  if (uuidConflict) {
    return {
      ok: false,
      status: 409,
      error: 'این حساب Minecraft قبلاً به یک حساب KOMA دیگر متصل شده است.',
    };
  }

  const record: MinecraftAccountRecord = {
    userId,
    minecraftUuid: normalizedUuid,
    minecraftUuidNoDash: normalizedUuid.replace(/-/g, ''),
    minecraftUsername: sanitizeText(identity.minecraftUsername, 32),
    avatarUrl: safeUrl(identity.avatarUrl),
    verifiedAt: identity.verifiedAt,
    verificationSource: 'microsoft_oauth',
    xboxGamertag: identity.xboxGamertag ? sanitizeText(identity.xboxGamertag, 40) : undefined,
  };

  const existingIdx = store.minecraftAccounts.findIndex((a) => a.userId === userId);
  if (existingIdx >= 0) {
    store.minecraftAccounts[existingIdx] = record;
  } else {
    store.minecraftAccounts.push(record);
  }
  saveStore();
  return { ok: true, account: record };
}

function buildPublicProduct(
  product: StoreProductRecord,
  userId?: string | null
) {
  const ownership = userId
    ? store.cosmeticOwnership.find((o) => o.userId === userId && o.productId === product.id) || null
    : null;
  return {
    ...product,
    price: 0,
    priceCents: 0,
    isFree: true,
    owned: Boolean(ownership),
    equipped: Boolean(ownership?.equipped),
    claimedAt: ownership?.claimedAt || null,
  };
}

// --- Microsoft OAuth 2.0 Callback Routes (MUST be registered before Vite/static fallbacks) ---
const handleMicrosoftOAuthCallback = async (req: Request, res: Response) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const stateParam = typeof req.query.state === 'string' ? req.query.state : '';
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrorDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const fallbackOrigin = getAppBaseUrl() || '*';

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (oauthError) {
    res
      .status(200)
      .send(
        renderOAuthCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: oauthErrorDesc || 'ورود با مایکروسافت لغو شد.' },
          fallbackOrigin
        )
      );
    return;
  }

  const stateResult = consumeOAuthState(req, res, stateParam, true);
  if (!stateResult.ok) {
    res.status(200).send(renderOAuthCallbackHtml({ type: 'OAUTH_AUTH_ERROR', error: stateResult.error }, fallbackOrigin));
    return;
  }

  const targetOrigin = stateResult.state.targetOrigin || fallbackOrigin;
  if (!code) {
    res
      .status(200)
      .send(renderOAuthCallbackHtml({ type: 'OAUTH_AUTH_ERROR', error: 'کد تأیید مایکروسافت دریافت نشد.' }, targetOrigin));
    return;
  }

  try {
    const verification = await exchangeMicrosoftCodeForMinecraftProfile(code);
    if (!verification.ok) {
      res
        .status(200)
        .send(renderOAuthCallbackHtml({ type: 'OAUTH_AUTH_ERROR', error: verification.error }, targetOrigin));
      return;
    }

    const linkResult = linkVerifiedMinecraftAccount(stateResult.state.userId, verification.identity);
    if (!linkResult.ok) {
      res
        .status(200)
        .send(renderOAuthCallbackHtml({ type: 'OAUTH_AUTH_ERROR', error: linkResult.error }, targetOrigin));
      return;
    }

    res.status(200).send(
      renderOAuthCallbackHtml(
        {
          type: 'OAUTH_AUTH_SUCCESS',
          minecraftUsername: linkResult.account.minecraftUsername,
          minecraftUuid: linkResult.account.minecraftUuid,
        },
        targetOrigin
      )
    );
  } catch {
    res.status(200).send(
      renderOAuthCallbackHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'خطا در برقراری ارتباط با سرویس‌های مایکروسافت/ماینکرفت.' },
        targetOrigin
      )
    );
  }
};

app.get('/auth/callback', handleMicrosoftOAuthCallback);
app.get('/auth/callback/', handleMicrosoftOAuthCallback);

// --- Minecraft Account Connection Endpoints ---
app.get('/api/minecraft/oauth/url', rateLimit(20, 5 * 60 * 1000), requireStoreAuth, (req: AuthedRequest, res) => {
  const result = startMicrosoftOAuth(req, res, { id: req.actor!.id, email: req.actor!.email });
  if (!result.ok || !result.url) {
    res.status(result.status || 503).json({
      configured: isMicrosoftOAuthConfigured(),
      error: result.error || 'امکان شروع اتصال مایکروسافت وجود ندارد.',
      redirectUri: getMicrosoftRedirectUri() || null,
    });
    return;
  }
  res.json({
    configured: true,
    url: result.url,
    redirectUri: getMicrosoftRedirectUri(),
  });
});

app.post('/api/minecraft/oauth/callback', rateLimit(20, 5 * 60 * 1000), requireStoreAuth, async (req: AuthedRequest, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const stateParam = typeof req.body?.state === 'string' ? req.body.state.trim() : '';
  if (!code || !stateParam) {
    res.status(400).json({ error: 'پارامترهای code و state الزامی هستند.' });
    return;
  }

  const stateResult = consumeOAuthState(req, res, stateParam, false);
  if (!stateResult.ok) {
    res.status(400).json({ error: stateResult.error });
    return;
  }
  if (stateResult.state.userId !== req.actor!.id) {
    res.status(403).json({ error: 'این نشست OAuth متعلق به حساب کاربری فعلی نیست.' });
    return;
  }

  const verification = await exchangeMicrosoftCodeForMinecraftProfile(code);
  if (!verification.ok) {
    res.status(400).json({ error: verification.error });
    return;
  }
  const linkResult = linkVerifiedMinecraftAccount(req.actor!.id, verification.identity);
  if (!linkResult.ok) {
    res.status(linkResult.status).json({ error: linkResult.error });
    return;
  }
  res.json({ connected: true, account: linkResult.account });
});

app.get('/api/minecraft/account', requireStoreAuth, (req: AuthedRequest, res) => {
  const account = getMinecraftAccountForUser(req.actor!.id);
  res.json({
    connected: Boolean(account),
    verified: Boolean(account),
    oauthConfigured: isMicrosoftOAuthConfigured(),
    redirectUri: getMicrosoftRedirectUri() || null,
    account: account
      ? {
          minecraftUsername: account.minecraftUsername,
          minecraftUuid: account.minecraftUuid,
          avatarUrl: account.avatarUrl,
          verifiedAt: account.verifiedAt,
          verificationSource: account.verificationSource,
        }
      : null,
  });
});

app.get('/api/minecraft/link/status', requireStoreAuth, (req: AuthedRequest, res) => {
  const account = getMinecraftAccountForUser(req.actor!.id);
  res.json({
    connected: Boolean(account),
    verified: Boolean(account),
    oauthConfigured: isMicrosoftOAuthConfigured(),
    minecraftUsername: account?.minecraftUsername || null,
    minecraftUuid: account?.minecraftUuid || null,
    verifiedAt: account?.verifiedAt || null,
  });
});

// Explicitly refuse unverified username/UUID linking attempts
app.post('/api/minecraft/link', rateLimit(15, 5 * 60 * 1000), requireStoreAuth, (_req, res) => {
  res.status(403).json({
    error:
      'اتصال حساب ماینکرفت صرفاً از طریق احراز هویت رسمی Microsoft OAuth انجام می‌شود. نام کاربری یا UUID بدون تأیید پذیرفته نمی‌شود.',
    useOAuthUrl: '/api/minecraft/oauth/url',
    oauthConfigured: isMicrosoftOAuthConfigured(),
  });
});

app.post('/api/minecraft/unlink', rateLimit(15, 5 * 60 * 1000), requireStoreAuth, (req: AuthedRequest, res) => {
  const before = store.minecraftAccounts.length;
  store.minecraftAccounts = store.minecraftAccounts.filter((a) => a.userId !== req.actor!.id);
  if (store.minecraftAccounts.length !== before) {
    saveStore();
  }
  res.json({ ok: true, connected: false, message: 'اتصال حساب Minecraft با موفقیت قطع شد.' });
});

// --- Store Public Catalog ---
app.get('/api/store/categories', (_req, res) => {
  const counts: Record<string, number> = { all: 0 };
  for (const p of store.storeProducts) {
    if (!p.enabled) continue;
    counts.all = (counts.all || 0) + 1;
    counts[p.category] = (counts[p.category] || 0) + 1;
  }
  res.json(
    STORE_CATEGORIES.map((c) => ({
      ...c,
      count: counts[c.id] || 0,
    }))
  );
});

app.get('/api/store/products', async (req: AuthedRequest, res) => {
  const actor = await resolveOptionalActor(req);
  const category = sanitizeText(req.query.category, 32).toLowerCase();
  const rarity = sanitizeText(req.query.rarity, 20).toUpperCase();
  const search = sanitizeText(req.query.search, 80).toLowerCase();
  const sort = sanitizeText(req.query.sort, 32).toLowerCase();

  let items = store.storeProducts.filter((p) => p.enabled);

  if (category && category !== 'all') {
    items = items.filter((p) => p.category === category);
  }
  if (rarity && VALID_RARITIES.has(rarity as StoreRarity)) {
    items = items.filter((p) => p.rarity === rarity);
  }
  if (search) {
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.description.toLowerCase().includes(search) ||
        p.category.toLowerCase().includes(search) ||
        p.tags.some((t) => t.toLowerCase().includes(search))
    );
  }

  const rarityRank: Record<StoreRarity, number> = {
    COMMON: 1,
    RARE: 2,
    EPIC: 3,
    LEGENDARY: 4,
    MYTHIC: 5,
  };

  items = [...items].sort((a, b) => {
    switch (sort) {
      case 'popular':
        if (b.claimCount !== a.claimCount) return b.claimCount - a.claimCount;
        return Number(b.featured) - Number(a.featured);
      case 'newest':
        return b.createdAt.localeCompare(a.createdAt);
      case 'rarity':
        return (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0);
      case 'name':
        return a.name.localeCompare(b.name);
      case 'featured':
      default:
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return (rarityRank[b.rarity] || 0) - (rarityRank[a.rarity] || 0);
    }
  });

  res.json(items.map((p) => buildPublicProduct(p, actor?.id || null)));
});

app.get('/api/store/products/:id', async (req: AuthedRequest, res) => {
  const actor = await resolveOptionalActor(req);
  const key = sanitizeText(req.params.id, 120);
  const product = store.storeProducts.find((p) => (p.id === key || p.slug === key) && (p.enabled || actor?.role === 'ADMIN'));
  if (!product) {
    res.status(404).json({ error: 'محصول موردنظر در فروشگاه یافت نشد.' });
    return;
  }
  res.json(buildPublicProduct(product, actor?.id || null));
});

// --- Store Claiming System (Free $0, Server-Verified, Duplicate-Protected) ---
app.post('/api/store/products/:id/claim', rateLimit(30, 5 * 60 * 1000), requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const productId = sanitizeText(req.params.id, 120);
  const product = store.storeProducts.find((p) => p.id === productId || p.slug === productId);
  if (!product || !product.enabled) {
    res.status(404).json({ error: 'این محصول در حال حاضر در دسترس نیست.' });
    return;
  }

  const mcAccount = getMinecraftAccountForUser(actor.id);
  if (!mcAccount) {
    res.status(403).json({
      code: 'MINECRAFT_NOT_CONNECTED',
      error: 'برای دریافت آیتم‌های رایگان، ابتدا حساب رسمی Minecraft Java خود را متصل و تأیید کنید.',
    });
    return;
  }

  if (isProductOwnedByUser(actor.id, product.id)) {
    const existing = store.cosmeticOwnership.find((o) => o.userId === actor.id && o.productId === product.id);
    res.status(409).json({
      code: 'ALREADY_OWNED',
      error: 'شما قبلاً این آیتم را دریافت کرده‌اید.',
      ownership: existing,
    });
    return;
  }

  // Enforce $0 free release server-side (ready for future pricing checks)
  const pricePaid = 0;
  const now = new Date().toISOString();
  const ownership: CosmeticOwnershipRecord = {
    id: `own-${crypto.randomUUID()}`,
    userId: actor.id,
    minecraftUuid: mcAccount.minecraftUuid,
    productId: product.id,
    claimedAt: now,
    pricePaid,
    status: 'OWNED',
    equipped: false,
    equippedSlot: mapStoreCategoryToClothesSlot(product.category),
  };

  store.cosmeticOwnership.push(ownership);
  store.claimHistory.push({
    id: `clm-${crypto.randomUUID()}`,
    userId: actor.id,
    minecraftUuid: mcAccount.minecraftUuid,
    productId: product.id,
    productName: product.name,
    pricePaid,
    currency: 'USD',
    claimedAt: now,
  });
  product.claimCount = (product.claimCount || 0) + 1;
  product.updatedAt = now;
  saveStore();

  res.status(201).json({
    ok: true,
    message: `${product.name} با موفقیت به انبار شما و KOMA Launcher اضافه شد!`,
    ownership,
    product: buildPublicProduct(product, actor.id),
  });
});

// --- User Inventory & Server-Verified Equipping ---
app.get('/api/store/inventory', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const mcAccount = getMinecraftAccountForUser(actor.id);
  const ownerships = store.cosmeticOwnership
    .filter((o) => o.userId === actor.id)
    .sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));

  const items = ownerships
    .map((o) => {
      const product = store.storeProducts.find((p) => p.id === o.productId);
      if (!product) return null;
      return {
        ownershipId: o.id,
        productId: product.id,
        name: product.name,
        category: product.category,
        clothesSlot: mapStoreCategoryToClothesSlot(product.category),
        rarity: product.rarity,
        description: product.description,
        imageUrl: product.imageUrl,
        modelUrl: product.modelUrl,
        modelFormat: product.modelFormat,
        geometryKey: product.geometryKey,
        attachment: product.attachment,
        primaryColor: product.primaryColor,
        secondaryColor: product.secondaryColor,
        accentColor: product.accentColor,
        animated: product.animated,
        claimedAt: o.claimedAt,
        ownershipStatus: o.status,
        equipped: Boolean(o.equipped),
        equippedAt: o.equippedAt || null,
        minecraftUuid: o.minecraftUuid,
      };
    })
    .filter(Boolean);

  res.json({
    minecraftConnected: Boolean(mcAccount),
    minecraftUuid: mcAccount?.minecraftUuid || null,
    minecraftUsername: mcAccount?.minecraftUsername || null,
    totalOwned: items.length,
    items,
  });
});

app.post('/api/store/inventory/:productId/equip', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const productId = sanitizeText(req.params.productId, 120);
  const ownership = store.cosmeticOwnership.find((o) => o.userId === actor.id && o.productId === productId);
  if (!ownership) {
    res.status(403).json({ error: 'فقط می‌توانید آیتم‌هایی را که مالک آن‌ها هستید فعال کنید.' });
    return;
  }
  const product = store.storeProducts.find((p) => p.id === productId);
  if (!product) {
    res.status(404).json({ error: 'آیتم یافت نشد.' });
    return;
  }

  const slot = mapStoreCategoryToClothesSlot(product.category);
  // Unequip any other owned item in the same Clothes slot to prevent overlap
  for (const o of store.cosmeticOwnership) {
    if (o.userId !== actor.id) continue;
    const otherProduct = store.storeProducts.find((p) => p.id === o.productId);
    if (!otherProduct) continue;
    if (mapStoreCategoryToClothesSlot(otherProduct.category) === slot) {
      o.equipped = o.productId === productId;
      o.equippedSlot = slot;
      if (o.equipped) o.equippedAt = new Date().toISOString();
    }
  }
  saveStore();
  res.json({ ok: true, productId, slot, equipped: true });
});

app.post('/api/store/inventory/:productId/unequip', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const productId = sanitizeText(req.params.productId, 120);
  const ownership = store.cosmeticOwnership.find((o) => o.userId === actor.id && o.productId === productId);
  if (!ownership) {
    res.status(403).json({ error: 'این آیتم در انبار شما نیست.' });
    return;
  }
  ownership.equipped = false;
  saveStore();
  res.json({ ok: true, productId, equipped: false });
});

// --- Confined Store Asset Serving (Images & GLB/GLTF models) ---
app.get('/api/store/assets/:filename', (req, res) => {
  const rawName = String(req.params.filename || '');
  if (!SAFE_ASSET_NAME_RE.test(rawName)) {
    res.status(400).json({ error: 'نام فایل نامعتبر است.' });
    return;
  }
  const baseDir = path.resolve(STORE_ASSETS_DIR) + path.sep;
  const resolved = path.resolve(STORE_ASSETS_DIR, rawName);
  if (!resolved.startsWith(baseDir) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'فایل یافت نشد.' });
    return;
  }

  const ext = path.extname(rawName).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// --- KOMA Launcher & Forge 1.8.9 Authoritative Cosmetics Sync ---
app.get('/api/launcher/inventory', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const mcAccount = getMinecraftAccountForUser(actor.id);
  const ownerships = store.cosmeticOwnership.filter((o) => o.userId === actor.id);
  const ownedIds = ownerships.map((o) => o.productId);
  const equippedMap: Record<string, unknown> = {};
  for (const o of ownerships) {
    if (!o.equipped) continue;
    const p = store.storeProducts.find((item) => item.id === o.productId);
    if (!p) continue;
    const slot = mapStoreCategoryToClothesSlot(p.category);
    equippedMap[slot] = {
      productId: p.id,
      name: p.name,
      category: p.category,
      geometryKey: p.geometryKey,
      modelUrl: p.modelUrl,
      modelFormat: p.modelFormat,
      attachment: p.attachment,
      primaryColor: p.primaryColor,
      secondaryColor: p.secondaryColor,
      accentColor: p.accentColor,
      animated: p.animated,
    };
  }
  res.json({
    source: 'koma-server-authoritative',
    minecraftConnected: Boolean(mcAccount),
    minecraftUuid: mcAccount?.minecraftUuid || null,
    minecraftUsername: mcAccount?.minecraftUsername || null,
    ownedProductIds: ownedIds,
    equipped: equippedMap,
    updatedAt: new Date().toISOString(),
  });
});

app.get('/api/launcher/cosmetics/:uuid', (req, res) => {
  const formatted = formatMinecraftUuidDashed(String(req.params.uuid || ''));
  if (!formatted) {
    res.status(400).json({ error: 'Invalid Minecraft UUID.' });
    return;
  }
  const mcAccount = store.minecraftAccounts.find(
    (a) => a.minecraftUuid.toLowerCase() === formatted.toLowerCase()
  );
  if (!mcAccount) {
    res.json({
      verified: false,
      playerUuid: formatted,
      username: null,
      ownedProductIds: [],
      equipped: {},
    });
    return;
  }
  const ownerships = store.cosmeticOwnership.filter((o) => o.userId === mcAccount.userId);
  const equipped: Record<string, unknown> = {};
  for (const o of ownerships) {
    if (!o.equipped) continue;
    const p = store.storeProducts.find((item) => item.id === o.productId && item.enabled);
    if (!p) continue;
    const slot = mapStoreCategoryToClothesSlot(p.category);
    equipped[slot] = {
      itemId: p.id,
      name: p.name,
      category: p.category,
      geometryKey: p.geometryKey,
      modelUrl: p.modelUrl,
      modelFormat: p.modelFormat,
      attachment: p.attachment,
      primaryColor: p.primaryColor,
      secondaryColor: p.secondaryColor,
      accentColor: p.accentColor,
      animated: p.animated,
    };
  }
  res.json({
    verified: true,
    playerUuid: mcAccount.minecraftUuid,
    username: mcAccount.minecraftUsername,
    ownedProductIds: ownerships.map((o) => o.productId),
    equipped,
    updatedAt: new Date().toISOString(),
  });
});

// --- Admin Store Product Management (Server-enforced RBAC) ---
app.get('/api/admin/store/stats', requireStoreAdmin, (_req, res) => {
  const totalProducts = store.storeProducts.length;
  const enabledProducts = store.storeProducts.filter((p) => p.enabled).length;
  const totalClaims = store.claimHistory.length;
  const linkedAccounts = store.minecraftAccounts.length;
  const uniqueOwners = new Set(store.cosmeticOwnership.map((o) => o.userId)).size;
  res.json({
    totalProducts,
    enabledProducts,
    disabledProducts: totalProducts - enabledProducts,
    totalClaims,
    linkedAccounts,
    uniqueOwners,
  });
});

app.get('/api/admin/store/products', requireStoreAdmin, (_req, res) => {
  const sorted = [...store.storeProducts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json(sorted);
});

app.post('/api/admin/store/upload', rateLimit(30, 5 * 60 * 1000), express.json({ limit: '14mb' }), requireStoreAdmin, (req: AuthedRequest, res) => {
  const fileName = sanitizeText(req.body?.fileName, 120);
  const contentType = sanitizeText(req.body?.contentType, 80).toLowerCase();
  const dataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';

  if (!fileName || !dataBase64) {
    res.status(400).json({ error: 'نام فایل و محتوای فایل الزامی هستند.' });
    return;
  }

  const ext = path.extname(fileName).toLowerCase();
  const allowedExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.glb', '.gltf']);
  if (!allowedExts.has(ext)) {
    res.status(400).json({ error: 'فرمت مجاز نیست. فقط PNG, JPG, WEBP, GLB و GLTF پشتیبانی می‌شوند.' });
    return;
  }

  const cleanedBase64 = dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanedBase64, 'base64');
  const isModel = ext === '.glb' || ext === '.gltf';
  const maxBytes = isModel ? MAX_MODEL_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    res.status(400).json({
      error: isModel
        ? 'حجم فایل سه‌بعدی نباید بیشتر از ۸ مگابایت باشد.'
        : 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.',
    });
    return;
  }

  // Magic-byte validation to reject spoofed file extensions
  if (ext === '.png') {
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    if (!isPng) {
      res.status(400).json({ error: 'فایل PNG نامعتبر است.' });
      return;
    }
  } else if (ext === '.jpg' || ext === '.jpeg') {
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (!isJpg) {
      res.status(400).json({ error: 'فایل JPG نامعتبر است.' });
      return;
    }
  } else if (ext === '.webp') {
    const isWebp =
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';
    if (!isWebp) {
      res.status(400).json({ error: 'فایل WEBP نامعتبر است.' });
      return;
    }
  } else if (ext === '.glb') {
    const isGlb = buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'glTF';
    if (!isGlb) {
      res.status(400).json({ error: 'فایل GLB نامعتبر است (هدر باینری glTF یافت نشد).' });
      return;
    }
  } else if (ext === '.gltf') {
    try {
      const parsed = JSON.parse(buffer.toString('utf8')) as { asset?: { version?: string } };
      if (!parsed || typeof parsed !== 'object' || !parsed.asset?.version) {
        res.status(400).json({ error: 'فایل GLTF نامعتبر است (فیلد asset.version یافت نشد).' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'فایل GLTF ساختار JSON معتبر ندارد.' });
      return;
    }
  }

  // Validate content type if provided
  if (contentType && !isModel && !contentType.startsWith('image/')) {
    res.status(400).json({ error: 'نوع فایل تصویر نامعتبر است.' });
    return;
  }

  fs.mkdirSync(STORE_ASSETS_DIR, { recursive: true });
  const storedName = `${isModel ? 'mdl' : 'img'}-${crypto.randomUUID().replace(/-/g, '')}${ext}`;
  const baseDir = path.resolve(STORE_ASSETS_DIR) + path.sep;
  const targetPath = path.resolve(STORE_ASSETS_DIR, storedName);
  if (!targetPath.startsWith(baseDir)) {
    res.status(400).json({ error: 'مسیر ذخیره نامعتبر است.' });
    return;
  }
  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });

  res.status(201).json({
    ok: true,
    fileName: storedName,
    url: `/api/store/assets/${storedName}`,
    kind: isModel ? 'model' : 'image',
    format: ext.slice(1),
    sizeBytes: buffer.length,
  });
});

app.post('/api/admin/store/products', requireStoreAdmin, (req: AuthedRequest, res) => {
  const name = sanitizeText(req.body?.name, 100);
  const category = sanitizeText(req.body?.category, 32).toLowerCase() as Exclude<StoreCategoryId, 'all'>;
  const rarity = (sanitizeText(req.body?.rarity, 20).toUpperCase() || 'RARE') as StoreRarity;
  const description = sanitizeText(req.body?.description, 800);
  const imageUrl = safeUrl(req.body?.imageUrl);
  const modelUrl = safeUrl(req.body?.modelUrl);
  const rawFormat = sanitizeText(req.body?.modelFormat, 20).toLowerCase() as StoreProductRecord['modelFormat'];
  const modelFormat = VALID_MODEL_FORMATS.has(rawFormat)
    ? rawFormat
    : modelUrl.toLowerCase().endsWith('.glb')
      ? 'glb'
      : modelUrl.toLowerCase().endsWith('.gltf')
        ? 'gltf'
        : category === 'skins'
          ? 'texture'
          : 'procedural';
  const rawAttachment = sanitizeText(req.body?.attachment, 24) as StoreProductRecord['attachment'];
  const attachment = VALID_ATTACHMENTS.has(rawAttachment)
    ? rawAttachment
    : category === 'glasses'
      ? 'face'
      : category === 'hats'
        ? 'head'
        : category === 'capes' || category === 'back' || category === 'wings'
          ? 'back'
          : category === 'skins'
            ? 'body'
            : 'rightShoulder';

  if (name.length < 2) {
    res.status(400).json({ error: 'نام محصول باید حداقل ۲ کاراکتر باشد.' });
    return;
  }
  if (!VALID_STORE_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'دسته‌بندی محصول نامعتبر است.' });
    return;
  }
  if (!VALID_RARITIES.has(rarity)) {
    res.status(400).json({ error: 'درجه کمیابی (Rarity) نامعتبر است.' });
    return;
  }

  const slugBase = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const id = `prd-${slugBase || 'item'}-${crypto.randomUUID().slice(0, 6)}`;
  const now = new Date().toISOString();

  const product: StoreProductRecord = {
    id,
    slug: id,
    name,
    category,
    rarity,
    description: description || 'KOMA Store exclusive free cosmetic item.',
    imageUrl,
    galleryImages: Array.isArray(req.body?.galleryImages)
      ? req.body.galleryImages.map(safeUrl).filter(Boolean).slice(0, 8)
      : imageUrl
        ? [imageUrl]
        : [],
    modelUrl,
    modelFormat,
    geometryKey: sanitizeText(req.body?.geometryKey, 48) || (modelUrl ? 'custom_glb' : category === 'skins' ? 'skin_preset' : 'other_crystal'),
    attachment,
    primaryColor: normalizeHex(req.body?.primaryColor, '#7C3AED'),
    secondaryColor: normalizeHex(req.body?.secondaryColor, '#1E1B2E'),
    accentColor: normalizeHex(req.body?.accentColor, '#E879F9'),
    animated: Boolean(req.body?.animated),
    compatibility: Array.isArray(req.body?.compatibility)
      ? req.body.compatibility.map((x: unknown) => sanitizeText(x, 60)).filter(Boolean).slice(0, 8)
      : ['KOMA Launcher', 'Forge 1.8.9 Mod', 'Java Edition (Classic & Slim)'],
    price: 0,
    priceCents: 0,
    currency: 'USD',
    isFree: true,
    enabled: req.body?.enabled !== false,
    featured: Boolean(req.body?.featured),
    claimCount: 0,
    createdAt: now,
    updatedAt: now,
    tags: Array.isArray(req.body?.tags)
      ? req.body.tags.map((t: unknown) => sanitizeText(t, 24).toLowerCase()).filter(Boolean).slice(0, 12)
      : [category, rarity.toLowerCase()],
  };

  store.storeProducts.unshift(product);
  saveStore();
  res.status(201).json(product);
});

app.put('/api/admin/store/products/:id', requireStoreAdmin, (req: AuthedRequest, res) => {
  const target = store.storeProducts.find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'محصول یافت نشد.' });
    return;
  }
  if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) {
    target.name = sanitizeText(req.body.name, 100);
  }
  if (typeof req.body?.category === 'string' && VALID_STORE_CATEGORIES.has(req.body.category as Exclude<StoreCategoryId, 'all'>)) {
    target.category = req.body.category as Exclude<StoreCategoryId, 'all'>;
  }
  if (typeof req.body?.rarity === 'string' && VALID_RARITIES.has(req.body.rarity.toUpperCase() as StoreRarity)) {
    target.rarity = req.body.rarity.toUpperCase() as StoreRarity;
  }
  if (typeof req.body?.description === 'string') {
    target.description = sanitizeText(req.body.description, 800);
  }
  if (typeof req.body?.imageUrl === 'string') {
    target.imageUrl = safeUrl(req.body.imageUrl);
  }
  if (typeof req.body?.modelUrl === 'string') {
    target.modelUrl = safeUrl(req.body.modelUrl);
  }
  if (typeof req.body?.modelFormat === 'string' && VALID_MODEL_FORMATS.has(req.body.modelFormat as StoreProductRecord['modelFormat'])) {
    target.modelFormat = req.body.modelFormat as StoreProductRecord['modelFormat'];
  }
  if (typeof req.body?.geometryKey === 'string' && req.body.geometryKey.trim()) {
    target.geometryKey = sanitizeText(req.body.geometryKey, 48);
  }
  if (typeof req.body?.attachment === 'string' && VALID_ATTACHMENTS.has(req.body.attachment as StoreProductRecord['attachment'])) {
    target.attachment = req.body.attachment as StoreProductRecord['attachment'];
  }
  if (typeof req.body?.primaryColor === 'string') target.primaryColor = normalizeHex(req.body.primaryColor, target.primaryColor);
  if (typeof req.body?.secondaryColor === 'string') target.secondaryColor = normalizeHex(req.body.secondaryColor, target.secondaryColor);
  if (typeof req.body?.accentColor === 'string') target.accentColor = normalizeHex(req.body.accentColor, target.accentColor);
  if (typeof req.body?.animated === 'boolean') target.animated = req.body.animated;
  if (typeof req.body?.enabled === 'boolean') target.enabled = req.body.enabled;
  if (typeof req.body?.featured === 'boolean') target.featured = req.body.featured;
  if (Array.isArray(req.body?.tags)) {
    target.tags = req.body.tags.map((t: unknown) => sanitizeText(t, 24).toLowerCase()).filter(Boolean).slice(0, 12);
  }
  // Keep free release invariant server-side
  target.price = 0;
  target.priceCents = 0;
  target.isFree = true;
  target.updatedAt = new Date().toISOString();
  saveStore();
  res.json(target);
});

app.patch('/api/admin/store/products/:id/status', requireStoreAdmin, (req: AuthedRequest, res) => {
  const target = store.storeProducts.find((p) => p.id === req.params.id);
  if (!target) {
    res.status(404).json({ error: 'محصول یافت نشد.' });
    return;
  }
  if (typeof req.body?.enabled !== 'boolean') {
    res.status(400).json({ error: 'مقدار enabled الزامی است.' });
    return;
  }
  target.enabled = req.body.enabled;
  target.updatedAt = new Date().toISOString();
  saveStore();
  res.json(target);
});

app.delete('/api/admin/store/products/:id', requireStoreAdmin, (req: AuthedRequest, res) => {
  const idx = store.storeProducts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'محصول یافت نشد.' });
    return;
  }
  store.storeProducts.splice(idx, 1);
  saveStore();
  res.json({ ok: true });
});

// --- Frontend Serving (Vite dev middleware or built dist/) ---
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'مسیر API یافت نشد.' });
        return;
      }
      if (req.path.startsWith('/launcher')) {
        res.sendFile(path.join(distDir, 'launcher.html'));
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KOMA Launcher server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KOMA Launcher server:', err);
  process.exit(1);
});
