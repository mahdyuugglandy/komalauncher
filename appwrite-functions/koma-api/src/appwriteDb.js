import { ADMIN_TEAM_ID, APPWRITE_TIMEOUT_MS, getRuntimeConfig } from './config.js';
import { getHeader } from './utils.js';

const jwtCache = new Map();

export class AppwriteHttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppwriteHttpError';
    this.status = status;
    this.code = code;
  }
}

export function isNotFoundError(err) {
  if (!err) return false;
  if (err.status === 404) return true;
  const msg = String(err.message || '').toLowerCase();
  return msg.includes('could not be found') || msg.includes('not found');
}

export function isMissingTableError(err) {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (msg.includes('collection') || msg.includes('table')) && msg.includes('could not be found');
}

function buildQueryJson(method, attribute, values) {
  if (method === 'limit' || method === 'offset') {
    return JSON.stringify({ method, values: [values] });
  }
  if (method === 'orderDesc' || method === 'orderAsc') {
    return JSON.stringify({ method, attribute });
  }
  return JSON.stringify({
    method,
    attribute,
    values: Array.isArray(values) ? values : [values],
  });
}

export const Q = {
  equal: (attribute, values) => buildQueryJson('equal', attribute, values),
  limit: (n) => buildQueryJson('limit', undefined, n),
  offset: (n) => buildQueryJson('offset', undefined, n),
  orderDesc: (attribute) => buildQueryJson('orderDesc', attribute),
  lessThanEqual: (attribute, value) => buildQueryJson('lessThanEqual', attribute, value),
};

async function appwriteFetch(path, options = {}, overrideHeaders = {}) {
  const cfg = getRuntimeConfig();
  if (!cfg.endpoint || !cfg.projectId || !cfg.apiKey) {
    throw new AppwriteHttpError(
      503,
      'SERVER_MISCONFIGURED',
      'KOMA_API_KEY یا KOMA_DATABASE_ID در Variables تابع تنظیم نشده است.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APPWRITE_TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.endpoint}${path}`, {
      ...options,
      headers: {
        'X-Appwrite-Project': cfg.projectId,
        'X-Appwrite-Key': cfg.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...overrideHeaders,
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    if (res.status === 204) return null;
    const text = await res.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }

    if (!res.ok) {
      const msg = payload?.message || `Appwrite request failed (${res.status})`;
      const code = payload?.type || `HTTP_${res.status}`;
      throw new AppwriteHttpError(res.status, code, msg);
    }
    return payload;
  } catch (err) {
    if (err instanceof AppwriteHttpError) throw err;
    throw new AppwriteHttpError(502, 'APPWRITE_UNREACHABLE', 'ارتباط با پایگاه‌داده Appwrite برقرار نشد.');
  } finally {
    clearTimeout(timer);
  }
}

export async function listDocuments(tableId, queries = []) {
  const { databaseId } = getRuntimeConfig();
  const params = new URLSearchParams();
  for (const q of queries) {
    params.append('queries[]', q);
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const result = await appwriteFetch(
    `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(tableId)}/documents${suffix}`,
    { method: 'GET' }
  );
  return {
    total: Number(result?.total || 0),
    documents: Array.isArray(result?.documents) ? result.documents : [],
  };
}

export async function listAllDocuments(tableId, baseQueries = [], maxItems = 1500) {
  const all = [];
  const pageSize = 100;
  let offset = 0;
  while (all.length < maxItems) {
    const res = await listDocuments(tableId, [
      ...baseQueries,
      Q.limit(pageSize),
      Q.offset(offset),
    ]);
    if (res.documents.length === 0) break;
    all.push(...res.documents);
    if (res.documents.length < pageSize || all.length >= res.total) break;
    offset += pageSize;
  }
  return all;
}

export async function getDocument(tableId, documentId) {
  const { databaseId } = getRuntimeConfig();
  return appwriteFetch(
    `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(tableId)}/documents/${encodeURIComponent(documentId)}`,
    { method: 'GET' }
  );
}

export async function createDocument(tableId, documentId, data) {
  const { databaseId } = getRuntimeConfig();
  return appwriteFetch(
    `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(tableId)}/documents`,
    {
      method: 'POST',
      body: JSON.stringify({ documentId, data }),
    }
  );
}

export async function updateDocument(tableId, documentId, data) {
  const { databaseId } = getRuntimeConfig();
  return appwriteFetch(
    `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(tableId)}/documents/${encodeURIComponent(documentId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ data }),
    }
  );
}

export async function upsertDocument(tableId, documentId, data) {
  try {
    return await updateDocument(tableId, documentId, data);
  } catch (err) {
    if (isNotFoundError(err) && !isMissingTableError(err)) {
      return await createDocument(tableId, documentId, data);
    }
    throw err;
  }
}

export async function deleteDocument(tableId, documentId) {
  const { databaseId } = getRuntimeConfig();
  return appwriteFetch(
    `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(tableId)}/documents/${encodeURIComponent(documentId)}`,
    { method: 'DELETE' }
  );
}

/**
 * Verifies the user's Appwrite JWT directly against Appwrite's /account endpoint.
 * Never trusts client-supplied userId, username, email, or role fields.
 */
export async function verifyUserJwt(req) {
  const rawJwt = getHeader(req, 'x-appwrite-jwt').trim();
  if (!rawJwt || rawJwt.length < 20 || rawJwt.length > 4096) return null;

  const cached = jwtCache.get(rawJwt);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.actor;
  }

  const { endpoint, projectId } = getRuntimeConfig();
  if (!endpoint || !projectId) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APPWRITE_TIMEOUT_MS);
  try {
    const accountRes = await fetch(`${endpoint}/account`, {
      method: 'GET',
      headers: {
        'X-Appwrite-Project': projectId,
        'X-Appwrite-JWT': rawJwt,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!accountRes.ok) {
      jwtCache.delete(rawJwt);
      return null;
    }

    const account = await accountRes.json();
    if (!account?.$id || !account?.email) return null;

    let isAdmin = Array.isArray(account.labels) && account.labels.includes('admin');
    if (!isAdmin) {
      try {
        const teamsRes = await fetch(`${endpoint}/teams`, {
          method: 'GET',
          headers: {
            'X-Appwrite-Project': projectId,
            'X-Appwrite-JWT': rawJwt,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        if (teamsRes.ok) {
          const teamData = await teamsRes.json();
          if (Array.isArray(teamData?.teams) && teamData.teams.some((t) => t?.$id === ADMIN_TEAM_ID)) {
            isAdmin = true;
          }
        }
      } catch {
        // Non-fatal: label check already ran
      }
    }

    const actor = {
      id: `aw:${account.$id}`,
      appwriteUserId: String(account.$id),
      username: String(account.name || account.email.split('@')[0] || 'KOMA Player').trim().slice(0, 60),
      email: String(account.email).trim().toLowerCase(),
      role: isAdmin ? 'ADMIN' : 'USER',
      provider: 'appwrite',
    };

    jwtCache.set(rawJwt, { actor, expiresAt: Date.now() + 60_000 });
    if (jwtCache.size > 500) {
      const now = Date.now();
      for (const [k, v] of jwtCache.entries()) {
        if (v.expiresAt <= now) jwtCache.delete(k);
      }
    }
    return actor;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
