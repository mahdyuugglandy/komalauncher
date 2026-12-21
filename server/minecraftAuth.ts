import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { formatMinecraftUuidDashed } from './storeSchema.ts';

const MS_AUTHORIZE_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize';
const MS_TOKEN_URL = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/token';
const XBL_AUTH_URL = 'https://user.auth.xboxlive.com/user/authenticate';
const XSTS_AUTH_URL = 'https://xsts.auth.xboxlive.com/xsts/authorize';
const MC_LOGIN_URL = 'https://api.minecraftservices.com/authentication/login_with_xbox';
const MC_ENTITLEMENTS_URL = 'https://api.minecraftservices.com/entitlements/mcstore';
const MC_PROFILE_URL = 'https://api.minecraftservices.com/minecraft/profile';

const NONCE_COOKIE_NAME = 'koma_ms_oauth_nonce';
const STATE_TTL_MS = 10 * 60 * 1000;

interface PendingOAuthState {
  userId: string;
  userEmail: string;
  nonceHash: string;
  createdAt: number;
  expiresAt: number;
  targetOrigin: string;
}

export interface VerifiedMinecraftIdentity {
  minecraftUuid: string;
  minecraftUuidNoDash: string;
  minecraftUsername: string;
  avatarUrl: string;
  xboxGamertag?: string;
  verifiedAt: string;
}

const pendingStates = new Map<string, PendingOAuthState>();

function pruneExpiredStates(): void {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
}

export function isMicrosoftOAuthConfigured(): boolean {
  const clientId = (process.env.MICROSOFT_CLIENT_ID || '').trim();
  const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET || '').trim();
  return Boolean(clientId && clientSecret);
}

export function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!raw || raw === 'MY_APP_URL') return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    return '';
  }
  return '';
}

export function getMicrosoftRedirectUri(): string {
  const base = getAppBaseUrl();
  if (!base) return '';
  return `${base}/auth/callback`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function setNonceCookie(res: Response, nonce: string, clear = false): void {
  const isSecure = getAppBaseUrl().startsWith('https://') || process.env.NODE_ENV === 'production';
  const attrs = [
    `${NONCE_COOKIE_NAME}=${clear ? '' : encodeURIComponent(nonce)}`,
    'Path=/auth/callback',
    'HttpOnly',
    'SameSite=None',
    isSecure ? 'Secure' : '',
    clear ? 'Max-Age=0' : 'Max-Age=600',
  ].filter(Boolean);
  res.append('Set-Cookie', attrs.join('; '));
}

export function startMicrosoftOAuth(
  req: Request,
  res: Response,
  user: { id: string; email: string }
): { ok: boolean; url?: string; error?: string; status?: number } {
  if (!isMicrosoftOAuthConfigured()) {
    return {
      ok: false,
      status: 503,
      error:
        'اتصال رسمی مایکروسافت هنوز پیکربندی نشده است. متغیرهای MICROSOFT_CLIENT_ID و MICROSOFT_CLIENT_SECRET را در تنظیمات Secrets سرور اضافه کنید.',
    };
  }
  const redirectUri = getMicrosoftRedirectUri();
  if (!redirectUri) {
    return {
      ok: false,
      status: 503,
      error: 'متغیر محیطی APP_URL روی سرور تنظیم نشده است.',
    };
  }

  pruneExpiredStates();
  const state = crypto.randomBytes(24).toString('base64url');
  const nonce = crypto.randomBytes(24).toString('base64url');
  const appBase = getAppBaseUrl();
  const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
  const allowedList = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const targetOrigin =
    rawOrigin && (rawOrigin === appBase || allowedList.includes(rawOrigin))
      ? rawOrigin
      : appBase;

  pendingStates.set(state, {
    userId: user.id,
    userEmail: user.email,
    nonceHash: sha256Hex(nonce),
    createdAt: Date.now(),
    expiresAt: Date.now() + STATE_TTL_MS,
    targetOrigin,
  });

  setNonceCookie(res, nonce, false);

  const clientId = (process.env.MICROSOFT_CLIENT_ID || '').trim();
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope: 'XboxLive.signin offline_access',
    state,
    prompt: 'select_account',
  });

  return {
    ok: true,
    url: `${MS_AUTHORIZE_URL}?${params.toString()}`,
  };
}

export function consumeOAuthState(
  req: Request,
  res: Response,
  stateParam: string,
  requireCookieNonce = true
): { ok: true; state: PendingOAuthState } | { ok: false; error: string } {
  pruneExpiredStates();
  if (!stateParam || stateParam.length < 16) {
    return { ok: false, error: 'پارامتر امنیتی OAuth (state) نامعتبر است.' };
  }
  const record = pendingStates.get(stateParam);
  pendingStates.delete(stateParam); // Single-use strictly enforced

  if (!record || record.expiresAt <= Date.now()) {
    setNonceCookie(res, '', true);
    return { ok: false, error: 'نشست احراز هویت مایکروسافت منقضی شده است. لطفاً دوباره تلاش کنید.' };
  }

  if (requireCookieNonce) {
    const cookies = parseCookies(req);
    const cookieNonce = cookies[NONCE_COOKIE_NAME] || '';
    setNonceCookie(res, '', true);
    if (!cookieNonce) {
      return { ok: false, error: 'کوکی امنیتی مرورگر برای تأیید OAuth یافت نشد. لطفاً دوباره تلاش کنید.' };
    }
    const providedHash = Buffer.from(sha256Hex(cookieNonce), 'hex');
    const expectedHash = Buffer.from(record.nonceHash, 'hex');
    if (providedHash.length !== expectedHash.length || !crypto.timingSafeEqual(providedHash, expectedHash)) {
      return { ok: false, error: 'تأیید امنیتی مرورگر (CSRF nonce) ناموفق بود.' };
    }
  }

  return { ok: true, state: record };
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<{ status: number; ok: boolean; data: Record<string, unknown> }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: controller.signal });
    const text = await resp.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { raw: text.slice(0, 300) };
    }
    return { status: resp.status, ok: resp.ok, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Full official Microsoft -> Xbox Live -> XSTS -> Minecraft Services verification chain.
 * Runs exclusively server-side; never exposes Microsoft/Xbox/Minecraft access tokens to clients.
 */
export async function exchangeMicrosoftCodeForMinecraftProfile(
  code: string
): Promise<{ ok: true; identity: VerifiedMinecraftIdentity } | { ok: false; error: string }> {
  if (!isMicrosoftOAuthConfigured()) {
    return { ok: false, error: 'Microsoft OAuth روی سرور پیکربندی نشده است.' };
  }
  const clientId = (process.env.MICROSOFT_CLIENT_ID || '').trim();
  const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET || '').trim();
  const redirectUri = getMicrosoftRedirectUri();
  if (!redirectUri) {
    return { ok: false, error: 'APP_URL روی سرور تنظیم نشده است.' };
  }

  // Step 1: Exchange authorization code for Microsoft OAuth access token
  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
    scope: 'XboxLive.signin offline_access',
  });
  const msRes = await fetchJsonWithTimeout(MS_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: tokenBody.toString(),
  });
  const msAccessToken = typeof msRes.data.access_token === 'string' ? msRes.data.access_token : '';
  if (!msRes.ok || !msAccessToken) {
    return {
      ok: false,
      error: 'دریافت توکن از Microsoft OAuth ناموفق بود. لطفاً دوباره وارد شوید.',
    };
  }

  // Step 2: Authenticate with Xbox Live
  const xblRes = await fetchJsonWithTimeout(XBL_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        AuthMethod: 'RPS',
        SiteName: 'user.auth.xboxlive.com',
        RpsTicket: `d=${msAccessToken}`,
      },
      RelyingParty: 'http://auth.xboxlive.com',
      TokenType: 'JWT',
    }),
  });
  const xblToken = typeof xblRes.data.Token === 'string' ? xblRes.data.Token : '';
  const displayClaims = xblRes.data.DisplayClaims as { xui?: Array<{ uhs?: string; gtg?: string }> } | undefined;
  const userHash = displayClaims?.xui?.[0]?.uhs || '';
  const gamertag = displayClaims?.xui?.[0]?.gtg || undefined;
  if (!xblRes.ok || !xblToken || !userHash) {
    return {
      ok: false,
      error: 'احراز هویت Xbox Live برای این حساب مایکروسافت ناموفق بود.',
    };
  }

  // Step 3: Authorize with XSTS for Minecraft Services
  const xstsRes = await fetchJsonWithTimeout(XSTS_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      Properties: {
        SandboxId: 'RETAIL',
        UserTokens: [xblToken],
      },
      RelyingParty: 'rp://api.minecraftservices.com/',
      TokenType: 'JWT',
    }),
  });
  if (!xstsRes.ok) {
    const xerr = Number(xstsRes.data.XErr || 0);
    if (xerr === 2148916233) {
      return { ok: false, error: 'این حساب مایکروسافت هنوز پروفایل Xbox ندارد.' };
    }
    if (xerr === 2148916238) {
      return { ok: false, error: 'این حساب مایکروسافت زیرمجموعه خانواده است و نیاز به تأیید والدین دارد.' };
    }
    return { ok: false, error: 'دریافت مجوز XSTS برای Minecraft ناموفق بود.' };
  }
  const xstsToken = typeof xstsRes.data.Token === 'string' ? xstsRes.data.Token : '';
  if (!xstsToken) {
    return { ok: false, error: 'پاسخ نامعتبر از سرویس XSTS دریافت شد.' };
  }

  // Step 4: Exchange XSTS token for Minecraft Services token
  const mcLoginRes = await fetchJsonWithTimeout(MC_LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      identityToken: `XBL3.0 x=${userHash};${xstsToken}`,
    }),
  });
  const mcAccessToken = typeof mcLoginRes.data.access_token === 'string' ? mcLoginRes.data.access_token : '';
  if (!mcLoginRes.ok || !mcAccessToken) {
    return { ok: false, error: 'ورود به سرویس‌های رسمی Minecraft ناموفق بود.' };
  }

  // Step 5: Verify Minecraft Java Edition entitlement
  const entRes = await fetchJsonWithTimeout(MC_ENTITLEMENTS_URL, {
    method: 'GET',
    headers: { Authorization: `Bearer ${mcAccessToken}`, Accept: 'application/json' },
  });
  const entItems = Array.isArray(entRes.data.items)
    ? (entRes.data.items as Array<{ name?: string }>)
    : [];
  const ownsJava = entItems.some(
    (it) => it?.name === 'game_minecraft' || it?.name === 'product_minecraft'
  );
  if (entRes.ok && entItems.length >= 0 && !ownsJava) {
    return {
      ok: false,
      error: 'نسخه اصلی Minecraft Java Edition روی این حساب مایکروسافت یافت نشد.',
    };
  }

  // Step 6: Fetch verified Minecraft Java profile (UUID + username)
  const profileRes = await fetchJsonWithTimeout(MC_PROFILE_URL, {
    method: 'GET',
    headers: { Authorization: `Bearer ${mcAccessToken}`, Accept: 'application/json' },
  });
  if (!profileRes.ok) {
    return {
      ok: false,
      error: 'پروفایل Minecraft Java روی این حساب یافت نشد. ابتدا بازی را یک بار با لانچر رسمی اجرا کنید.',
    };
  }

  const rawId = typeof profileRes.data.id === 'string' ? profileRes.data.id : '';
  const username = typeof profileRes.data.name === 'string' ? profileRes.data.name.trim() : '';
  const dashed = formatMinecraftUuidDashed(rawId);
  if (!dashed || !username) {
    return {
      ok: false,
      error: 'اطلاعات پروفایل Minecraft Java (UUID یا نام کاربری) ناقص است.',
    };
  }

  const noDash = dashed.replace(/-/g, '');
  return {
    ok: true,
    identity: {
      minecraftUuid: dashed,
      minecraftUuidNoDash: noDash,
      minecraftUsername: username,
      avatarUrl: `https://crafatar.com/avatars/${noDash}?size=128&overlay`,
      xboxGamertag: gamertag,
      verifiedAt: new Date().toISOString(),
    },
  };
}

export function renderOAuthCallbackHtml(
  payload:
    | { type: 'OAUTH_AUTH_SUCCESS'; minecraftUsername: string; minecraftUuid: string }
    | { type: 'OAUTH_AUTH_ERROR'; error: string },
  targetOrigin: string
): string {
  const safeOrigin = targetOrigin && /^https?:\/\//.test(targetOrigin) ? targetOrigin : '*';
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c');
  const serializedOrigin = JSON.stringify(safeOrigin).replace(/</g, '\\u003c');
  const isOk = payload.type === 'OAUTH_AUTH_SUCCESS';
  const title = isOk ? 'Minecraft Account Connected' : 'Verification Failed';
  const msg = isOk
    ? `Verified ${payload.minecraftUsername}. Returning to KOMA Store...`
    : payload.error;
  const escapedMsg = msg.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>KOMA — ${title}</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#09090D; color:#f1f5f9; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
    .card { max-width:420px; width:100%; background:#111119; border:1px solid rgba(168,85,247,0.3); border-radius:16px; padding:28px; text-align:center; }
    h1 { font-size:18px; margin:0 0 10px; color:${isOk ? '#c084fc' : '#f87171'}; }
    p { font-size:13px; line-height:1.6; color:#cbd5e1; margin:0 0 18px; }
    button { background:#9333ea; color:#fff; border:none; border-radius:10px; padding:9px 18px; font-weight:600; font-size:13px; cursor:pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${escapedMsg}</p>
    <button onclick="window.close()">Close Window</button>
  </div>
  <script>
    (function () {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${serialized}, ${serializedOrigin});
        }
      } catch (e) {}
      setTimeout(function () { try { window.close(); } catch (e) {} }, ${isOk ? 700 : 3500});
    })();
  </script>
</body>
</html>`;
}
