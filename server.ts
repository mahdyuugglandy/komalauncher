import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
}

interface AuthedRequest extends Request {
  user?: StoredUser;
  rawToken?: string;
}

const DATA_DIR = path.resolve(__dirname, '.koma-server-data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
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
  };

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
app.use(express.json({ limit: '256kb' }));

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
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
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
