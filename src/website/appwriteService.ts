import { ID, Query, type Models } from 'appwrite';
import {
  APPWRITE_ADMIN_TEAM_ID,
  APPWRITE_COLLECTIONS,
  APPWRITE_DATABASE_ID,
  APPWRITE_STATUS_DOC_ID,
  appwriteAccount,
  appwriteDatabases,
  appwriteTeams,
  isAppwriteConfigured,
} from './appwrite';
import type {
  LauncherRelease,
  NewsArticle,
  SiteStatusConfig,
  UserRole,
  WebUser,
} from './types';

function formatPersianDate(isoOrDate: string | Date): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function clampText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
}

function sanitizeDocId(raw: string, prefix: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);
  if (!cleaned) return ID.unique();
  const candidate = cleaned.startsWith(`${prefix}-`) ? cleaned : `${prefix}-${cleaned}`;
  return candidate.slice(0, 36);
}

function normalizeHttpUrl(raw: string, allowRelative = false): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowRelative && trimmed.startsWith('./')) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

function parseLines(raw: string | string[], maxItems: number, maxLen: number): string[] {
  const items = Array.isArray(raw) ? raw : raw.split('\n');
  return items
    .map((line) => clampText(String(line), maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function parseParagraphs(raw: string | string[], maxItems: number, maxLen: number): string[] {
  const items = Array.isArray(raw) ? raw : raw.split(/\n\s*\n/);
  return items
    .map((p) => clampText(String(p), maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function requireAppwrite() {
  if (!isAppwriteConfigured() || !appwriteAccount || !appwriteDatabases) {
    throw new Error('Appwrite هنوز متصل نشده است.');
  }
  return { account: appwriteAccount, databases: appwriteDatabases, teams: appwriteTeams };
}

async function resolveAppwriteRole(user: Models.User<Models.Preferences>): Promise<UserRole> {
  if (Array.isArray(user.labels) && user.labels.includes('admin')) {
    return 'ADMIN';
  }
  if (appwriteTeams) {
    try {
      const teamList = await appwriteTeams.list([Query.limit(25)]);
      if (teamList.teams.some((t) => t.$id === APPWRITE_ADMIN_TEAM_ID)) {
        return 'ADMIN';
      }
    } catch {
      // ignore if user has no team list permission
    }
  }
  return 'USER';
}

async function mapAppwriteUser(user: Models.User<Models.Preferences>): Promise<WebUser> {
  const role = await resolveAppwriteRole(user);
  return {
    id: user.$id,
    username: clampText(user.name || user.email.split('@')[0] || 'کاربر KOMA', 60),
    email: user.email,
    role,
    createdAt: user.$createdAt,
    createdAtFa: formatPersianDate(user.$createdAt),
    provider: 'appwrite',
  };
}

export async function getCurrentAppwriteUser(): Promise<WebUser | null> {
  if (!appwriteAccount) return null;
  try {
    const user = await appwriteAccount.get();
    return mapAppwriteUser(user);
  } catch {
    return null;
  }
}

export async function signInWithAppwrite(email: string, password: string): Promise<WebUser> {
  const { account } = requireAppwrite();
  await account.createEmailPasswordSession(email.trim().toLowerCase(), password);
  const user = await account.get();
  return mapAppwriteUser(user);
}

export async function signUpWithAppwrite(payload: {
  username: string;
  email: string;
  password: string;
}): Promise<WebUser> {
  const { account } = requireAppwrite();
  const cleanName = clampText(payload.username, 60);
  if (cleanName.length < 2) {
    throw new Error('نام کاربری باید حداقل ۲ کاراکتر باشد.');
  }
  if (payload.password.length < 8) {
    throw new Error('رمز عبور باید حداقل ۸ کاراکتر باشد.');
  }
  await account.create(ID.unique(), payload.email.trim().toLowerCase(), payload.password, cleanName);
  await account.createEmailPasswordSession(payload.email.trim().toLowerCase(), payload.password);
  const user = await account.get();
  return mapAppwriteUser(user);
}

export async function resetPasswordAppwrite(email: string): Promise<void> {
  const { account } = requireAppwrite();
  const redirectUrl = `${window.location.origin}${window.location.pathname}#/login`;
  await account.createRecovery(email.trim().toLowerCase(), redirectUrl);
}

export async function updateAppwriteUsername(name: string): Promise<string> {
  const { account } = requireAppwrite();
  const cleaned = clampText(name, 60);
  if (cleaned.length < 2) {
    throw new Error('نام کاربری باید حداقل ۲ کاراکتر باشد.');
  }
  const updated = await account.updateName(cleaned);
  return updated.name;
}

export async function updateAppwritePassword(
  newPassword: string,
  oldPassword: string
): Promise<void> {
  const { account } = requireAppwrite();
  if (newPassword.length < 8) {
    throw new Error('رمز عبور جدید باید حداقل ۸ کاراکتر باشد.');
  }
  await account.updatePassword(newPassword, oldPassword);
}

export async function signOutAppwrite(): Promise<void> {
  if (!appwriteAccount) return;
  try {
    await appwriteAccount.deleteSession('current');
  } catch {
    // ignore
  }
}

function mapReleaseDoc(doc: Record<string, unknown>): LauncherRelease {
  return {
    id: String(doc.$id || doc.id || ''),
    version: String(doc.version || '1.0.0'),
    name: String(doc.name || `KOMA Launcher ${doc.version || ''}`),
    channel: doc.channel === 'beta' ? 'beta' : 'stable',
    releaseDate: String(doc.releaseDate || ''),
    releaseDateFa: String(doc.releaseDateFa || ''),
    fileName: String(doc.fileName || 'KOMA-Launcher-Setup.exe'),
    fileSizeBytes: Number(doc.fileSizeBytes || 0),
    fileSizeLabel: String(doc.fileSizeLabel || ''),
    os: String(doc.os || 'Windows 10 / 11 (x64)'),
    downloadUrl: String(doc.downloadUrl || ''),
    sha256: String(doc.sha256 || ''),
    mandatory: Boolean(doc.mandatory),
    isLatest: Boolean(doc.isLatest),
    changelog: Array.isArray(doc.changelog) ? doc.changelog.map(String) : [],
  };
}

function mapNewsDoc(doc: Record<string, unknown>): NewsArticle {
  return {
    id: String(doc.$id || doc.id || ''),
    slug: String(doc.slug || doc.$id || ''),
    title: String(doc.title || ''),
    category: String(doc.category || 'اطلاعیه'),
    author: String(doc.author || 'تیم KOMA'),
    date: String(doc.date || ''),
    dateFa: String(doc.dateFa || ''),
    readTime: String(doc.readTime || '۲ دقیقه'),
    imageUrl: String(doc.imageUrl || ''),
    summary: String(doc.summary || ''),
    content: Array.isArray(doc.content) ? doc.content.map(String) : [],
    pinned: Boolean(doc.pinned),
  };
}

export async function fetchAppwriteReleases(): Promise<LauncherRelease[]> {
  if (!appwriteDatabases) return [];
  try {
    let res;
    try {
      res = await appwriteDatabases.listDocuments(
        APPWRITE_DATABASE_ID,
        APPWRITE_COLLECTIONS.releases,
        [Query.orderDesc('releaseDate'), Query.limit(50)]
      );
    } catch {
      res = await appwriteDatabases.listDocuments(
        APPWRITE_DATABASE_ID,
        APPWRITE_COLLECTIONS.releases,
        [Query.limit(50)]
      );
    }
    const items = res.documents.map((d) => mapReleaseDoc(d as unknown as Record<string, unknown>));
    items.sort((a, b) => {
      if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
      return b.releaseDate.localeCompare(a.releaseDate);
    });
    return items;
  } catch {
    return [];
  }
}

export async function fetchAppwriteNews(): Promise<NewsArticle[]> {
  if (!appwriteDatabases) return [];
  try {
    let res;
    try {
      res = await appwriteDatabases.listDocuments(
        APPWRITE_DATABASE_ID,
        APPWRITE_COLLECTIONS.news,
        [Query.orderDesc('date'), Query.limit(50)]
      );
    } catch {
      res = await appwriteDatabases.listDocuments(
        APPWRITE_DATABASE_ID,
        APPWRITE_COLLECTIONS.news,
        [Query.limit(50)]
      );
    }
    const items = res.documents.map((d) => mapNewsDoc(d as unknown as Record<string, unknown>));
    items.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.date.localeCompare(a.date);
    });
    return items;
  } catch {
    return [];
  }
}

export async function fetchAppwriteStatus(): Promise<SiteStatusConfig | null> {
  if (!appwriteDatabases) return null;
  try {
    const doc = (await appwriteDatabases.getDocument(
      APPWRITE_DATABASE_ID,
      APPWRITE_COLLECTIONS.status,
      APPWRITE_STATUS_DOC_ID
    )) as unknown as Record<string, unknown>;
    return {
      online: doc.online !== false,
      maintenance: Boolean(doc.maintenance),
      maintenanceMessage: String(doc.maintenanceMessage || ''),
      estimatedReturn: String(doc.estimatedReturn || ''),
      latestVersion: String(doc.latestVersion || '1.0.0'),
      minimumVersion: String(doc.minimumVersion || '1.0.0'),
    };
  } catch {
    return null;
  }
}

export async function appwriteCreateRelease(payload: {
  version: string;
  name?: string;
  channel?: 'stable' | 'beta';
  fileName?: string;
  fileSizeBytes?: number;
  fileSizeLabel?: string;
  os?: string;
  downloadUrl: string;
  sha256?: string;
  mandatory?: boolean;
  isLatest?: boolean;
  changelog: string;
}): Promise<LauncherRelease[]> {
  const { databases } = requireAppwrite();
  const version = clampText(payload.version, 32);
  if (!/^\d+\.\d+(\.\d+){1,2}([\-+][a-zA-Z0-9._]+)?$/.test(version)) {
    throw new Error('شماره نسخه معتبر نیست (مثال صحیح: 1.0.3 یا 1.0.3.1).');
  }
  const downloadUrl = normalizeHttpUrl(payload.downloadUrl, false);
  if (!downloadUrl) {
    throw new Error('لینک دانلود باید با https:// یا http:// شروع شود.');
  }
  const docId = sanitizeDocId(version, 'rel');
  const now = new Date();
  const isLatest = payload.isLatest !== false;
  const changelog = parseLines(payload.changelog, 40, 300);

  if (isLatest) {
    const existing = await fetchAppwriteReleases();
    await Promise.all(
      existing
        .filter((r) => r.isLatest && r.id !== docId)
        .map((r) =>
          databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, r.id, {
            isLatest: false,
          })
        )
    );
  }

  const sizeBytes = Math.max(0, Math.round(payload.fileSizeBytes || 0));
  const data: Record<string, unknown> = {
    version,
    name: clampText(payload.name || `KOMA Launcher ${version}`, 120),
    channel: payload.channel === 'beta' ? 'beta' : 'stable',
    releaseDate: now.toISOString().slice(0, 10),
    releaseDateFa: clampText(formatPersianDate(now), 60),
    fileName: clampText(payload.fileName || 'KOMA-Launcher-Setup.exe', 120),
    ...(sizeBytes > 0 ? { fileSizeBytes: sizeBytes } : {}),
    fileSizeLabel: clampText(payload.fileSizeLabel || 'GitHub Releases', 80),
    os: clampText(payload.os || 'Windows 10 / 11 (x64)', 80),
    downloadUrl,
    sha256: clampText(payload.sha256 || '', 128),
    mandatory: Boolean(payload.mandatory),
    isLatest,
    changelog: changelog.length > 0 ? changelog : [`انتشار نسخه ${version} لانچر KOMA`],
  };

  try {
    await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code: unknown }).code) : 0;
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (code === 404 || msg.includes('not found')) {
      await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
    } else {
      throw err;
    }
  }

  return fetchAppwriteReleases();
}

export async function appwriteDeleteRelease(id: string): Promise<LauncherRelease[]> {
  const { databases } = requireAppwrite();
  await databases.deleteDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, id);
  return fetchAppwriteReleases();
}

export async function appwriteSaveNews(
  editingId: string | null,
  payload: {
    title: string;
    category?: string;
    imageUrl?: string;
    summary: string;
    content: string;
    pinned?: boolean;
  }
): Promise<NewsArticle[]> {
  const { databases } = requireAppwrite();
  const title = clampText(payload.title, 200);
  const summary = clampText(payload.summary, 500);
  const content = parseParagraphs(payload.content, 60, 4000);
  if (!title || !summary || content.length === 0) {
    throw new Error('عنوان، خلاصه و متن کامل خبر الزامی هستند.');
  }
  const imageUrl = normalizeHttpUrl(payload.imageUrl || '', true);

  if (editingId) {
    await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, editingId, {
      title,
      category: clampText(payload.category || 'اطلاعیه', 60),
      imageUrl,
      summary,
      content,
      pinned: Boolean(payload.pinned),
    });
  } else {
    const now = new Date();
    const docId = sanitizeDocId(String(now.getTime()), 'news');
    await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, {
      slug: sanitizeDocId(title, 'post').toLowerCase(),
      title,
      category: clampText(payload.category || 'اطلاعیه', 60),
      author: 'تیم KOMA',
      date: now.toISOString().slice(0, 10),
      dateFa: clampText(formatPersianDate(now), 60),
      readTime: `${Math.max(1, Math.ceil(content.join(' ').split(/\s+/).length / 180))} دقیقه`,
      imageUrl,
      summary,
      content,
      pinned: Boolean(payload.pinned),
    });
  }

  return fetchAppwriteNews();
}

export async function appwriteDeleteNews(id: string): Promise<NewsArticle[]> {
  const { databases } = requireAppwrite();
  await databases.deleteDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, id);
  return fetchAppwriteNews();
}

export async function appwriteSaveStatus(status: SiteStatusConfig): Promise<SiteStatusConfig> {
  const { databases } = requireAppwrite();
  const data = {
    online: Boolean(status.online),
    maintenance: Boolean(status.maintenance),
    maintenanceMessage: clampText(status.maintenanceMessage, 300),
    estimatedReturn: clampText(status.estimatedReturn, 80),
    latestVersion: clampText(status.latestVersion || '1.0.0', 32),
    minimumVersion: clampText(status.minimumVersion || '1.0.0', 32),
  };
  try {
    await databases.updateDocument(
      APPWRITE_DATABASE_ID,
      APPWRITE_COLLECTIONS.status,
      APPWRITE_STATUS_DOC_ID,
      data
    );
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code: unknown }).code) : 0;
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (code === 404 || msg.includes('not found')) {
      await databases.createDocument(
        APPWRITE_DATABASE_ID,
        APPWRITE_COLLECTIONS.status,
        APPWRITE_STATUS_DOC_ID,
        data
      );
    } else {
      throw err;
    }
  }
  return status;
}

export async function appwriteSeedFromStatic(): Promise<{ releasesCount: number; newsCount: number }> {
  const { databases } = requireAppwrite();
  let releasesCount = 0;
  let newsCount = 0;

  const [relRes, newsRes] = await Promise.all([
    fetch('./data/releases.json', { cache: 'no-cache' }),
    fetch('./data/news.json', { cache: 'no-cache' }),
  ]);

  if (relRes.ok) {
    const items = (await relRes.json()) as LauncherRelease[];
    for (const item of items.slice(0, 10)) {
      const downloadUrl = normalizeHttpUrl(item.downloadUrl, false);
      if (!downloadUrl) continue;
      const docId = sanitizeDocId(item.version, 'rel');
      const sizeBytes = Math.max(0, Math.round(item.fileSizeBytes || 0));
      const data: Record<string, unknown> = {
        version: clampText(item.version, 32),
        name: clampText(item.name || `KOMA Launcher ${item.version}`, 120),
        channel: item.channel === 'beta' ? 'beta' : 'stable',
        releaseDate: clampText(item.releaseDate || new Date().toISOString().slice(0, 10), 32),
        releaseDateFa: clampText(item.releaseDateFa || formatPersianDate(new Date()), 60),
        fileName: clampText(item.fileName || 'KOMA-Launcher-Setup.exe', 120),
        ...(sizeBytes > 0 ? { fileSizeBytes: sizeBytes } : {}),
        fileSizeLabel: clampText(item.fileSizeLabel || 'GitHub Releases', 80),
        os: clampText(item.os || 'Windows 10 / 11 (x64)', 80),
        downloadUrl,
        sha256: clampText(item.sha256 || '', 128),
        mandatory: Boolean(item.mandatory),
        isLatest: Boolean(item.isLatest),
        changelog: parseLines(item.changelog || [], 40, 300),
      };
      try {
        await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
      } catch (err) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code: unknown }).code) : 0;
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (code === 404 || msg.includes('not found')) {
          await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
        } else {
          throw err;
        }
      }
      releasesCount++;
    }
  }

  if (newsRes.ok) {
    const items = (await newsRes.json()) as NewsArticle[];
    for (const item of items.slice(0, 10)) {
      const content = parseParagraphs(item.content || [], 60, 4000);
      if (content.length === 0) continue;
      const docId = sanitizeDocId(item.id || item.slug, 'news');
      const data = {
        slug: clampText(item.slug || docId, 120),
        title: clampText(item.title, 200),
        category: clampText(item.category || 'اطلاعیه', 60),
        author: clampText(item.author || 'تیم KOMA', 80),
        date: clampText(item.date || new Date().toISOString().slice(0, 10), 32),
        dateFa: clampText(item.dateFa || formatPersianDate(new Date()), 60),
        readTime: clampText(item.readTime || '۲ دقیقه', 40),
        imageUrl: normalizeHttpUrl(item.imageUrl || '', true),
        summary: clampText(item.summary, 500),
        content,
        pinned: Boolean(item.pinned),
      };
      try {
        await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, data);
      } catch (err) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code: unknown }).code) : 0;
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (code === 404 || msg.includes('not found')) {
          await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, data);
        } else {
          throw err;
        }
      }
      newsCount++;
    }
  }

  return { releasesCount, newsCount };
}
