import { buildApiUrl, isExternalApiConfigured } from './api';
import { resolveAuthHeaders, type StoreApiResult } from './storeApi';
import type {
  AdminEconomyOverview,
  CoinTransaction,
  CoinTransactionType,
  CoinWallet,
  EconomyMeResponse,
  EconomySettings,
  ReferralEntry,
  ReferralMeResponse,
  ReferralStatus,
  WebUser,
} from './types';

const PENDING_REF_STORAGE_KEY = 'koma_pending_ref_code_v1';

export function normalizeClientRefCode(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

export function savePendingRefCode(raw: string | null | undefined): void {
  const code = normalizeClientRefCode(raw);
  if (!code || code.length < 4) return;
  try {
    window.sessionStorage.setItem(PENDING_REF_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
}

export function readPendingRefCode(): string {
  try {
    return normalizeClientRefCode(window.sessionStorage.getItem(PENDING_REF_STORAGE_KEY));
  } catch {
    return '';
  }
}

export function clearPendingRefCode(): void {
  try {
    window.sessionStorage.removeItem(PENDING_REF_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function emitEconomyUpdated(): void {
  try {
    window.dispatchEvent(new Event('koma-economy-updated'));
  } catch {
    // ignore
  }
}

async function economyRequest<T>(
  path: string,
  options: RequestInit = {},
  user: WebUser | null = null,
  apiToken: string | null = null
): Promise<StoreApiResult<T>> {
  const authHeaders = await resolveAuthHeaders(user, apiToken);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...((options.headers as Record<string, string>) || {}),
  };
  const credentialsMode: RequestCredentials = isExternalApiConfigured() ? 'omit' : 'include';
  try {
    const res = await fetch(buildApiUrl(path), {
      ...options,
      headers,
      credentials: credentialsMode,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: res.status,
        code: 'BACKEND_UNAVAILABLE',
        error:
          'سرور بک‌اند اقتصاد و دعوت (koma-api) روی این آدرس فعال نیست. متغیر VITE_API_BASE_URL را به آدرس Appwrite Function یا سرور Express متصل کنید.',
      };
    }
    const body = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof body.code === 'string' ? body.code : undefined,
        error: typeof body.error === 'string' ? body.error : 'درخواست با خطا مواجه شد.',
      };
    }
    return { ok: true, status: res.status, data: body as unknown as T, source: 'api' };
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'BACKEND_UNAVAILABLE',
      error: 'اتصال به سرور اقتصاد KOMA برقرار نشد.',
    };
  }
}

export const economyApi = {
  getMe: (user: WebUser | null, apiToken: string | null) =>
    economyRequest<EconomyMeResponse>('/api/economy/me', {}, user, apiToken),

  getTransactions: (user: WebUser | null, apiToken: string | null, limit = 100) =>
    economyRequest<{ items: CoinTransaction[] }>(
      `/api/economy/transactions?limit=${encodeURIComponent(String(limit))}`,
      {},
      user,
      apiToken
    ),

  getReferralMe: (user: WebUser | null, apiToken: string | null) =>
    economyRequest<ReferralMeResponse>('/api/referral/me', {}, user, apiToken),

  attributeReferral: (code: string, user: WebUser | null, apiToken: string | null) =>
    economyRequest<{
      ok: boolean;
      status: ReferralStatus;
      referral: ReferralEntry;
      message: string;
    }>(
      '/api/referral/attribute',
      { method: 'POST', body: JSON.stringify({ code: normalizeClientRefCode(code) }) },
      user,
      apiToken
    ),

  completeReferral: (user: WebUser | null, apiToken: string | null) =>
    economyRequest<{
      ok: boolean;
      status: ReferralStatus;
      referral: ReferralEntry;
      message?: string;
    }>('/api/referral/complete', { method: 'POST' }, user, apiToken),

  adminGetOverview: (user: WebUser | null, apiToken: string | null) =>
    economyRequest<AdminEconomyOverview>('/api/admin/economy/overview', {}, user, apiToken),

  adminUpdateSettings: (
    payload: Partial<
      Pick<
        EconomySettings,
        'referralEnabled' | 'inviterReward' | 'inviteeReward' | 'maxReferralsPerIpPerDay' | 'requireManualReviewOnFlag'
      >
    >,
    user: WebUser | null,
    apiToken: string | null
  ) =>
    economyRequest<{ ok: boolean; settings: EconomySettings }>(
      '/api/admin/economy/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      user,
      apiToken
    ),

  adminAdjustCoins: (
    payload: { userId: string; username?: string; delta: number; reason: string },
    user: WebUser | null,
    apiToken: string | null
  ) =>
    economyRequest<{ ok: boolean; wallet: CoinWallet; transaction: CoinTransaction }>(
      '/api/admin/economy/adjust',
      { method: 'POST', body: JSON.stringify(payload) },
      user,
      apiToken
    ),

  adminGetTransactions: (
    filters: { userId?: string; type?: string },
    user: WebUser | null,
    apiToken: string | null
  ) => {
    const qs = new URLSearchParams();
    if (filters.userId?.trim()) qs.set('userId', filters.userId.trim());
    if (filters.type?.trim()) qs.set('type', filters.type.trim());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return economyRequest<{ items: CoinTransaction[] }>(
      `/api/admin/economy/transactions${suffix}`,
      {},
      user,
      apiToken
    );
  },

  adminGetReferrals: (
    status: string,
    user: WebUser | null,
    apiToken: string | null
  ) => {
    const qs = new URLSearchParams();
    if (status.trim()) qs.set('status', status.trim().toUpperCase());
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return economyRequest<{ items: ReferralEntry[] }>(
      `/api/admin/economy/referrals${suffix}`,
      {},
      user,
      apiToken
    );
  },

  adminReviewReferral: (
    referralId: string,
    action: 'APPROVE' | 'REJECT',
    reason: string | undefined,
    user: WebUser | null,
    apiToken: string | null
  ) =>
    economyRequest<{ ok: boolean; referral: ReferralEntry }>(
      `/api/admin/economy/referrals/${encodeURIComponent(referralId)}`,
      { method: 'PATCH', body: JSON.stringify({ action, reason }) },
      user,
      apiToken
    ),
};

export const TX_TYPE_LABELS: Record<CoinTransactionType, string> = {
  REFERRAL_INVITER_REWARD: 'پاداش دعوت دوست',
  REFERRAL_INVITEE_REWARD: 'پاداش عضویت با کد دعوت',
  PURCHASE: 'خرید از فروشگاه',
  PURCHASE_REFUND: 'بازگشت وجه خرید',
  ADMIN_CREDIT: 'افزایش دستی ادمین',
  ADMIN_DEBIT: 'کاهش دستی ادمین',
};

export const REFERRAL_STATUS_STYLE: Record<
  ReferralStatus,
  { label: string; className: string }
> = {
  COMPLETED: {
    label: 'تکمیل و پرداخت‌شده',
    className: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
  },
  PENDING: {
    label: 'در انتظار تکمیل',
    className: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
  },
  FLAGGED: {
    label: 'مشکوک / بررسی دستی',
    className: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  },
  REJECTED: {
    label: 'رد شده',
    className: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
  },
};

export function formatCoins(value: number): string {
  return Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('en-US');
}
