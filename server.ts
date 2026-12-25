import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSeedStoreProducts,
  formatMinecraftUuidDashed,
  mapStoreCategoryToClothesSlot,
  STORE_CATEGORIES,
  type ClaimHistoryRecord,
  type CoinTransactionRecord,
  type CoinTransactionType,
  type CoinWalletRecord,
  type CosmeticOwnershipRecord,
  type EconomySettingsRecord,
  type ReferralCodeRecord,
  type ReferralRecord,
  type ReferralRewardRecord,
  type StoreCategoryId,
  type StoreProductRecord,
  type StoreRarity,
} from './server/storeSchema.ts';
import { verifyAppwriteJwt, type VerifiedActor } from './server/appwriteVerify.ts';
import { scanCosmeticsPack } from './scripts/scan-cosmetics-pack.mjs';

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
  cosmeticOwnership: CosmeticOwnershipRecord[];
  claimHistory: ClaimHistoryRecord[];
  profileVersions: Record<string, number>;
  coinWallets: CoinWalletRecord[];
  referralCodes: ReferralCodeRecord[];
  referrals: ReferralRecord[];
  referralRewards: ReferralRewardRecord[];
  coinTransactions: CoinTransactionRecord[];
  economySettings: EconomySettingsRecord;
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
    cosmeticOwnership: Array.isArray(loaded.cosmeticOwnership) ? loaded.cosmeticOwnership : [],
    claimHistory: Array.isArray(loaded.claimHistory) ? loaded.claimHistory : [],
    profileVersions:
      loaded.profileVersions && typeof loaded.profileVersions === 'object' ? loaded.profileVersions : {},
    coinWallets: Array.isArray(loaded.coinWallets) ? loaded.coinWallets : [],
    referralCodes: Array.isArray(loaded.referralCodes) ? loaded.referralCodes : [],
    referrals: Array.isArray(loaded.referrals) ? loaded.referrals : [],
    referralRewards: Array.isArray(loaded.referralRewards) ? loaded.referralRewards : [],
    coinTransactions: Array.isArray(loaded.coinTransactions) ? loaded.coinTransactions : [],
    economySettings: loaded.economySettings && typeof loaded.economySettings === 'object'
      ? {
          id: 'default',
          referralEnabled: loaded.economySettings.referralEnabled !== false,
          inviterReward: Math.max(0, Math.min(100000, Math.floor(Number(loaded.economySettings.inviterReward ?? 50)))),
          inviteeReward: Math.max(0, Math.min(100000, Math.floor(Number(loaded.economySettings.inviteeReward ?? 25)))),
          maxReferralsPerIpPerDay: Math.max(1, Math.min(100, Math.floor(Number(loaded.economySettings.maxReferralsPerIpPerDay ?? 5)))),
          requireManualReviewOnFlag: loaded.economySettings.requireManualReviewOnFlag !== false,
          updatedAt: loaded.economySettings.updatedAt || new Date().toISOString(),
          updatedBy: loaded.economySettings.updatedBy,
        }
      : {
          id: 'default',
          referralEnabled: true,
          inviterReward: 50,
          inviteeReward: 25,
          maxReferralsPerIpPerDay: 5,
          requireManualReviewOnFlag: true,
          updatedAt: new Date().toISOString(),
        },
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
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,Authorization,X-Appwrite-JWT,X-Koma-Game-Session'
      );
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
// KOMA STORE, INVENTORY, GAME SESSION TICKETS & MULTIPLAYER SYNC
// KOMA Account is the SOLE central identity (no Microsoft/Xbox OAuth).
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
const VALID_MODEL_FORMATS = new Set<StoreProductRecord['modelFormat']>(['procedural', 'glb', 'gltf', 'mcjson', 'texture']);
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const SAFE_ASSET_NAME_RE = /^[a-z0-9][a-z0-9_-]{4,80}\.(png|jpg|jpeg|webp|glb|gltf|json)$/i;
const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_MODEL_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_MCJSON_UPLOAD_BYTES = 2 * 1024 * 1024;
const MODEL_TEXTURE_SLOTS = ['primary', 'secondary', 'metal', 'glow', 'lens'] as const;

function sanitizeModelTextures(raw: unknown): StoreProductRecord['modelTextures'] | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const out: Partial<Record<'primary' | 'secondary' | 'metal' | 'glow' | 'lens', string>> = {};
  let hasAny = false;
  for (const key of MODEL_TEXTURE_SLOTS) {
    const clean = safeUrl(input[key]);
    if (clean) {
      out[key] = clean;
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function isFiniteTuple3(val: unknown, min: number, max: number): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max)
  );
}

function validateMinecraftJsonModel(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return 'فایل JSON مدل باید یک آبجکت معتبر باشد.';
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.elements) || obj.elements.length === 0) {
    return 'فایل مدل ماینکرفت باید آرایه غیرخالی elements داشته باشد.';
  }
  if (obj.elements.length > 500) {
    return 'تعداد elements در مدل نباید بیشتر از ۵۰۰ عدد باشد.';
  }
  for (let i = 0; i < obj.elements.length; i++) {
    const el = obj.elements[i] as Record<string, unknown> | null;
    if (!el || typeof el !== 'object' || Array.isArray(el)) {
      return `عنصر شماره ${i + 1} در elements نامعتبر است.`;
    }
    if (!isFiniteTuple3(el.from, -128, 128) || !isFiniteTuple3(el.to, -128, 128)) {
      return `مختصات from/to عنصر شماره ${i + 1} باید آرایه عددی سه‌تایی در بازه [-128, 128] باشد.`;
    }
    if (el.rotation !== undefined && el.rotation !== null) {
      const rot = el.rotation as Record<string, unknown>;
      if (typeof rot !== 'object' || Array.isArray(rot)) {
        return `rotation در عنصر شماره ${i + 1} نامعتبر است.`;
      }
      if (rot.axis !== 'x' && rot.axis !== 'y' && rot.axis !== 'z') {
        return `axis در rotation عنصر شماره ${i + 1} باید x، y یا z باشد.`;
      }
      if (typeof rot.angle !== 'number' || !Number.isFinite(rot.angle) || rot.angle < -360 || rot.angle > 360) {
        return `angle در rotation عنصر شماره ${i + 1} نامعتبر است.`;
      }
      if (!isFiniteTuple3(rot.origin, -128, 128)) {
        return `origin در rotation عنصر شماره ${i + 1} نامعتبر است.`;
      }
    }
  }
  return null;
}

// --- Short-Lived Single-Use Game Session Tickets & Active Sessions ---
const GAME_TICKET_TTL_MS = 2 * 60 * 1000; // 120 seconds single-use
const GAME_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours sliding
const MAX_ACTIVE_GAME_SESSIONS = 2000;

interface GameTicketRecord {
  ticketHash: string;
  userId: string;
  username: string;
  playerUuid?: string;
  playerName?: string;
  serverKey?: string;
  createdAt: number;
  expiresAt: number;
}

interface ActiveGameSession {
  sessionId: string;
  tokenHash: string;
  userId: string;
  username: string;
  playerUuid: string;
  playerName: string;
  serverKey: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

const gameTickets = new Map<string, GameTicketRecord>();
const gameSessions = new Map<string, ActiveGameSession>();

function normalizeServerKey(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/[^a-z0-9.:/_-]/g, '').slice(0, 120);
}

function getProfileVersion(userId: string): number {
  if (!store.profileVersions) store.profileVersions = {};
  return store.profileVersions[userId] || 1;
}

function bumpProfileVersion(userId: string): number {
  if (!store.profileVersions) store.profileVersions = {};
  const next = (store.profileVersions[userId] || 1) + 1;
  store.profileVersions[userId] = next;
  return next;
}

function cleanupExpiredGameState(): void {
  const now = Date.now();
  for (const [hash, t] of gameTickets.entries()) {
    if (t.expiresAt <= now) gameTickets.delete(hash);
  }
  for (const [hash, s] of gameSessions.entries()) {
    if (s.expiresAt <= now) gameSessions.delete(hash);
  }
}

setInterval(cleanupExpiredGameState, 60_000).unref();

function extractGameSessionToken(req: Request): string | null {
  const header = req.headers['x-koma-game-session'];
  if (typeof header === 'string' && header.trim()) {
    return header.trim();
  }
  const bearer = extractBearer(req);
  if (bearer && bearer.startsWith('koma_gs_')) {
    return bearer;
  }
  return null;
}

function resolveActiveGameSession(req: Request): ActiveGameSession | null {
  cleanupExpiredGameState();
  const token = extractGameSessionToken(req);
  if (!token) return null;
  const hash = hashToken(token);
  const session = gameSessions.get(hash);
  if (!session || session.expiresAt <= Date.now()) {
    gameSessions.delete(hash);
    return null;
  }
  return session;
}

function requireGameSession(req: Request & { gameSession?: ActiveGameSession }, res: Response, next: NextFunction): void {
  const session = resolveActiveGameSession(req);
  if (!session) {
    res.status(401).json({
      code: 'INVALID_GAME_SESSION',
      error: 'نشست بازی نامعتبر یا منقضی شده است. لطفاً بازی را مجدداً از KOMA Launcher اجرا کنید.',
    });
    return;
  }
  req.gameSession = session;
  next();
}

function buildEquippedMapForUser(userId: string): {
  ownedProductIds: string[];
  equipped: Record<string, Record<string, unknown>>;
  profileVersion: number;
} {
  const ownerships = store.cosmeticOwnership.filter((o) => o.userId === userId);
  const ownedProductIds = ownerships.map((o) => o.productId);
  const equipped: Record<string, Record<string, unknown>> = {};
  for (const o of ownerships) {
    if (!o.equipped) continue;
    const p = store.storeProducts.find((item) => item.id === o.productId && item.enabled);
    if (!p) continue;
    const slot = mapStoreCategoryToClothesSlot(p.category);
    equipped[slot] = {
      itemId: p.id,
      productId: p.id,
      name: p.name,
      category: p.category,
      geometryKey: p.geometryKey,
      modelUrl: p.modelUrl,
      modelFormat: p.modelFormat,
      ...(p.modelTextures ? { modelTextures: p.modelTextures } : {}),
      attachment: p.attachment,
      primaryColor: p.primaryColor,
      secondaryColor: p.secondaryColor,
      accentColor: p.accentColor,
      animated: p.animated,
    };
  }
  return {
    ownedProductIds,
    equipped,
    profileVersion: getProfileVersion(userId),
  };
}

function normalizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

function isProductOwnedByUser(userId: string, productId: string): boolean {
  return store.cosmeticOwnership.some((o) => o.userId === userId && o.productId === productId);
}

function normalizePriceCoins(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1_000_000, Math.floor(num));
}

function deriveReferralCode(userId: string): string {
  const digest = crypto.createHash('sha256').update(`koma_ref:${userId}`).digest('hex').slice(0, 8).toUpperCase();
  return `KOMA-${digest}`;
}

function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function getOrCreateWallet(userId: string, username = 'KOMA Player', email = ''): CoinWalletRecord {
  let wallet = store.coinWallets.find((w) => w.userId === userId);
  if (!wallet) {
    const now = new Date().toISOString();
    wallet = {
      userId,
      username: sanitizeText(username, 120) || 'KOMA Player',
      email: sanitizeText(email, 200),
      balance: 0,
      totalEarned: 0,
      totalSpent: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    store.coinWallets.push(wallet);
    saveStore();
  }
  return wallet;
}

function mutateWalletLocal(params: {
  userId: string;
  username?: string;
  email?: string;
  delta: number;
  type: CoinTransactionType;
  reason: string;
  referenceId?: string;
  actorUserId?: string;
  idempotencyKey?: string;
}): { ok: true; duplicate: boolean; wallet: CoinWalletRecord; transaction: CoinTransactionRecord } | { ok: false; code: 'INVALID_AMOUNT' | 'INSUFFICIENT_COINS'; error: string } {
  const delta = Math.trunc(Number(params.delta));
  if (!Number.isFinite(delta) || delta === 0) {
    return { ok: false, code: 'INVALID_AMOUNT', error: 'مقدار تراکنش نامعتبر است.' };
  }
  if (params.idempotencyKey) {
    const existingTx = store.coinTransactions.find((t) => t.idempotencyKey === params.idempotencyKey);
    if (existingTx) {
      const wallet = getOrCreateWallet(params.userId, params.username, params.email);
      return { ok: true, duplicate: true, wallet, transaction: existingTx };
    }
  }
  const wallet = getOrCreateWallet(params.userId, params.username, params.email);
  const nextBalance = wallet.balance + delta;
  if (nextBalance < 0) {
    return { ok: false, code: 'INSUFFICIENT_COINS', error: 'موجودی KOMA Coin کافی نیست.' };
  }
  const now = new Date().toISOString();
  wallet.balance = nextBalance;
  if (delta > 0) wallet.totalEarned += delta;
  else wallet.totalSpent += Math.abs(delta);
  if (params.username) wallet.username = sanitizeText(params.username, 120);
  wallet.version += 1;
  wallet.updatedAt = now;

  const tx: CoinTransactionRecord = {
    id: `tx-${crypto.randomUUID()}`,
    userId: params.userId,
    username: wallet.username,
    type: params.type,
    amount: delta,
    balanceAfter: nextBalance,
    reason: sanitizeText(params.reason, 400),
    referenceId: params.referenceId,
    actorUserId: params.actorUserId,
    idempotencyKey: params.idempotencyKey,
    createdAt: now,
  };
  store.coinTransactions.unshift(tx);
  return { ok: true, duplicate: false, wallet, transaction: tx };
}

function getOrCreateReferralCode(actor: VerifiedActor): ReferralCodeRecord {
  let rec = store.referralCodes.find((r) => r.userId === actor.id);
  if (!rec) {
    rec = {
      code: deriveReferralCode(actor.id),
      userId: actor.id,
      username: actor.username,
      email: actor.email,
      createdAt: new Date().toISOString(),
      active: true,
    };
    store.referralCodes.push(rec);
    saveStore();
  }
  return rec;
}

function grantReferralRewardsLocal(ref: ReferralRecord, actorUserId: string) {
  const now = new Date().toISOString();
  if (ref.inviterReward > 0) {
    const exists = store.referralRewards.some((r) => r.referralId === ref.id && r.role === 'INVITER');
    if (!exists) {
      const res = mutateWalletLocal({
        userId: ref.inviterUserId,
        username: ref.inviterUsername,
        delta: ref.inviterReward,
        type: 'REFERRAL_INVITER_REWARD',
        reason: `پاداش دعوت موفق کاربر ${ref.inviteeUsername}`,
        referenceId: ref.id,
        actorUserId,
        idempotencyKey: `ref_rew_inviter:${ref.id}`,
      });
      if (res.ok) {
        store.referralRewards.push({
          id: `rew-${crypto.randomUUID()}`,
          referralId: ref.id,
          userId: ref.inviterUserId,
          role: 'INVITER',
          amount: ref.inviterReward,
          transactionId: res.transaction.id,
          createdAt: now,
        });
      }
    }
  }
  if (ref.inviteeReward > 0) {
    const exists = store.referralRewards.some((r) => r.referralId === ref.id && r.role === 'INVITEE');
    if (!exists) {
      const res = mutateWalletLocal({
        userId: ref.inviteeUserId,
        username: ref.inviteeUsername,
        email: ref.inviteeEmail,
        delta: ref.inviteeReward,
        type: 'REFERRAL_INVITEE_REWARD',
        reason: `پاداش عضویت با کد دعوت ${ref.code}`,
        referenceId: ref.id,
        actorUserId,
        idempotencyKey: `ref_rew_invitee:${ref.id}`,
      });
      if (res.ok) {
        store.referralRewards.push({
          id: `rew-${crypto.randomUUID()}`,
          referralId: ref.id,
          userId: ref.inviteeUserId,
          role: 'INVITEE',
          amount: ref.inviteeReward,
          transactionId: res.transaction.id,
          createdAt: now,
        });
      }
    }
  }
  ref.status = 'COMPLETED';
  ref.flagReason = undefined;
  ref.rewardedAt = now;
  ref.updatedAt = now;
  saveStore();
}

function buildPublicProduct(
  product: StoreProductRecord,
  userId?: string | null
) {
  const ownership = userId
    ? store.cosmeticOwnership.find((o) => o.userId === userId && o.productId === product.id) || null
    : null;
  const priceCoins = normalizePriceCoins(product.priceCoins);
  return {
    ...product,
    price: 0,
    priceCents: 0,
    priceCoins,
    currency: priceCoins > 0 ? 'KOMA_COIN' : 'USD',
    isFree: priceCoins === 0,
    owned: Boolean(ownership),
    equipped: Boolean(ownership?.equipped),
    claimedAt: ownership?.claimedAt || null,
  };
}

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

// --- Store Claiming / Coin Purchase System (KOMA Account Only, Atomic & Duplicate-Protected) ---
function handleStoreClaimOrPurchase(req: AuthedRequest, res: Response) {
  const actor = req.actor!;
  const productId = sanitizeText(req.params.id, 120);
  const product = store.storeProducts.find((p) => p.id === productId || p.slug === productId);
  if (!product || !product.enabled) {
    res.status(404).json({ error: 'این محصول در حال حاضر در دسترس نیست.' });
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

  const priceCoins = normalizePriceCoins(product.priceCoins);
  let walletAfter: CoinWalletRecord | null = null;
  if (priceCoins > 0) {
    const debit = mutateWalletLocal({
      userId: actor.id,
      username: actor.username,
      email: actor.email,
      delta: -priceCoins,
      type: 'PURCHASE',
      reason: `خرید آیتم فروشگاه: ${product.name}`,
      referenceId: product.id,
      actorUserId: actor.id,
      idempotencyKey: `purchase:${actor.id}:${product.id}`,
    });
    if (!debit.ok) {
      res.status(409).json({
        code: debit.code,
        error: `موجودی KOMA Coin کافی نیست. قیمت این آیتم ${priceCoins} سکه است.`,
      });
      return;
    }
    if (debit.duplicate) {
      res.status(409).json({
        code: 'ALREADY_OWNED',
        error: 'تراکنش خرید این آیتم قبلاً ثبت شده است.',
      });
      return;
    }
    walletAfter = debit.wallet;
  }

  const now = new Date().toISOString();
  const ownership: CosmeticOwnershipRecord = {
    id: `own-${crypto.randomUUID()}`,
    userId: actor.id,
    productId: product.id,
    claimedAt: now,
    pricePaid: priceCoins,
    currency: priceCoins > 0 ? 'KOMA_COIN' : 'USD',
    status: 'OWNED',
    equipped: false,
    equippedSlot: mapStoreCategoryToClothesSlot(product.category),
  };

  store.cosmeticOwnership.push(ownership);
  store.claimHistory.push({
    id: `clm-${crypto.randomUUID()}`,
    userId: actor.id,
    productId: product.id,
    productName: product.name,
    pricePaid: priceCoins,
    currency: priceCoins > 0 ? 'KOMA_COIN' : 'USD',
    claimedAt: now,
  });
  product.claimCount = (product.claimCount || 0) + 1;
  product.updatedAt = now;
  const profileVersion = bumpProfileVersion(actor.id);
  saveStore();

  res.status(201).json({
    ok: true,
    message:
      priceCoins > 0
        ? `${product.name} با پرداخت ${priceCoins} KOMA Coin خریداری و به انبار حساب KOMA شما اضافه شد!`
        : `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`,
    ownership,
    profileVersion,
    walletBalance: walletAfter ? walletAfter.balance : undefined,
    product: buildPublicProduct(product, actor.id),
  });
}

app.post('/api/store/products/:id/claim', rateLimit(30, 5 * 60 * 1000), requireStoreAuth, handleStoreClaimOrPurchase);
app.post('/api/store/products/:id/purchase', rateLimit(30, 5 * 60 * 1000), requireStoreAuth, handleStoreClaimOrPurchase);

// --- KOMA Coin Economy Endpoints ---
app.get('/api/economy/me', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const wallet = getOrCreateWallet(actor.id, actor.username, actor.email);
  const recentTransactions = store.coinTransactions
    .filter((t) => t.userId === actor.id)
    .slice(0, 20);
  res.json({
    wallet,
    recentTransactions,
    settings: {
      referralEnabled: store.economySettings.referralEnabled,
      inviterReward: store.economySettings.inviterReward,
      inviteeReward: store.economySettings.inviteeReward,
    },
  });
});

app.get('/api/economy/transactions', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const items = store.coinTransactions
    .filter((t) => t.userId === actor.id)
    .slice(0, limit);
  res.json({ items });
});

// --- KOMA Referral Endpoints ---
app.get('/api/referral/me', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const codeRec = getOrCreateReferralCode(actor);
  const siteBase = (process.env.KOMA_PUBLIC_SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const sent = store.referrals.filter((r) => r.inviterUserId === actor.id);
  const invitedRec = store.referrals.find((r) => r.inviteeUserId === actor.id) || null;
  res.json({
    code: codeRec.code,
    link: `${siteBase}/#/register?ref=${encodeURIComponent(codeRec.code)}`,
    stats: {
      total: sent.length,
      pending: sent.filter((r) => r.status === 'PENDING').length,
      completed: sent.filter((r) => r.status === 'COMPLETED').length,
      flagged: sent.filter((r) => r.status === 'FLAGGED').length,
      rejected: sent.filter((r) => r.status === 'REJECTED').length,
      totalRewardsEarned: sent
        .filter((r) => r.status === 'COMPLETED')
        .reduce((sum, r) => sum + r.inviterReward, 0),
    },
    invitedBy: invitedRec
      ? {
          inviterUsername: invitedRec.inviterUsername,
          status: invitedRec.status,
          rewardAmount: invitedRec.inviteeReward,
          createdAt: invitedRec.createdAt,
        }
      : null,
    referrals: sent.map(({ inviteeEmail: _e, ipHash: _ip, ...rest }) => rest),
    settings: {
      referralEnabled: store.economySettings.referralEnabled,
      inviterReward: store.economySettings.inviterReward,
      inviteeReward: store.economySettings.inviteeReward,
    },
  });
});

app.post('/api/referral/attribute', rateLimit(20, 10 * 60 * 1000), requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  if (!store.economySettings.referralEnabled) {
    res.status(403).json({ code: 'REFERRAL_DISABLED', error: 'سیستم دعوت دوستان در حال حاضر غیرفعال است.' });
    return;
  }
  const code = normalizeReferralCode(req.body?.code);
  if (!code || code.length < 4) {
    res.status(400).json({ code: 'INVALID_CODE', error: 'کد دعوت واردشده نامعتبر است.' });
    return;
  }
  const codeRec = store.referralCodes.find((r) => r.code === code);
  if (!codeRec) {
    res.status(404).json({ code: 'CODE_NOT_FOUND', error: 'کد دعوت یافت نشد.' });
    return;
  }
  if (!codeRec.active) {
    res.status(400).json({ code: 'CODE_INACTIVE', error: 'این کد دعوت غیرفعال شده است.' });
    return;
  }
  if (
    codeRec.userId === actor.id ||
    (codeRec.email && codeRec.email.toLowerCase() === actor.email.toLowerCase())
  ) {
    res.status(400).json({ code: 'SELF_REFERRAL', error: 'امکان استفاده از کد دعوت خودتان وجود ندارد.' });
    return;
  }
  if (store.referrals.some((r) => r.inviteeUserId === actor.id)) {
    res.status(409).json({ code: 'ALREADY_REFERRED', error: 'حساب شما قبلاً با یک کد دعوت ثبت شده است.' });
    return;
  }
  const ipHash = hashToken(`koma_ip:${req.ip || req.socket.remoteAddress || 'unknown'}`).slice(0, 32);
  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const sameIpCount = store.referrals.filter((r) => r.ipHash === ipHash && r.createdAt >= sinceIso).length;
  const isSuspicious = sameIpCount >= store.economySettings.maxReferralsPerIpPerDay;
  const now = new Date().toISOString();
  const rec: ReferralRecord = {
    id: `ref-${crypto.randomUUID()}`,
    code: codeRec.code,
    inviterUserId: codeRec.userId,
    inviterUsername: codeRec.username,
    inviteeUserId: actor.id,
    inviteeUsername: actor.username,
    inviteeEmail: actor.email,
    status: isSuspicious ? 'FLAGGED' : 'PENDING',
    flagReason: isSuspicious ? 'تعداد بالای ثبت دعوت از یک آدرس IP در ۲۴ ساعت گذشته' : undefined,
    inviterReward: store.economySettings.inviterReward,
    inviteeReward: store.economySettings.inviteeReward,
    rewardedAt: null,
    ipHash,
    createdAt: now,
    updatedAt: now,
  };
  store.referrals.unshift(rec);
  saveStore();

  if (isSuspicious && store.economySettings.requireManualReviewOnFlag) {
    res.status(201).json({
      ok: true,
      status: 'FLAGGED',
      referral: rec,
      message: 'دعوت ثبت شد و جهت بررسی امنیتی در صف تایید ادمین قرار گرفت.',
    });
    return;
  }
  grantReferralRewardsLocal(rec, actor.id);
  res.status(201).json({
    ok: true,
    status: 'COMPLETED',
    referral: rec,
    message: `کد دعوت با موفقیت تایید شد! ${rec.inviteeReward} KOMA Coin به حساب شما و ${rec.inviterReward} سکه به دعوت‌کننده واریز شد.`,
  });
});

app.post('/api/referral/complete', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const rec = store.referrals.find((r) => r.inviteeUserId === actor.id);
  if (!rec) {
    res.status(404).json({ error: 'دعوت در حال انتظاری برای حساب شما یافت نشد.' });
    return;
  }
  if (rec.status === 'COMPLETED') {
    res.json({ ok: true, status: 'COMPLETED', referral: rec, message: 'پاداش این دعوت قبلاً واریز شده است.' });
    return;
  }
  if (rec.status !== 'PENDING') {
    res.status(409).json({ code: 'REFERRAL_NOT_ELIGIBLE', error: 'این دعوت قابل تکمیل نیست.' });
    return;
  }
  grantReferralRewardsLocal(rec, actor.id);
  res.json({ ok: true, status: 'COMPLETED', referral: rec });
});

// --- Admin Economy & Referral Endpoints ---
app.get('/api/admin/economy/overview', requireStoreAdmin, (_req, res) => {
  const totalCoinsDistributed = store.coinTransactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const totalCoinsSpent = store.coinTransactions.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
  const circulatingSupply = store.coinWallets.reduce((s, w) => s + w.balance, 0);
  const suspiciousFlags = [
    ...store.referrals
      .filter((r) => r.status === 'FLAGGED')
      .map((r) => ({
        id: `flag-ref-${r.id}`,
        type: 'REFERRAL_FLAGGED' as const,
        subject: `${r.inviterUsername} ← ${r.inviteeUsername}`,
        detail: r.flagReason || 'دعوت مشکوک نیازمند بررسی دستی',
        createdAt: r.createdAt,
      })),
    ...store.coinTransactions
      .filter((t) => (t.type === 'ADMIN_CREDIT' || t.type === 'ADMIN_DEBIT') && Math.abs(t.amount) >= 1000)
      .map((t) => ({
        id: `flag-tx-${t.id}`,
        type: 'LARGE_ADJUSTMENT' as const,
        subject: t.username || t.userId,
        detail: `تغییر دستی بزرگ: ${t.amount > 0 ? '+' : ''}${t.amount} سکه (${t.reason})`,
        createdAt: t.createdAt,
      })),
  ];
  res.json({
    totals: {
      totalCoinsDistributed,
      totalCoinsSpent,
      circulatingSupply,
      totalWallets: store.coinWallets.length,
      totalReferrals: store.referrals.length,
      completedReferrals: store.referrals.filter((r) => r.status === 'COMPLETED').length,
      pendingReferrals: store.referrals.filter((r) => r.status === 'PENDING').length,
      flaggedReferrals: store.referrals.filter((r) => r.status === 'FLAGGED').length,
      rejectedReferrals: store.referrals.filter((r) => r.status === 'REJECTED').length,
      suspiciousCount: suspiciousFlags.length,
    },
    settings: store.economySettings,
    wallets: [...store.coinWallets].sort((a, b) => b.balance - a.balance).slice(0, 100),
    suspiciousFlags: suspiciousFlags.slice(0, 50),
  });
});

app.put('/api/admin/economy/settings', requireStoreAdmin, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const current = store.economySettings;
  const inviterReward = req.body?.inviterReward !== undefined ? Math.floor(Number(req.body.inviterReward)) : current.inviterReward;
  const inviteeReward = req.body?.inviteeReward !== undefined ? Math.floor(Number(req.body.inviteeReward)) : current.inviteeReward;
  if (!Number.isFinite(inviterReward) || inviterReward < 0 || inviterReward > 100000) {
    res.status(400).json({ error: 'پاداش دعوت‌کننده باید بین ۰ تا ۱۰۰٬۰۰۰ باشد.' });
    return;
  }
  if (!Number.isFinite(inviteeReward) || inviteeReward < 0 || inviteeReward > 100000) {
    res.status(400).json({ error: 'پاداش دعوت‌شونده باید بین ۰ تا ۱۰۰٬۰۰۰ باشد.' });
    return;
  }
  const maxPerIp = req.body?.maxReferralsPerIpPerDay !== undefined ? Math.floor(Number(req.body.maxReferralsPerIpPerDay)) : current.maxReferralsPerIpPerDay;
  store.economySettings = {
    id: 'default',
    referralEnabled: req.body?.referralEnabled !== undefined ? Boolean(req.body.referralEnabled) : current.referralEnabled,
    inviterReward,
    inviteeReward,
    maxReferralsPerIpPerDay: Number.isFinite(maxPerIp) ? Math.max(1, Math.min(100, maxPerIp)) : current.maxReferralsPerIpPerDay,
    requireManualReviewOnFlag: req.body?.requireManualReviewOnFlag !== undefined ? Boolean(req.body.requireManualReviewOnFlag) : current.requireManualReviewOnFlag,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.id,
  };
  saveStore();
  res.json({ ok: true, settings: store.economySettings });
});

app.post('/api/admin/economy/adjust', requireStoreAdmin, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const userId = sanitizeText(req.body?.userId, 128);
  const delta = Math.trunc(Number(req.body?.delta));
  const reason = sanitizeText(req.body?.reason, 300);
  if (!userId) {
    res.status(400).json({ error: 'شناسه کاربر (userId) الزامی است.' });
    return;
  }
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1_000_000) {
    res.status(400).json({ error: 'مقدار تغییر سکه نامعتبر است.' });
    return;
  }
  if (reason.length < 3) {
    res.status(400).json({ error: 'ثبت دلیل تغییر موجودی (حداقل ۳ کاراکتر) الزامی است.' });
    return;
  }
  const result = mutateWalletLocal({
    userId,
    username: sanitizeText(req.body?.username, 120) || undefined,
    delta,
    type: delta > 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
    reason,
    actorUserId: actor.id,
  });
  if (!result.ok) {
    res.status(409).json({ code: result.code, error: result.error });
    return;
  }
  saveStore();
  res.json({ ok: true, wallet: result.wallet, transaction: result.transaction });
});

app.get('/api/admin/economy/transactions', requireStoreAdmin, (req, res) => {
  const userId = sanitizeText(req.query.userId, 128);
  const type = sanitizeText(req.query.type, 40);
  let items = store.coinTransactions;
  if (userId) items = items.filter((t) => t.userId === userId);
  if (type) items = items.filter((t) => t.type === type);
  res.json({ items: items.slice(0, 300) });
});

app.get('/api/admin/economy/referrals', requireStoreAdmin, (req, res) => {
  const status = sanitizeText(req.query.status, 24).toUpperCase();
  let items = store.referrals;
  if (status) items = items.filter((r) => r.status === status);
  res.json({ items: items.slice(0, 300) });
});

app.patch('/api/admin/economy/referrals/:id', requireStoreAdmin, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const rec = store.referrals.find((r) => r.id === req.params.id);
  if (!rec) {
    res.status(404).json({ error: 'رکورد دعوت یافت نشد.' });
    return;
  }
  const action = String(req.body?.action || '').toUpperCase();
  if (action === 'APPROVE') {
    if (rec.status !== 'COMPLETED') grantReferralRewardsLocal(rec, actor.id);
    res.json({ ok: true, referral: rec });
    return;
  }
  if (action === 'REJECT') {
    rec.status = 'REJECTED';
    rec.flagReason = sanitizeText(req.body?.reason || 'رد شده توسط مدیر', 256);
    rec.updatedAt = new Date().toISOString();
    saveStore();
    res.json({ ok: true, referral: rec });
    return;
  }
  res.status(400).json({ error: 'عملیات نامعتبر است (APPROVE یا REJECT).' });
});

// --- User Inventory & Server-Verified Equipping (KOMA Account Identity) ---
function buildInventoryPayload(actor: VerifiedActor) {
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
        ...(product.modelTextures ? { modelTextures: product.modelTextures } : {}),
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
      };
    })
    .filter(Boolean);

  return {
    userId: actor.id,
    username: actor.username,
    profileVersion: getProfileVersion(actor.id),
    totalOwned: items.length,
    items,
  };
}

app.get('/api/store/inventory', requireStoreAuth, (req: AuthedRequest, res) => {
  res.json(buildInventoryPayload(req.actor!));
});

app.get('/api/store/owned', requireStoreAuth, (req: AuthedRequest, res) => {
  res.json(buildInventoryPayload(req.actor!));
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
  const profileVersion = bumpProfileVersion(actor.id);
  saveStore();
  res.json({ ok: true, productId, slot, equipped: true, profileVersion });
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
  const profileVersion = bumpProfileVersion(actor.id);
  saveStore();
  res.json({ ok: true, productId, equipped: false, profileVersion });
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
    '.json': 'application/json; charset=utf-8',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(resolved);
});

// --- Short-Lived Single-Use Game Session Ticket Auth & Multiplayer Sync ---
app.post('/api/game/ticket', rateLimit(30, 5 * 60 * 1000), requireStoreAuth, (req: AuthedRequest, res) => {
  cleanupExpiredGameState();
  const actor = req.actor!;
  const rawUuid = typeof req.body?.playerUuid === 'string' ? req.body.playerUuid : '';
  const playerUuid = rawUuid ? formatMinecraftUuidDashed(rawUuid) || undefined : undefined;
  const playerName = sanitizeText(req.body?.playerName, 32) || undefined;
  const serverKey = normalizeServerKey(req.body?.serverKey) || undefined;

  const ticket = `koma_gt_${crypto.randomBytes(24).toString('base64url')}`;
  const ticketHash = hashToken(ticket);
  const now = Date.now();
  const expiresAt = now + GAME_TICKET_TTL_MS;

  gameTickets.set(ticketHash, {
    ticketHash,
    userId: actor.id,
    username: actor.username,
    playerUuid,
    playerName,
    serverKey,
    createdAt: now,
    expiresAt,
  });

  res.status(201).json({
    ok: true,
    ticket,
    userId: actor.id,
    expiresAt: new Date(expiresAt).toISOString(),
    expiresInSec: Math.round(GAME_TICKET_TTL_MS / 1000),
  });
});

app.post('/api/game/session/exchange', rateLimit(40, 5 * 60 * 1000), (req: Request, res: Response) => {
  cleanupExpiredGameState();
  const rawTicket = typeof req.body?.ticket === 'string' ? req.body.ticket.trim() : '';
  if (!rawTicket || !rawTicket.startsWith('koma_gt_')) {
    res.status(400).json({ code: 'INVALID_TICKET', error: 'بلیط نشست بازی نامعتبر است.' });
    return;
  }

  // Atomic single-use consumption: delete immediately before issuing session token
  const ticketHash = hashToken(rawTicket);
  const ticket = gameTickets.get(ticketHash);
  if (!ticket) {
    res.status(401).json({
      code: 'TICKET_USED_OR_INVALID',
      error: 'این بلیط نشست قبلاً مصرف شده یا نامعتبر است.',
    });
    return;
  }
  gameTickets.delete(ticketHash);

  const now = Date.now();
  if (ticket.expiresAt <= now) {
    res.status(401).json({ code: 'TICKET_EXPIRED', error: 'بلیط نشست بازی منقضی شده است.' });
    return;
  }

  const requestedUuid =
    typeof req.body?.playerUuid === 'string' ? formatMinecraftUuidDashed(req.body.playerUuid) : null;
  const playerUuid = requestedUuid || ticket.playerUuid || '';
  if (!playerUuid) {
    res.status(400).json({ code: 'MISSING_PLAYER_UUID', error: 'شناسه UUID بازیکن الزامی است.' });
    return;
  }
  const playerName = sanitizeText(req.body?.playerName, 32) || ticket.playerName || ticket.username;
  const serverKey = normalizeServerKey(req.body?.serverKey) || ticket.serverKey || 'lobby';

  if (gameSessions.size >= MAX_ACTIVE_GAME_SESSIONS) {
    const oldest = Array.from(gameSessions.entries()).sort((a, b) => a[1].lastSeenAt - b[1].lastSeenAt)[0];
    if (oldest) gameSessions.delete(oldest[0]);
  }

  // Replace any stale session belonging to the same KOMA userId
  for (const [h, s] of gameSessions.entries()) {
    if (s.userId === ticket.userId) gameSessions.delete(h);
  }

  const sessionToken = `koma_gs_${crypto.randomBytes(32).toString('base64url')}`;
  const tokenHash = hashToken(sessionToken);
  const expiresAt = now + GAME_SESSION_TTL_MS;
  const session: ActiveGameSession = {
    sessionId: `gs-${crypto.randomUUID()}`,
    tokenHash,
    userId: ticket.userId,
    username: ticket.username,
    playerUuid,
    playerName,
    serverKey,
    createdAt: now,
    lastSeenAt: now,
    expiresAt,
  };
  gameSessions.set(tokenHash, session);

  const profile = buildEquippedMapForUser(session.userId);
  res.status(200).json({
    ok: true,
    sessionToken,
    sessionId: session.sessionId,
    userId: session.userId,
    username: session.username,
    playerUuid: session.playerUuid,
    playerName: session.playerName,
    serverKey: session.serverKey,
    identityMode: 'koma_session_uuid',
    profileVersion: profile.profileVersion,
    ownedProductIds: profile.ownedProductIds,
    equipped: profile.equipped,
    expiresAt: new Date(expiresAt).toISOString(),
  });
});

app.post(
  '/api/game/session/heartbeat',
  rateLimit(120, 5 * 60 * 1000),
  requireGameSession,
  (req: Request & { gameSession?: ActiveGameSession }, res: Response) => {
    const session = req.gameSession!;
    const now = Date.now();
    if (typeof req.body?.playerUuid === 'string') {
      const formatted = formatMinecraftUuidDashed(req.body.playerUuid);
      if (formatted) session.playerUuid = formatted;
    }
    if (typeof req.body?.playerName === 'string' && req.body.playerName.trim()) {
      session.playerName = sanitizeText(req.body.playerName, 32);
    }
    if (typeof req.body?.serverKey === 'string') {
      session.serverKey = normalizeServerKey(req.body.serverKey) || 'lobby';
    }
    session.lastSeenAt = now;
    session.expiresAt = now + GAME_SESSION_TTL_MS;

    res.json({
      ok: true,
      sessionId: session.sessionId,
      serverKey: session.serverKey,
      profileVersion: getProfileVersion(session.userId),
      expiresAt: new Date(session.expiresAt).toISOString(),
    });
  }
);

app.post(
  '/api/game/session/end',
  requireGameSession,
  (req: Request & { gameSession?: ActiveGameSession }, res: Response) => {
    const session = req.gameSession!;
    gameSessions.delete(session.tokenHash);
    res.json({ ok: true, ended: true });
  }
);

// Multiplayer cosmetic profile sync for active KOMA game sessions on the same server (or requested UUID list)
app.get(
  '/api/game/sync',
  rateLimit(180, 5 * 60 * 1000),
  requireGameSession,
  (req: Request & { gameSession?: ActiveGameSession }, res: Response) => {
    cleanupExpiredGameState();
    const caller = req.gameSession!;
    const serverKey = normalizeServerKey(req.query.serverKey) || caller.serverKey || '';
    const rawUuids = typeof req.query.uuids === 'string' ? req.query.uuids : '';
    const requestedUuids = new Set(
      rawUuids
        .split(',')
        .map((u) => formatMinecraftUuidDashed(u))
        .filter((u): u is string => Boolean(u))
    );
    const sinceDigest = sanitizeText(req.query.since, 64);

    // Filter active sessions by same serverKey (or explicit requested UUID list)
    const matchedSessions = Array.from(gameSessions.values()).filter((s) => {
      if (requestedUuids.size > 0 && requestedUuids.has(s.playerUuid)) return true;
      if (serverKey && s.serverKey === serverKey) return true;
      return s.sessionId === caller.sessionId;
    });

    // Build deterministic digest for lightweight delta caching
    const digestSource = matchedSessions
      .map((s) => `${s.playerUuid}:${s.userId}:${getProfileVersion(s.userId)}`)
      .sort()
      .join('|');
    const syncVersion = hashToken(digestSource).slice(0, 16);

    if (sinceDigest && sinceDigest === syncVersion) {
      res.json({
        ok: true,
        unchanged: true,
        syncVersion,
        serverKey,
        playerCount: matchedSessions.length,
        players: [],
      });
      return;
    }

    const players = matchedSessions.map((s) => {
      const profile = buildEquippedMapForUser(s.userId);
      return {
        playerUuid: s.playerUuid,
        playerName: s.playerName,
        userId: s.userId,
        komaUsername: s.username,
        identityMode: 'koma_session_uuid',
        profileVersion: profile.profileVersion,
        equipped: profile.equipped,
        updatedAt: new Date(s.lastSeenAt).toISOString(),
      };
    });

    res.json({
      ok: true,
      unchanged: false,
      syncVersion,
      serverKey,
      playerCount: players.length,
      players,
    });
  }
);

app.get(
  '/api/game/players/:uuid/cosmetics',
  rateLimit(180, 5 * 60 * 1000),
  requireGameSession,
  (req: Request, res: Response) => {
    cleanupExpiredGameState();
    const formatted = formatMinecraftUuidDashed(String(req.params.uuid || ''));
    if (!formatted) {
      res.status(400).json({ error: 'Invalid player UUID.' });
      return;
    }
    const active = Array.from(gameSessions.values()).find((s) => s.playerUuid === formatted);
    if (!active) {
      res.json({
        active: false,
        playerUuid: formatted,
        equipped: {},
      });
      return;
    }
    const profile = buildEquippedMapForUser(active.userId);
    res.json({
      active: true,
      identityMode: 'koma_session_uuid',
      playerUuid: active.playerUuid,
      playerName: active.playerName,
      userId: active.userId,
      komaUsername: active.username,
      profileVersion: profile.profileVersion,
      equipped: profile.equipped,
      updatedAt: new Date(active.lastSeenAt).toISOString(),
    });
  }
);

// --- KOMA Launcher Authoritative Inventory & UUID Lookup (NO Microsoft OAuth) ---
app.get('/api/launcher/inventory', requireStoreAuth, (req: AuthedRequest, res) => {
  const actor = req.actor!;
  const profile = buildEquippedMapForUser(actor.id);
  res.json({
    source: 'koma-server-authoritative',
    userId: actor.id,
    username: actor.username,
    profileVersion: profile.profileVersion,
    ownedProductIds: profile.ownedProductIds,
    equipped: profile.equipped,
    updatedAt: new Date().toISOString(),
  });
});

app.get('/api/launcher/cosmetics/:uuid', (req, res) => {
  cleanupExpiredGameState();
  const formatted = formatMinecraftUuidDashed(String(req.params.uuid || ''));
  if (!formatted) {
    res.status(400).json({ error: 'Invalid player UUID.' });
    return;
  }
  const activeSession = Array.from(gameSessions.values()).find((s) => s.playerUuid === formatted);
  if (!activeSession) {
    res.json({
      verified: false,
      activeSession: false,
      playerUuid: formatted,
      username: null,
      ownedProductIds: [],
      equipped: {},
    });
    return;
  }
  const profile = buildEquippedMapForUser(activeSession.userId);
  res.json({
    verified: true,
    activeSession: true,
    identityMode: 'koma_session_uuid',
    userId: activeSession.userId,
    playerUuid: activeSession.playerUuid,
    username: activeSession.playerName,
    profileVersion: profile.profileVersion,
    ownedProductIds: profile.ownedProductIds,
    equipped: profile.equipped,
    updatedAt: new Date(activeSession.lastSeenAt).toISOString(),
  });
});

// --- Admin Store Product Management (Server-enforced RBAC) ---
app.get('/api/admin/store/stats', requireStoreAdmin, (_req, res) => {
  cleanupExpiredGameState();
  const totalProducts = store.storeProducts.length;
  const enabledProducts = store.storeProducts.filter((p) => p.enabled).length;
  const totalClaims = store.claimHistory.length;
  const activeGameSessions = gameSessions.size;
  const uniqueOwners = new Set(store.cosmeticOwnership.map((o) => o.userId)).size;
  res.json({
    totalProducts,
    enabledProducts,
    disabledProducts: totalProducts - enabledProducts,
    totalClaims,
    activeGameSessions,
    uniqueOwners,
  });
});

app.get('/api/admin/store/products', requireStoreAdmin, (_req, res) => {
  const sorted = [...store.storeProducts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json(sorted);
});

app.post('/api/admin/store/sync-pack', requireStoreAdmin, (_req: AuthedRequest, res) => {
  try {
    const scan = scanCosmeticsPack({ writeFiles: true });
    if (!scan.packFound) {
      res.status(404).json({
        ok: false,
        packFound: false,
        error: 'پوشه public/cosmetics-pack/assets/minecraft پیدا نشد. محتوای پک minecraft-700-cosmetics-and-capes-pack را داخل public/cosmetics-pack کپی کنید.',
      });
      return;
    }

    const existingById = new Map(store.storeProducts.map((p) => [p.id, p]));
    const packIds = new Set(scan.products.map((p) => String(p.id)));
    const nextPackProducts: StoreProductRecord[] = [];
    let added = 0;
    let updated = 0;

    for (const raw of scan.products) {
      const id = String(raw.id);
      const existing = existingById.get(id);
      if (existing) {
        updated++;
        nextPackProducts.push({
          ...(raw as unknown as StoreProductRecord),
          claimCount: existing.claimCount || 0,
          createdAt: existing.createdAt || String(raw.createdAt),
        });
      } else {
        added++;
        nextPackProducts.push(raw as unknown as StoreProductRecord);
      }
    }

    // Preserve admin manually uploaded products (prd-*) while refreshing pack products cleanly
    const manualProducts = store.storeProducts.filter(
      (p) => !packIds.has(p.id) && p.id.startsWith('prd-')
    );
    const removed = store.storeProducts.filter(
      (p) => !packIds.has(p.id) && !p.id.startsWith('prd-')
    ).length;

    store.storeProducts = [...manualProducts, ...nextPackProducts];
    saveStore();

    res.json({
      ok: true,
      packFound: true,
      summary: { ...scan.summary, added, updated, removed, manualKept: manualProducts.length },
      message: `همگام‌سازی کامل شد: ${scan.summary.total} آیتم از پک (${added} جدید، ${updated} به‌روز، ${removed} حذف‌شده).`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'خطا در اسکن پک کازمتیک.',
    });
  }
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
  const allowedExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.glb', '.gltf', '.json']);
  if (!allowedExts.has(ext)) {
    res.status(400).json({ error: 'فرمت مجاز نیست. فقط PNG, JPG, WEBP, GLB, GLTF و JSON پشتیبانی می‌شوند.' });
    return;
  }

  const cleanedBase64 = dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanedBase64, 'base64');
  const isModel = ext === '.glb' || ext === '.gltf' || ext === '.json';
  const maxBytes = ext === '.json' ? MAX_MCJSON_UPLOAD_BYTES : isModel ? MAX_MODEL_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
  if (buffer.length === 0 || buffer.length > maxBytes) {
    res.status(400).json({
      error: ext === '.json'
        ? 'حجم فایل مدل JSON نباید بیشتر از ۲ مگابایت باشد.'
        : isModel
          ? 'حجم فایل سه‌بعدی نباید بیشتر از ۸ مگابایت باشد.'
          : 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.',
    });
    return;
  }

  // Magic-byte & structural validation to reject spoofed or malformed files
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
  } else if (ext === '.json') {
    try {
      const parsed = JSON.parse(buffer.toString('utf8')) as unknown;
      const errMsg = validateMinecraftJsonModel(parsed);
      if (errMsg) {
        res.status(400).json({ error: errMsg });
        return;
      }
    } catch {
      res.status(400).json({ error: 'فایل JSON مدل ساختار معتبری ندارد.' });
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
    format: ext === '.json' ? 'mcjson' : ext.slice(1),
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
        : modelUrl.toLowerCase().endsWith('.json')
          ? 'mcjson'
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
    ...(sanitizeModelTextures(req.body?.modelTextures) ? { modelTextures: sanitizeModelTextures(req.body?.modelTextures) } : {}),
    geometryKey: sanitizeText(req.body?.geometryKey, 48) || (modelUrl ? (modelFormat === 'mcjson' ? 'custom_mcjson' : 'custom_glb') : category === 'skins' ? 'skin_preset' : 'other_crystal'),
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
    priceCoins: normalizePriceCoins(req.body?.priceCoins),
    currency: normalizePriceCoins(req.body?.priceCoins) > 0 ? 'KOMA_COIN' : 'USD',
    isFree: normalizePriceCoins(req.body?.priceCoins) === 0,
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
  if (req.body?.modelTextures !== undefined) {
    target.modelTextures = sanitizeModelTextures(req.body.modelTextures);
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
  if (req.body?.priceCoins !== undefined) {
    target.priceCoins = normalizePriceCoins(req.body.priceCoins);
  }
  const effectiveCoins = normalizePriceCoins(target.priceCoins);
  target.price = 0;
  target.priceCents = 0;
  target.priceCoins = effectiveCoins;
  target.currency = effectiveCoins > 0 ? 'KOMA_COIN' : 'USD';
  target.isFree = effectiveCoins === 0;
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
