import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  OWNER_EMAIL,
} from './firebase';
import type {
  LauncherRelease,
  NewsArticle,
  SiteStatusConfig,
  UserRole,
  WebUser,
} from './types';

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

function sanitizeDocId(raw: string, prefix: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (!cleaned) {
    return `${prefix}-${Date.now()}`;
  }
  return `${prefix}-${cleaned}`.slice(0, 80);
}

function clampText(raw: string, maxLen: number): string {
  return raw.trim().slice(0, maxLen);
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

function normalizeHttpUrl(raw: string, allowRelative = false): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (allowRelative && trimmed.startsWith('./')) {
    return trimmed.slice(0, 500);
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString().slice(0, 500);
    }
  } catch {
    return '';
  }
  return '';
}

function isVerifiedOwner(firebaseUser: FirebaseUser): boolean {
  return (
    Boolean(firebaseUser.emailVerified) &&
    (firebaseUser.email || '').toLowerCase() === OWNER_EMAIL
  );
}

async function resolveIsAdmin(firebaseUser: FirebaseUser): Promise<boolean> {
  if (!firebaseUser.emailVerified) return false;
  if (isVerifiedOwner(firebaseUser)) return true;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

export async function syncFirebaseUserProfile(firebaseUser: FirebaseUser): Promise<WebUser> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const userRef = doc(db, 'users', uid);

  let username = clampText(
    firebaseUser.displayName || email.split('@')[0] || 'کاربر KOMA',
    60
  );
  if (username.length < 2) username = 'کاربر';
  const now = new Date();
  let createdAtIso = now.toISOString();
  let createdAtFa = formatPersianDate(now);

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      if (typeof data.username === 'string' && data.username.trim().length >= 2) {
        username = data.username.trim();
      }
      if (typeof data.createdAtFa === 'string' && data.createdAtFa.trim()) {
        createdAtFa = data.createdAtFa;
      }
      if (data.createdAt?.toDate) {
        createdAtIso = data.createdAt.toDate().toISOString();
      }
    } else if (firebaseUser.emailVerified && email) {
      await setDoc(userRef, {
        uid,
        username,
        email: clampText(email, 160),
        role: 'USER',
        createdAtFa: clampText(createdAtFa, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  const admin = await resolveIsAdmin(firebaseUser);
  return {
    id: uid,
    username,
    email,
    role: admin ? 'ADMIN' : 'USER',
    createdAt: createdAtIso,
    createdAtFa,
    provider: 'google',
  };
}

export async function signInWithGoogleCloud(): Promise<WebUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  return syncFirebaseUserProfile(cred.user);
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export async function updateCloudUsername(uid: string, username: string): Promise<string> {
  const cleaned = clampText(username, 60);
  if (cleaned.length < 2) {
    throw new Error('نام کاربری باید حداقل ۲ کاراکتر باشد.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      username: cleaned,
      updatedAt: serverTimestamp(),
    });
    return cleaned;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudReleases(): Promise<LauncherRelease[]> {
  try {
    const q = query(collection(db, 'releases'), limit(50));
    const snap = await getDocs(q);
    const items: LauncherRelease[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        version: String(data.version || '1.0.0'),
        name: String(data.name || `KOMA Launcher ${data.version || ''}`),
        channel: data.channel === 'beta' ? 'beta' : 'stable',
        releaseDate: String(data.releaseDate || ''),
        releaseDateFa: String(data.releaseDateFa || ''),
        fileName: String(data.fileName || 'KOMA-Launcher-Setup.exe'),
        fileSizeBytes: typeof data.fileSizeBytes === 'number' ? data.fileSizeBytes : 0,
        fileSizeLabel: String(data.fileSizeLabel || ''),
        os: String(data.os || 'Windows 10 / 11 (x64)'),
        downloadUrl: String(data.downloadUrl || ''),
        sha256: String(data.sha256 || ''),
        mandatory: Boolean(data.mandatory),
        isLatest: Boolean(data.isLatest),
        changelog: Array.isArray(data.changelog) ? data.changelog.map(String) : [],
      };
    });
    items.sort((a, b) => {
      if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
      return b.releaseDate.localeCompare(a.releaseDate) || b.version.localeCompare(a.version, undefined, { numeric: true });
    });
    return items;
  } catch (error) {
    console.warn('Could not read releases from Firestore:', error);
    return [];
  }
}

export async function fetchCloudNews(): Promise<NewsArticle[]> {
  try {
    const q = query(collection(db, 'news'), limit(50));
    const snap = await getDocs(q);
    const items: NewsArticle[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        slug: String(data.slug || d.id),
        title: String(data.title || ''),
        category: String(data.category || 'اطلاعیه'),
        author: String(data.author || 'تیم KOMA'),
        date: String(data.date || ''),
        dateFa: String(data.dateFa || ''),
        readTime: String(data.readTime || '۲ دقیقه'),
        imageUrl: String(data.imageUrl || ''),
        summary: String(data.summary || ''),
        content: Array.isArray(data.content) ? data.content.map(String) : [],
        pinned: Boolean(data.pinned),
      };
    });
    items.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.date.localeCompare(a.date);
    });
    return items;
  } catch (error) {
    console.warn('Could not read news from Firestore:', error);
    return [];
  }
}

export async function fetchCloudStatus(): Promise<SiteStatusConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'status'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      online: Boolean(data.online),
      maintenance: Boolean(data.maintenance),
      maintenanceMessage: String(data.maintenanceMessage || ''),
      estimatedReturn: String(data.estimatedReturn || ''),
      latestVersion: String(data.latestVersion || '1.0.0'),
      minimumVersion: String(data.minimumVersion || '1.0.0'),
    };
  } catch {
    return null;
  }
}

export async function adminCloudCreateRelease(
  authorUid: string,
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
    changelog: string | string[];
  }
): Promise<LauncherRelease> {
  const version = clampText(payload.version, 32);
  if (!/^\d+\.\d+\.\d+([\-+][a-zA-Z0-9._]+)?$/.test(version)) {
    throw new Error('شماره نسخه معتبر نیست (مثال صحیح: 1.0.1).');
  }
  const downloadUrl = normalizeHttpUrl(payload.downloadUrl, false);
  if (!downloadUrl) {
    throw new Error('لینک دانلود باید با https:// یا http:// شروع شود.');
  }
  const id = sanitizeDocId(version, 'rel');
  const now = new Date();
  const isLatest = payload.isLatest !== false;
  const changelog = parseLines(payload.changelog, 40, 300);

  const releaseDoc = {
    id,
    version,
    name: clampText(payload.name || `KOMA Launcher ${version}`, 120),
    channel: payload.channel === 'beta' ? ('beta' as const) : ('stable' as const),
    releaseDate: now.toISOString().slice(0, 10),
    releaseDateFa: clampText(formatPersianDate(now), 60),
    fileName: clampText(payload.fileName || 'KOMA-Launcher-Setup.exe', 120),
    fileSizeBytes: Math.max(0, Math.min(10737418240, Math.round(payload.fileSizeBytes || 0))),
    fileSizeLabel: clampText(payload.fileSizeLabel || 'GitHub Releases', 80),
    os: clampText(payload.os || 'Windows 10 / 11 (x64)', 80),
    downloadUrl,
    sha256: clampText(payload.sha256 || '', 128),
    mandatory: Boolean(payload.mandatory),
    isLatest,
    changelog,
    authorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (isLatest) {
      const existingSnap = await getDocs(query(collection(db, 'releases'), limit(50)));
      existingSnap.docs.forEach((docSnap) => {
        if (docSnap.id !== id && docSnap.data().isLatest === true) {
          batch.update(docSnap.ref, {
            isLatest: false,
            updatedAt: serverTimestamp(),
          });
        }
      });
    }
    batch.set(doc(db, 'releases', id), releaseDoc);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `releases/${id}`);
  }

  return {
    id: releaseDoc.id,
    version: releaseDoc.version,
    name: releaseDoc.name,
    channel: releaseDoc.channel,
    releaseDate: releaseDoc.releaseDate,
    releaseDateFa: releaseDoc.releaseDateFa,
    fileName: releaseDoc.fileName,
    fileSizeBytes: releaseDoc.fileSizeBytes,
    fileSizeLabel: releaseDoc.fileSizeLabel,
    os: releaseDoc.os,
    downloadUrl: releaseDoc.downloadUrl,
    sha256: releaseDoc.sha256,
    mandatory: releaseDoc.mandatory,
    isLatest: releaseDoc.isLatest,
    changelog: releaseDoc.changelog,
  };
}

export async function adminCloudDeleteRelease(id: string): Promise<void> {
  const path = `releases/${id}`;
  try {
    await deleteDoc(doc(db, 'releases', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminCloudCreateNews(
  authorUid: string,
  payload: {
    title: string;
    category?: string;
    author?: string;
    readTime?: string;
    imageUrl?: string;
    summary: string;
    content: string | string[];
    pinned?: boolean;
  }
): Promise<NewsArticle> {
  const title = clampText(payload.title, 200);
  const summary = clampText(payload.summary, 500);
  const content = parseParagraphs(payload.content, 60, 4000);
  if (!title || !summary || content.length === 0) {
    throw new Error('عنوان، خلاصه و متن خبر الزامی هستند.');
  }
  const now = new Date();
  const id = sanitizeDocId(`${now.getTime()}`, 'news');
  const slug = sanitizeDocId(title, 'post').toLowerCase();
  const imageUrl = normalizeHttpUrl(payload.imageUrl || '', true);

  const newsDoc = {
    id,
    slug: clampText(slug, 120),
    title,
    category: clampText(payload.category || 'اطلاعیه', 60),
    author: clampText(payload.author || 'تیم KOMA', 80),
    date: now.toISOString().slice(0, 10),
    dateFa: clampText(formatPersianDate(now), 60),
    readTime: clampText(payload.readTime || '۲ دقیقه', 40),
    imageUrl,
    summary,
    content,
    pinned: Boolean(payload.pinned),
    authorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'news', id), newsDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `news/${id}`);
  }

  return {
    id: newsDoc.id,
    slug: newsDoc.slug,
    title: newsDoc.title,
    category: newsDoc.category,
    author: newsDoc.author,
    date: newsDoc.date,
    dateFa: newsDoc.dateFa,
    readTime: newsDoc.readTime,
    imageUrl: newsDoc.imageUrl,
    summary: newsDoc.summary,
    content: newsDoc.content,
    pinned: newsDoc.pinned,
  };
}

export async function adminCloudUpdateNews(
  id: string,
  payload: {
    title: string;
    category?: string;
    imageUrl?: string;
    summary: string;
    content: string | string[];
    pinned?: boolean;
  }
): Promise<void> {
  const title = clampText(payload.title, 200);
  const summary = clampText(payload.summary, 500);
  const content = parseParagraphs(payload.content, 60, 4000);
  if (!title || !summary || content.length === 0) {
    throw new Error('عنوان، خلاصه و متن خبر الزامی هستند.');
  }
  const imageUrl = normalizeHttpUrl(payload.imageUrl || '', true);
  const path = `news/${id}`;
  try {
    await updateDoc(doc(db, 'news', id), {
      title,
      category: clampText(payload.category || 'اطلاعیه', 60),
      imageUrl,
      summary,
      content,
      pinned: Boolean(payload.pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminCloudDeleteNews(id: string): Promise<void> {
  const path = `news/${id}`;
  try {
    await deleteDoc(doc(db, 'news', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminCloudListUsers(): Promise<WebUser[]> {
  try {
    const [usersSnap, adminsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'admins'), limit(100))),
    ]);
    const adminIds = new Set(adminsSnap.docs.map((d) => d.id));
    return usersSnap.docs.map((d) => {
      const data = d.data();
      const email = String(data.email || '');
      const isOwner = email.toLowerCase() === OWNER_EMAIL;
      const effectiveRole: UserRole =
        isOwner || adminIds.has(d.id) ? 'ADMIN' : 'USER';
      return {
        id: d.id,
        username: String(data.username || ''),
        email,
        role: effectiveRole,
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : '',
        createdAtFa: String(data.createdAtFa || ''),
        provider: 'google',
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminCloudSetUserRole(
  currentAdminUid: string,
  targetUser: WebUser,
  nextRole: UserRole
): Promise<void> {
  if (targetUser.email.toLowerCase() === OWNER_EMAIL && nextRole !== 'ADMIN') {
    throw new Error('امکان لغو دسترسی مالک اصلی سیستم وجود ندارد.');
  }
  const path = `users/${targetUser.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.id), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    const adminRef = doc(db, 'admins', targetUser.id);
    if (nextRole === 'ADMIN') {
      batch.set(adminRef, {
        uid: targetUser.id,
        email: clampText(targetUser.email, 160),
        grantedBy: currentAdminUid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.delete(adminRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminCloudSaveStatus(
  adminUid: string,
  payload: SiteStatusConfig
): Promise<void> {
  const path = 'settings/status';
  try {
    await setDoc(doc(db, 'settings', 'status'), {
      online: Boolean(payload.online),
      maintenance: Boolean(payload.maintenance),
      maintenanceMessage: clampText(payload.maintenanceMessage, 300),
      estimatedReturn: clampText(payload.estimatedReturn, 80),
      latestVersion: clampText(payload.latestVersion || '1.0.0', 32),
      minimumVersion: clampText(payload.minimumVersion || '1.0.0', 32),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminCloudSeedFromStatic(authorUid: string): Promise<{ releasesCount: number; newsCount: number }> {
  let releasesCount = 0;
  let newsCount = 0;

  const [relRes, newsRes] = await Promise.all([
    fetch('./data/releases.json', { cache: 'no-cache' }),
    fetch('./data/news.json', { cache: 'no-cache' }),
  ]);

  const batch = writeBatch(db);
  if (relRes.ok) {
    const items = (await relRes.json()) as LauncherRelease[];
    items.slice(0, 5).forEach((item) => {
      const id = sanitizeDocId(item.version, 'rel');
      const downloadUrl = normalizeHttpUrl(item.downloadUrl, false);
      if (!downloadUrl) return;
      batch.set(doc(db, 'releases', id), {
        id,
        version: clampText(item.version, 32),
        name: clampText(item.name || `KOMA Launcher ${item.version}`, 120),
        channel: item.channel === 'beta' ? 'beta' : 'stable',
        releaseDate: clampText(item.releaseDate || new Date().toISOString().slice(0, 10), 32),
        releaseDateFa: clampText(item.releaseDateFa || formatPersianDate(new Date()), 60),
        fileName: clampText(item.fileName || 'KOMA-Launcher-Setup.exe', 120),
        fileSizeBytes: Math.max(0, Math.round(item.fileSizeBytes || 0)),
        fileSizeLabel: clampText(item.fileSizeLabel || 'GitHub Releases', 80),
        os: clampText(item.os || 'Windows 10 / 11 (x64)', 80),
        downloadUrl,
        sha256: clampText(item.sha256 || '', 128),
        mandatory: Boolean(item.mandatory),
        isLatest: Boolean(item.isLatest),
        changelog: parseLines(item.changelog || [], 40, 300),
        authorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      releasesCount++;
    });
  }
  if (newsRes.ok) {
    const items = (await newsRes.json()) as NewsArticle[];
    items.slice(0, 5).forEach((item) => {
      const id = sanitizeDocId(item.id || item.slug, 'news');
      const content = parseParagraphs(item.content || [], 60, 4000);
      if (content.length === 0) return;
      batch.set(doc(db, 'news', id), {
        id,
        slug: clampText(item.slug || id, 120),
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
        authorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      newsCount++;
    });
  }

  try {
    if (releasesCount > 0 || newsCount > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed');
  }

  return { releasesCount, newsCount };
}
