import type { LauncherRelease, NewsArticle, SiteStatusConfig, WebUser } from './types';

export const DEFAULT_GITHUB_REPO =
  ((import.meta.env.VITE_GITHUB_REPO as string | undefined) || '').trim() ||
  'mahdyuugglandy/komalauncher';

export const DEFAULT_GITHUB_BRANCH = 'main';

const SESSION_KEY = 'koma_gh_admin_session';

export interface GitHubSession {
  token: string;
  repo: string;
  branch: string;
  user: WebUser;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function formatPersianDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function sanitizeRepo(raw: string): string {
  const cleaned = raw.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleaned)) {
    throw new Error('نام مخزن معتبر نیست (مثال صحیح: mahdyuugglandy/komalauncher).');
  }
  return cleaned;
}

function sanitizeId(raw: string, prefix: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!cleaned) return `${prefix}-${Date.now()}`;
  return cleaned.startsWith(`${prefix}-`) ? cleaned.slice(0, 80) : `${prefix}-${cleaned}`.slice(0, 80);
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

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

function parseGitHubError(status: number, bodyText: string): string {
  if (status === 401) {
    return 'توکن گیتهاب نامعتبر است یا منقضی شده.';
  }
  if (status === 403) {
    return 'این توکن مجوز ویرایش فایل‌های مخزن (Contents: Read and write) را ندارد.';
  }
  if (status === 404) {
    return 'مخزن یا فایل مورد نظر پیدا نشد. نام مخزن و دسترسی توکن را بررسی کن.';
  }
  if (status === 409) {
    return 'فایل همزمان تغییر کرده است. صفحه را رفرش کن و دوباره ذخیره بزن.';
  }
  try {
    const parsed = JSON.parse(bodyText) as { message?: string };
    if (parsed.message) return `خطای گیتهاب (${status}): ${parsed.message}`;
  } catch {
    // ignore
  }
  return `درخواست به گیتهاب ناموفق بود (کد ${status}).`;
}

export function loadSavedGitHubSession(): GitHubSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitHubSession;
    if (parsed?.token && parsed?.repo && parsed?.user?.id) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveGitHubSession(session: GitHubSession, rememberInBrowser: boolean): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    const serialized = JSON.stringify(session);
    if (rememberInBrowser) {
      localStorage.setItem(SESSION_KEY, serialized);
    } else {
      sessionStorage.setItem(SESSION_KEY, serialized);
    }
  } catch {
    // ignore
  }
}

export function clearGitHubSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function loginWithGitHubToken(
  rawToken: string,
  rawRepo: string,
  rememberInBrowser: boolean
): Promise<GitHubSession> {
  const token = rawToken.trim();
  if (!token) {
    throw new Error('لطفاً توکن شخصی گیتهاب (Personal Access Token) را وارد کن.');
  }
  const repo = sanitizeRepo(rawRepo || DEFAULT_GITHUB_REPO);

  const userRes = await fetch('https://api.github.com/user', {
    headers: ghHeaders(token),
  });
  if (!userRes.ok) {
    throw new Error(parseGitHubError(userRes.status, await userRes.text()));
  }
  const ghUser = (await userRes.json()) as {
    id: number;
    login: string;
    name?: string | null;
    email?: string | null;
    created_at?: string;
  };

  const repoRes = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: ghHeaders(token),
  });
  if (!repoRes.ok) {
    throw new Error(parseGitHubError(repoRes.status, await repoRes.text()));
  }
  const repoInfo = (await repoRes.json()) as {
    default_branch?: string;
    permissions?: { admin?: boolean; push?: boolean; pull?: boolean };
  };

  if (repoInfo.permissions && !repoInfo.permissions.push && !repoInfo.permissions.admin) {
    throw new Error(`حساب @${ghUser.login} دسترسی نوشتن روی مخزن ${repo} را ندارد.`);
  }

  const branch = repoInfo.default_branch || DEFAULT_GITHUB_BRANCH;
  const createdIso = ghUser.created_at || new Date().toISOString();
  const session: GitHubSession = {
    token,
    repo,
    branch,
    user: {
      id: String(ghUser.id),
      username: ghUser.name?.trim() || ghUser.login,
      email: ghUser.email || `@${ghUser.login}`,
      role: 'ADMIN',
      createdAt: createdIso,
      createdAtFa: formatPersianDate(new Date(createdIso)),
      provider: 'github',
    },
  };

  saveGitHubSession(session, rememberInBrowser);
  return session;
}

async function readRepoJsonFile<T>(
  session: GitHubSession,
  filePath: string
): Promise<{ data: T | null; sha: string | null }> {
  const url = `https://api.github.com/repos/${session.repo}/contents/${filePath}?ref=${encodeURIComponent(
    session.branch
  )}`;
  const res = await fetch(url, {
    headers: ghHeaders(session.token),
    cache: 'no-cache',
  });
  if (res.status === 404) {
    return { data: null, sha: null };
  }
  if (!res.ok) {
    throw new Error(parseGitHubError(res.status, await res.text()));
  }
  const body = (await res.json()) as { content?: string; sha?: string };
  if (!body.content || !body.sha) {
    return { data: null, sha: body.sha || null };
  }
  const text = base64ToUtf8(body.content);
  return { data: JSON.parse(text) as T, sha: body.sha };
}

async function writeRepoJsonFile<T>(
  session: GitHubSession,
  filePath: string,
  data: T,
  commitMessage: string
): Promise<void> {
  const existing = await readRepoJsonFile<T>(session, filePath);
  const pretty = `${JSON.stringify(data, null, 2)}\n`;
  const url = `https://api.github.com/repos/${session.repo}/contents/${filePath}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: ghHeaders(session.token),
    body: JSON.stringify({
      message: commitMessage,
      content: utf8ToBase64(pretty),
      branch: session.branch,
      ...(existing.sha ? { sha: existing.sha } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(parseGitHubError(res.status, await res.text()));
  }
}

export async function ghFetchReleases(session: GitHubSession): Promise<LauncherRelease[]> {
  const file = await readRepoJsonFile<LauncherRelease[]>(session, 'public/data/releases.json');
  return Array.isArray(file.data) ? file.data : [];
}

export async function ghFetchNews(session: GitHubSession): Promise<NewsArticle[]> {
  const file = await readRepoJsonFile<NewsArticle[]>(session, 'public/data/news.json');
  return Array.isArray(file.data) ? file.data : [];
}

export async function ghFetchStatus(session: GitHubSession): Promise<SiteStatusConfig | null> {
  const file = await readRepoJsonFile<Record<string, unknown>>(session, 'public/data/status.json');
  if (!file.data) return null;
  return {
    online: file.data.online !== false,
    maintenance: Boolean(file.data.maintenance),
    maintenanceMessage: String(file.data.maintenanceMessage || ''),
    estimatedReturn: String(file.data.estimatedReturn || ''),
    latestVersion: String(file.data.latestVersion || '1.0.0'),
    minimumVersion: String(file.data.minimumVersion || '1.0.0'),
  };
}

export async function ghCreateRelease(
  session: GitHubSession,
  payload: {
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
  }
): Promise<LauncherRelease[]> {
  const version = payload.version.trim();
  if (!/^\d+\.\d+(\.\d+){1,2}([\-+][a-zA-Z0-9._]+)?$/.test(version)) {
    throw new Error('شماره نسخه معتبر نیست (مثال صحیح: 1.0.3 یا 1.0.3.1).');
  }
  const downloadUrl = normalizeHttpUrl(payload.downloadUrl, false);
  if (!downloadUrl) {
    throw new Error('لینک دانلود باید با https:// یا http:// شروع شود.');
  }

  const current = await ghFetchReleases(session);
  const now = new Date();
  const isLatest = payload.isLatest !== false;
  const id = sanitizeId(version, 'rel');
  const changelog = payload.changelog
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const newRelease: LauncherRelease = {
    id,
    version,
    name: payload.name?.trim() || `KOMA Launcher ${version}`,
    channel: payload.channel === 'beta' ? 'beta' : 'stable',
    releaseDate: now.toISOString().slice(0, 10),
    releaseDateFa: formatPersianDate(now),
    fileName: payload.fileName?.trim() || 'KOMA-Launcher-Setup.exe',
    fileSizeBytes: Math.max(0, Math.round(payload.fileSizeBytes || 0)),
    fileSizeLabel: payload.fileSizeLabel?.trim() || 'GitHub Releases',
    os: payload.os?.trim() || 'Windows 10 / 11 (x64)',
    downloadUrl,
    sha256: payload.sha256?.trim() || '',
    mandatory: Boolean(payload.mandatory),
    isLatest,
    changelog: changelog.length > 0 ? changelog : [`انتشار نسخه ${version} لانچر KOMA`],
  };

  const next = [
    newRelease,
    ...current
      .filter((r) => r.id !== id && r.version !== version)
      .map((r) => (isLatest ? { ...r, isLatest: false } : r)),
  ];

  await writeRepoJsonFile(
    session,
    'public/data/releases.json',
    next,
    `Release KOMA Launcher ${version}`
  );
  return next;
}

export async function ghDeleteRelease(
  session: GitHubSession,
  id: string
): Promise<LauncherRelease[]> {
  const current = await ghFetchReleases(session);
  const remaining = current.filter((r) => r.id !== id);
  if (remaining.length > 0 && !remaining.some((r) => r.isLatest)) {
    remaining[0] = { ...remaining[0], isLatest: true };
  }
  await writeRepoJsonFile(
    session,
    'public/data/releases.json',
    remaining,
    `Remove release ${id}`
  );
  return remaining;
}

export async function ghSaveNews(
  session: GitHubSession,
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
  const title = payload.title.trim();
  const summary = payload.summary.trim();
  const content = payload.content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!title || !summary || content.length === 0) {
    throw new Error('عنوان، خلاصه و متن کامل خبر الزامی هستند.');
  }

  const current = await ghFetchNews(session);
  const now = new Date();
  const imageUrl = normalizeHttpUrl(payload.imageUrl || '', true);

  let next: NewsArticle[];
  if (editingId) {
    next = current.map((item) =>
      item.id === editingId
        ? {
            ...item,
            title,
            category: payload.category?.trim() || 'اطلاعیه',
            imageUrl,
            summary,
            content,
            pinned: Boolean(payload.pinned),
          }
        : item
    );
  } else {
    const id = sanitizeId(String(now.getTime()), 'news');
    const article: NewsArticle = {
      id,
      slug: sanitizeId(title, 'post').toLowerCase(),
      title,
      category: payload.category?.trim() || 'اطلاعیه',
      author: 'تیم KOMA',
      date: now.toISOString().slice(0, 10),
      dateFa: formatPersianDate(now),
      readTime: `${Math.max(1, Math.ceil(content.join(' ').split(/\s+/).length / 180))} دقیقه`,
      imageUrl,
      summary,
      content,
      pinned: Boolean(payload.pinned),
    };
    next = [article, ...current];
  }

  next.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.date.localeCompare(a.date);
  });

  await writeRepoJsonFile(
    session,
    'public/data/news.json',
    next,
    editingId ? `Update news: ${editingId}` : `Add news: ${title.slice(0, 50)}`
  );
  return next;
}

export async function ghDeleteNews(
  session: GitHubSession,
  id: string
): Promise<NewsArticle[]> {
  const current = await ghFetchNews(session);
  const next = current.filter((n) => n.id !== id);
  await writeRepoJsonFile(session, 'public/data/news.json', next, `Delete news: ${id}`);
  return next;
}

export async function ghSaveStatus(
  session: GitHubSession,
  status: SiteStatusConfig
): Promise<SiteStatusConfig> {
  const existing = await readRepoJsonFile<Record<string, unknown>>(session, 'public/data/status.json');
  const nextPayload = {
    ...(existing.data || {}),
    online: Boolean(status.online),
    apiVersion: String(existing.data?.apiVersion || '1.0.0'),
    maintenance: Boolean(status.maintenance),
    maintenanceMessage: status.maintenanceMessage.trim(),
    estimatedReturn: status.estimatedReturn.trim(),
    latestVersion: status.latestVersion.trim() || '1.0.0',
    minimumVersion: status.minimumVersion.trim() || '1.0.0',
    channel: String(existing.data?.channel || 'stable'),
    manifestUrl: String(
      existing.data?.manifestUrl ||
        `https://${session.repo.split('/')[0]}.github.io/${session.repo.split('/')[1]}/data/manifest.json`
    ),
    releasesUrl: String(
      existing.data?.releasesUrl ||
        `https://${session.repo.split('/')[0]}.github.io/${session.repo.split('/')[1]}/data/releases.json`
    ),
  };

  await writeRepoJsonFile(
    session,
    'public/data/status.json',
    nextPayload,
    status.maintenance ? 'Enable maintenance mode' : 'Update launcher status'
  );
  return status;
}
