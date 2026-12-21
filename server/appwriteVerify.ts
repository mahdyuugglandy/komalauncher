import type { Request } from 'express';

export interface VerifiedActor {
  id: string;
  username: string;
  email: string;
  role: 'USER' | 'ADMIN';
  provider: 'api' | 'appwrite';
}

const DEFAULT_APPWRITE_ENDPOINT = 'https://sgp.cloud.appwrite.io/v1';
const DEFAULT_APPWRITE_PROJECT_ID = '6b27c21f000868e9a7bc';
const ADMIN_TEAM_ID = 'admins';

function getAppwriteConfig() {
  const endpoint = (
    process.env.APPWRITE_ENDPOINT ||
    process.env.VITE_APPWRITE_ENDPOINT ||
    DEFAULT_APPWRITE_ENDPOINT
  )
    .trim()
    .replace(/\/+$/, '');
  const projectId = (
    process.env.APPWRITE_PROJECT_ID ||
    process.env.VITE_APPWRITE_PROJECT_ID ||
    DEFAULT_APPWRITE_PROJECT_ID
  ).trim();
  return { endpoint, projectId };
}

interface CachedJwtEntry {
  actor: VerifiedActor;
  expiresAt: number;
}

// Short cache (60s) to avoid hammering Appwrite on burst reads while staying fresh
const jwtCache = new Map<string, CachedJwtEntry>();

/**
 * Verifies an existing Appwrite user JWT directly against Appwrite's official /account API.
 * Never trusts client-provided userId, email, or role fields.
 */
export async function verifyAppwriteJwt(req: Request): Promise<VerifiedActor | null> {
  const rawJwt = typeof req.headers['x-appwrite-jwt'] === 'string'
    ? req.headers['x-appwrite-jwt'].trim()
    : '';
  if (!rawJwt || rawJwt.length < 20 || rawJwt.length > 4096) return null;

  const cached = jwtCache.get(rawJwt);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.actor;
  }

  const { endpoint, projectId } = getAppwriteConfig();
  if (!endpoint || !projectId) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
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
    const account = (await accountRes.json()) as {
      $id?: string;
      name?: string;
      email?: string;
      labels?: unknown;
    };
    if (!account.$id || !account.email) return null;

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
          const teamData = (await teamsRes.json()) as { teams?: Array<{ $id?: string }> };
          if (Array.isArray(teamData.teams) && teamData.teams.some((t) => t.$id === ADMIN_TEAM_ID)) {
            isAdmin = true;
          }
        }
      } catch {
        // Non-fatal: label check already ran
      }
    }

    const actor: VerifiedActor = {
      id: `aw:${account.$id}`,
      username: (account.name || account.email.split('@')[0] || 'KOMA Player').trim().slice(0, 60),
      email: account.email.trim().toLowerCase(),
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
