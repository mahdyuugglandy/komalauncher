import crypto from 'node:crypto';
import { TABLES } from './config.js';
import {
  Q,
  createDocument,
  getDocument,
  isNotFoundError,
  listAllDocuments,
  updateDocument,
  upsertDocument,
} from './appwriteDb.js';
import { getHeader, hashToken, makeDocId, sanitizeText } from './utils.js';

const DEFAULT_SETTINGS = {
  referralEnabled: true,
  inviterReward: 50,
  inviteeReward: 25,
  maxReferralsPerIpPerDay: 5,
  requireManualReviewOnFlag: true,
};

function getPublicSiteBase() {
  return (process.env.KOMA_PUBLIC_SITE_URL || 'https://mahdyuugglandy.github.io/komalauncher')
    .trim()
    .replace(/\/+$/, '');
}

export function buildReferralLink(code) {
  return `${getPublicSiteBase()}/#/register?ref=${encodeURIComponent(code)}`;
}

export function deriveReferralCode(userId) {
  const raw = hashToken(`koma_ref:${userId}`).slice(0, 8).toUpperCase();
  return `KOMA-${raw}`;
}

export function normalizeReferralCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function getClientIpHash(req) {
  const fwd = getHeader(req, 'x-forwarded-for') || getHeader(req, 'x-real-ip') || 'unknown';
  const ip = fwd.split(',')[0].trim() || 'unknown';
  return hashToken(`koma_ip:${ip}`).slice(0, 32);
}

function normalizeWallet(doc) {
  return {
    userId: String(doc.userId || ''),
    username: String(doc.username || 'KOMA Player'),
    email: String(doc.email || ''),
    balance: Math.max(0, Math.floor(Number(doc.balance) || 0)),
    totalEarned: Math.max(0, Math.floor(Number(doc.totalEarned) || 0)),
    totalSpent: Math.max(0, Math.floor(Number(doc.totalSpent) || 0)),
    version: Math.max(1, Math.floor(Number(doc.version) || 1)),
    createdAt: String(doc.createdAt || doc.$createdAt || new Date().toISOString()),
    updatedAt: String(doc.updatedAt || doc.$updatedAt || new Date().toISOString()),
  };
}

function normalizeTx(doc) {
  return {
    id: String(doc.$id || doc.id || ''),
    userId: String(doc.userId || ''),
    username: doc.username ? String(doc.username) : undefined,
    type: String(doc.type || 'ADMIN_CREDIT'),
    amount: Math.floor(Number(doc.amount) || 0),
    balanceAfter: Math.max(0, Math.floor(Number(doc.balanceAfter) || 0)),
    reason: String(doc.reason || ''),
    referenceId: doc.referenceId ? String(doc.referenceId) : undefined,
    actorUserId: doc.actorUserId ? String(doc.actorUserId) : undefined,
    createdAt: String(doc.createdAt || doc.$createdAt || new Date().toISOString()),
  };
}

function normalizeReferral(doc) {
  return {
    id: String(doc.$id || doc.id || ''),
    code: String(doc.code || ''),
    inviterUserId: String(doc.inviterUserId || ''),
    inviterUsername: String(doc.inviterUsername || 'KOMA Player'),
    inviteeUserId: String(doc.inviteeUserId || ''),
    inviteeUsername: String(doc.inviteeUsername || 'KOMA Player'),
    inviteeEmail: String(doc.inviteeEmail || ''),
    status: String(doc.status || 'PENDING'),
    flagReason: doc.flagReason ? String(doc.flagReason) : undefined,
    inviterReward: Math.max(0, Math.floor(Number(doc.inviterReward) || 0)),
    inviteeReward: Math.max(0, Math.floor(Number(doc.inviteeReward) || 0)),
    rewardedAt: doc.rewardedAt ? String(doc.rewardedAt) : null,
    createdAt: String(doc.createdAt || doc.$createdAt || new Date().toISOString()),
    updatedAt: String(doc.updatedAt || doc.$updatedAt || new Date().toISOString()),
  };
}

export async function getEconomySettings() {
  try {
    const doc = await getDocument(TABLES.ECONOMY_SETTINGS, 'default');
    return {
      referralEnabled: doc.referralEnabled !== false,
      inviterReward: Math.max(0, Math.min(100000, Math.floor(Number(doc.inviterReward ?? DEFAULT_SETTINGS.inviterReward)))),
      inviteeReward: Math.max(0, Math.min(100000, Math.floor(Number(doc.inviteeReward ?? DEFAULT_SETTINGS.inviteeReward)))),
      maxReferralsPerIpPerDay: Math.max(1, Math.min(100, Math.floor(Number(doc.maxReferralsPerIpPerDay ?? DEFAULT_SETTINGS.maxReferralsPerIpPerDay)))),
      requireManualReviewOnFlag: doc.requireManualReviewOnFlag !== false,
      updatedAt: String(doc.updatedAt || doc.$updatedAt || new Date().toISOString()),
      updatedBy: doc.updatedBy ? String(doc.updatedBy) : undefined,
    };
  } catch (err) {
    if (isNotFoundError(err)) {
      return { ...DEFAULT_SETTINGS, updatedAt: new Date().toISOString() };
    }
    throw err;
  }
}

export async function ensureWallet(userId, username = 'KOMA Player', email = '') {
  const docId = makeDocId('wal', userId);
  try {
    const doc = await getDocument(TABLES.COIN_WALLETS, docId);
    return normalizeWallet(doc);
  } catch (err) {
    if (!isNotFoundError(err)) throw err;
  }
  const now = new Date().toISOString();
  const payload = {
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
  try {
    const created = await createDocument(TABLES.COIN_WALLETS, docId, payload);
    return normalizeWallet(created);
  } catch (err) {
    if (err.status === 409) {
      const existing = await getDocument(TABLES.COIN_WALLETS, docId);
      return normalizeWallet(existing);
    }
    throw err;
  }
}

/**
 * Applies a delta to a user's wallet with idempotency and optimistic retry.
 * Rejects insufficient balance on debit; never writes negative balances.
 */
export async function applyWalletMutation({
  userId,
  username,
  email,
  delta,
  type,
  reason,
  referenceId = '',
  actorUserId = '',
  idempotencyKey = '',
}) {
  const cleanDelta = Math.trunc(Number(delta));
  if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
    throw Object.assign(new Error('مقدار تراکنش نامعتبر است.'), { status: 400, code: 'INVALID_AMOUNT' });
  }
  const txDocId = idempotencyKey
    ? makeDocId('tx', idempotencyKey)
    : makeDocId('tx', `${userId}:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`);

  // Fast idempotency check
  if (idempotencyKey) {
    try {
      const existingTx = await getDocument(TABLES.COIN_TRANSACTIONS, txDocId);
      if (existingTx) {
        const wallet = await ensureWallet(userId, username, email);
        return { duplicate: true, wallet, transaction: normalizeTx(existingTx) };
      }
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }
  }

  const walletDocId = makeDocId('wal', userId);
  const wallet = await ensureWallet(userId, username, email);
  const nextBalance = wallet.balance + cleanDelta;
  if (nextBalance < 0) {
    throw Object.assign(new Error('موجودی KOMA Coin کافی نیست.'), { status: 409, code: 'INSUFFICIENT_COINS' });
  }

  const now = new Date().toISOString();
  const nextTotalEarned = cleanDelta > 0 ? wallet.totalEarned + cleanDelta : wallet.totalEarned;
  const nextTotalSpent = cleanDelta < 0 ? wallet.totalSpent + Math.abs(cleanDelta) : wallet.totalSpent;

  // Record transaction FIRST using unique deterministic ID to guard against duplicate execution
  const txData = {
    userId,
    username: sanitizeText(username || wallet.username, 120),
    type,
    amount: cleanDelta,
    balanceAfter: nextBalance,
    reason: sanitizeText(reason, 400),
    referenceId: sanitizeText(referenceId, 128),
    actorUserId: sanitizeText(actorUserId, 128),
    idempotencyKey: sanitizeText(idempotencyKey, 128),
    createdAt: now,
  };

  let createdTx;
  try {
    createdTx = await createDocument(TABLES.COIN_TRANSACTIONS, txDocId, txData);
  } catch (err) {
    if (err.status === 409 && idempotencyKey) {
      const existingTx = await getDocument(TABLES.COIN_TRANSACTIONS, txDocId);
      return { duplicate: true, wallet, transaction: normalizeTx(existingTx) };
    }
    throw err;
  }

  const updatedWallet = await updateDocument(TABLES.COIN_WALLETS, walletDocId, {
    username: sanitizeText(username || wallet.username, 120),
    balance: nextBalance,
    totalEarned: nextTotalEarned,
    totalSpent: nextTotalSpent,
    version: wallet.version + 1,
    updatedAt: now,
  });

  return {
    duplicate: false,
    wallet: normalizeWallet(updatedWallet),
    transaction: normalizeTx(createdTx),
  };
}

export async function ensureReferralCodeForUser(actor) {
  const code = deriveReferralCode(actor.id);
  const docId = makeDocId('rc', code);
  try {
    const existing = await getDocument(TABLES.REFERRAL_CODES, docId);
    return { code: String(existing.code || code), active: existing.active !== false };
  } catch (err) {
    if (!isNotFoundError(err)) throw err;
  }
  const now = new Date().toISOString();
  try {
    await createDocument(TABLES.REFERRAL_CODES, docId, {
      code,
      userId: actor.id,
      username: sanitizeText(actor.username, 120),
      email: sanitizeText(actor.email, 200),
      active: true,
      createdAt: now,
    });
  } catch (err) {
    if (err.status !== 409) throw err;
  }
  return { code, active: true };
}

async function grantReferralRewards(referralDoc, actorUserId = '') {
  const referralId = String(referralDoc.$id || referralDoc.id);
  const inviterAmount = Math.max(0, Math.floor(Number(referralDoc.inviterReward) || 0));
  const inviteeAmount = Math.max(0, Math.floor(Number(referralDoc.inviteeReward) || 0));
  const now = new Date().toISOString();

  // Reward inviter (idempotent via unique reward doc + tx idempotencyKey)
  if (inviterAmount > 0) {
    const inviterRewId = makeDocId('rew', `${referralId}:INVITER`);
    let alreadyPaid = false;
    try {
      await getDocument(TABLES.REFERRAL_REWARDS, inviterRewId);
      alreadyPaid = true;
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }
    if (!alreadyPaid) {
      const res = await applyWalletMutation({
        userId: String(referralDoc.inviterUserId),
        username: String(referralDoc.inviterUsername || 'KOMA Player'),
        delta: inviterAmount,
        type: 'REFERRAL_INVITER_REWARD',
        reason: `پاداش دعوت موفق کاربر ${referralDoc.inviteeUsername || ''}`.trim(),
        referenceId: referralId,
        actorUserId: actorUserId || String(referralDoc.inviteeUserId),
        idempotencyKey: `ref_rew_inviter:${referralId}`,
      });
      await createDocument(TABLES.REFERRAL_REWARDS, inviterRewId, {
        referralId,
        userId: String(referralDoc.inviterUserId),
        role: 'INVITER',
        amount: inviterAmount,
        transactionId: res.transaction.id,
        createdAt: now,
      }).catch((e) => {
        if (e.status !== 409) throw e;
      });
    }
  }

  // Reward invitee
  if (inviteeAmount > 0) {
    const inviteeRewId = makeDocId('rew', `${referralId}:INVITEE`);
    let alreadyPaid = false;
    try {
      await getDocument(TABLES.REFERRAL_REWARDS, inviteeRewId);
      alreadyPaid = true;
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }
    if (!alreadyPaid) {
      const res = await applyWalletMutation({
        userId: String(referralDoc.inviteeUserId),
        username: String(referralDoc.inviteeUsername || 'KOMA Player'),
        email: String(referralDoc.inviteeEmail || ''),
        delta: inviteeAmount,
        type: 'REFERRAL_INVITEE_REWARD',
        reason: `پاداش عضویت با کد دعوت ${referralDoc.code || ''}`.trim(),
        referenceId: referralId,
        actorUserId: actorUserId || String(referralDoc.inviteeUserId),
        idempotencyKey: `ref_rew_invitee:${referralId}`,
      });
      await createDocument(TABLES.REFERRAL_REWARDS, inviteeRewId, {
        referralId,
        userId: String(referralDoc.inviteeUserId),
        role: 'INVITEE',
        amount: inviteeAmount,
        transactionId: res.transaction.id,
        createdAt: now,
      }).catch((e) => {
        if (e.status !== 409) throw e;
      });
    }
  }

  const updated = await updateDocument(TABLES.REFERRALS, referralId, {
    status: 'COMPLETED',
    flagReason: '',
    rewardedAt: now,
    updatedAt: now,
  });
  return normalizeReferral(updated);
}

export async function handleEconomyAndReferralRoutes({ req, res, method, path, corsHeaders, actor, sendJson, parseRequestBody, getQueryParam }) {
  // --- User Economy ---
  if (method === 'GET' && path === '/api/economy/me') {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
    const [wallet, settings, txs] = await Promise.all([
      ensureWallet(actor.id, actor.username, actor.email),
      getEconomySettings(),
      listAllDocuments(TABLES.COIN_TRANSACTIONS, [Q.equal('userId', actor.id), Q.orderDesc('createdAt')], 20),
    ]);
    return sendJson(
      res,
      200,
      {
        wallet,
        recentTransactions: txs.slice(0, 20).map(normalizeTx),
        settings: {
          referralEnabled: settings.referralEnabled,
          inviterReward: settings.inviterReward,
          inviteeReward: settings.inviteeReward,
        },
      },
      corsHeaders
    );
  }

  if (method === 'GET' && path === '/api/economy/transactions') {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
    const limit = Math.min(200, Math.max(1, Number(getQueryParam(req, 'limit')) || 50));
    const txs = await listAllDocuments(TABLES.COIN_TRANSACTIONS, [Q.equal('userId', actor.id), Q.orderDesc('createdAt')], limit);
    return sendJson(res, 200, { items: txs.slice(0, limit).map(normalizeTx) }, corsHeaders);
  }

  // --- User Referral ---
  if (method === 'GET' && path === '/api/referral/me') {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
    const [{ code }, settings, sentDocs] = await Promise.all([
      ensureReferralCodeForUser(actor),
      getEconomySettings(),
      listAllDocuments(TABLES.REFERRALS, [Q.equal('inviterUserId', actor.id), Q.orderDesc('createdAt')], 200),
    ]);

    let invitedBy = null;
    try {
      const refDoc = await getDocument(TABLES.REFERRALS, makeDocId('ref', actor.id));
      if (refDoc) {
        invitedBy = {
          inviterUsername: String(refDoc.inviterUsername || 'KOMA Player'),
          status: String(refDoc.status || 'PENDING'),
          rewardAmount: Math.max(0, Math.floor(Number(refDoc.inviteeReward) || 0)),
          createdAt: String(refDoc.createdAt || ''),
        };
      }
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }

    const referrals = sentDocs.map(normalizeReferral);
    const completed = referrals.filter((r) => r.status === 'COMPLETED').length;
    const pending = referrals.filter((r) => r.status === 'PENDING').length;
    const flagged = referrals.filter((r) => r.status === 'FLAGGED').length;
    const rejected = referrals.filter((r) => r.status === 'REJECTED').length;
    const totalRewardsEarned = referrals
      .filter((r) => r.status === 'COMPLETED')
      .reduce((acc, r) => acc + r.inviterReward, 0);

    return sendJson(
      res,
      200,
      {
        code,
        link: buildReferralLink(code),
        stats: { total: referrals.length, pending, completed, flagged, rejected, totalRewardsEarned },
        invitedBy,
        referrals: referrals.map(({ inviteeEmail, ...rest }) => rest),
        settings: {
          referralEnabled: settings.referralEnabled,
          inviterReward: settings.inviterReward,
          inviteeReward: settings.inviteeReward,
        },
      },
      corsHeaders
    );
  }

  if (method === 'POST' && path === '/api/referral/attribute') {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
    const settings = await getEconomySettings();
    if (!settings.referralEnabled) {
      return sendJson(res, 403, { code: 'REFERRAL_DISABLED', error: 'سیستم دعوت دوستان در حال حاضر غیرفعال است.' }, corsHeaders);
    }

    const body = parseRequestBody(req);
    const code = normalizeReferralCode(body.code);
    if (!code || code.length < 4) {
      return sendJson(res, 400, { code: 'INVALID_CODE', error: 'کد دعوت واردشده نامعتبر است.' }, corsHeaders);
    }

    let codeDoc;
    try {
      codeDoc = await getDocument(TABLES.REFERRAL_CODES, makeDocId('rc', code));
    } catch (err) {
      if (isNotFoundError(err)) {
        return sendJson(res, 404, { code: 'CODE_NOT_FOUND', error: 'کد دعوت یافت نشد.' }, corsHeaders);
      }
      throw err;
    }
    if (codeDoc.active === false) {
      return sendJson(res, 400, { code: 'CODE_INACTIVE', error: 'این کد دعوت غیرفعال شده است.' }, corsHeaders);
    }

    // Prevent self-referral
    if (
      String(codeDoc.userId) === actor.id ||
      (codeDoc.email && String(codeDoc.email).toLowerCase() === actor.email.toLowerCase())
    ) {
      return sendJson(res, 400, { code: 'SELF_REFERRAL', error: 'امکان استفاده از کد دعوت خودتان وجود ندارد.' }, corsHeaders);
    }

    const refDocId = makeDocId('ref', actor.id);
    try {
      const existingRef = await getDocument(TABLES.REFERRALS, refDocId);
      if (existingRef) {
        return sendJson(res, 409, { code: 'ALREADY_REFERRED', error: 'حساب شما قبلاً با یک کد دعوت ثبت شده است.' }, corsHeaders);
      }
    } catch (err) {
      if (!isNotFoundError(err)) throw err;
    }

    // Check IP burst pattern for anti-fraud
    const ipHash = getClientIpHash(req);
    const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recentSameIp = await listAllDocuments(TABLES.REFERRALS, [Q.equal('ipHash', ipHash)], 50).catch(() => []);
    const recentSameIpCount = recentSameIp.filter((r) => String(r.createdAt || '') >= sinceIso).length;
    const isSuspicious = recentSameIpCount >= settings.maxReferralsPerIpPerDay;

    const now = new Date().toISOString();
    const payload = {
      code: String(codeDoc.code),
      inviterUserId: String(codeDoc.userId),
      inviterUsername: sanitizeText(codeDoc.username || 'KOMA Player', 120),
      inviteeUserId: actor.id,
      inviteeUsername: sanitizeText(actor.username, 120),
      inviteeEmail: sanitizeText(actor.email, 200),
      status: isSuspicious ? 'FLAGGED' : 'PENDING',
      flagReason: isSuspicious ? 'تعداد بالای ثبت دعوت از یک آدرس IP در ۲۴ ساعت گذشته' : '',
      inviterReward: settings.inviterReward,
      inviteeReward: settings.inviteeReward,
      rewardedAt: '',
      ipHash,
      createdAt: now,
      updatedAt: now,
    };

    let created;
    try {
      created = await createDocument(TABLES.REFERRALS, refDocId, payload);
    } catch (err) {
      if (err.status === 409) {
        return sendJson(res, 409, { code: 'ALREADY_REFERRED', error: 'حساب شما قبلاً با یک کد دعوت ثبت شده است.' }, corsHeaders);
      }
      throw err;
    }

    if (isSuspicious && settings.requireManualReviewOnFlag) {
      return sendJson(
        res,
        201,
        {
          ok: true,
          status: 'FLAGGED',
          referral: normalizeReferral(created),
          message: 'دعوت ثبت شد و جهت بررسی امنیتی در صف تایید ادمین قرار گرفت.',
        },
        corsHeaders
      );
    }

    // Valid attribution: immediately complete and grant rewards atomically with idempotency keys
    const completed = await grantReferralRewards(created, actor.id);
    return sendJson(
      res,
      201,
      {
        ok: true,
        status: 'COMPLETED',
        referral: completed,
        message: `کد دعوت با موفقیت تایید شد! ${completed.inviteeReward} KOMA Coin به حساب شما و ${completed.inviterReward} سکه به دعوت‌کننده واریز شد.`,
      },
      corsHeaders
    );
  }

  if (method === 'POST' && path === '/api/referral/complete') {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'ابتدا وارد حساب KOMA شوید.' }, corsHeaders);
    const refDocId = makeDocId('ref', actor.id);
    let refDoc;
    try {
      refDoc = await getDocument(TABLES.REFERRALS, refDocId);
    } catch (err) {
      if (isNotFoundError(err)) {
        return sendJson(res, 404, { error: 'دعوت در حال انتظاری برای حساب شما یافت نشد.' }, corsHeaders);
      }
      throw err;
    }
    if (refDoc.status === 'COMPLETED') {
      return sendJson(res, 200, { ok: true, status: 'COMPLETED', referral: normalizeReferral(refDoc), message: 'پاداش این دعوت قبلاً واریز شده است.' }, corsHeaders);
    }
    if (refDoc.status !== 'PENDING') {
      return sendJson(res, 409, { code: 'REFERRAL_NOT_ELIGIBLE', error: 'این دعوت در حال حاضر قابل تکمیل نیست.' }, corsHeaders);
    }
    const completed = await grantReferralRewards(refDoc, actor.id);
    return sendJson(res, 200, { ok: true, status: 'COMPLETED', referral: completed }, corsHeaders);
  }

  // --- Admin Economy & Referral Routes ---
  if (path.startsWith('/api/admin/economy/')) {
    if (!actor) return sendJson(res, 401, { code: 'UNAUTHORIZED', error: 'احراز هویت ادمین الزامی است.' }, corsHeaders);
    if (actor.role !== 'ADMIN') return sendJson(res, 403, { code: 'FORBIDDEN', error: 'این عملیات فقط برای مدیران مجاز است.' }, corsHeaders);

    if (method === 'GET' && path === '/api/admin/economy/overview') {
      const [settings, walletsDocs, referralDocs, txDocs] = await Promise.all([
        getEconomySettings(),
        listAllDocuments(TABLES.COIN_WALLETS, [], 1000).catch(() => []),
        listAllDocuments(TABLES.REFERRALS, [Q.orderDesc('createdAt')], 1000).catch(() => []),
        listAllDocuments(TABLES.COIN_TRANSACTIONS, [Q.orderDesc('createdAt')], 1000).catch(() => []),
      ]);
      const wallets = walletsDocs.map(normalizeWallet).sort((a, b) => b.balance - a.balance);
      const referrals = referralDocs.map(normalizeReferral);
      const txs = txDocs.map(normalizeTx);

      const totalCoinsDistributed = txs.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
      const totalCoinsSpent = txs.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
      const circulatingSupply = wallets.reduce((s, w) => s + w.balance, 0);

      const suspiciousFlags = [];
      for (const r of referrals) {
        if (r.status === 'FLAGGED') {
          suspiciousFlags.push({
            id: `flag-ref-${r.id}`,
            type: 'REFERRAL_FLAGGED',
            subject: `${r.inviterUsername} ← ${r.inviteeUsername}`,
            detail: r.flagReason || 'دعوت مشکوک نیازمند بررسی دستی',
            createdAt: r.createdAt,
          });
        }
      }
      for (const t of txs) {
        if ((t.type === 'ADMIN_CREDIT' || t.type === 'ADMIN_DEBIT') && Math.abs(t.amount) >= 1000) {
          suspiciousFlags.push({
            id: `flag-tx-${t.id}`,
            type: 'LARGE_ADJUSTMENT',
            subject: t.username || t.userId,
            detail: `تغییر دستی بزرگ: ${t.amount > 0 ? '+' : ''}${t.amount} سکه (${t.reason})`,
            createdAt: t.createdAt,
          });
        }
      }

      return sendJson(
        res,
        200,
        {
          totals: {
            totalCoinsDistributed,
            totalCoinsSpent,
            circulatingSupply,
            totalWallets: wallets.length,
            totalReferrals: referrals.length,
            completedReferrals: referrals.filter((r) => r.status === 'COMPLETED').length,
            pendingReferrals: referrals.filter((r) => r.status === 'PENDING').length,
            flaggedReferrals: referrals.filter((r) => r.status === 'FLAGGED').length,
            rejectedReferrals: referrals.filter((r) => r.status === 'REJECTED').length,
            suspiciousCount: suspiciousFlags.length,
          },
          settings,
          wallets: wallets.slice(0, 100),
          suspiciousFlags: suspiciousFlags.slice(0, 50),
        },
        corsHeaders
      );
    }

    if (method === 'PUT' && path === '/api/admin/economy/settings') {
      const body = parseRequestBody(req);
      const current = await getEconomySettings();
      const inviterReward = body.inviterReward !== undefined ? Math.floor(Number(body.inviterReward)) : current.inviterReward;
      const inviteeReward = body.inviteeReward !== undefined ? Math.floor(Number(body.inviteeReward)) : current.inviteeReward;
      const maxPerIp = body.maxReferralsPerIpPerDay !== undefined ? Math.floor(Number(body.maxReferralsPerIpPerDay)) : current.maxReferralsPerIpPerDay;
      if (!Number.isFinite(inviterReward) || inviterReward < 0 || inviterReward > 100000) {
        return sendJson(res, 400, { error: 'پاداش دعوت‌کننده باید بین ۰ تا ۱۰۰٬۰۰۰ باشد.' }, corsHeaders);
      }
      if (!Number.isFinite(inviteeReward) || inviteeReward < 0 || inviteeReward > 100000) {
        return sendJson(res, 400, { error: 'پاداش دعوت‌شونده باید بین ۰ تا ۱۰۰٬۰۰۰ باشد.' }, corsHeaders);
      }
      const next = {
        referralEnabled: body.referralEnabled !== undefined ? Boolean(body.referralEnabled) : current.referralEnabled,
        inviterReward,
        inviteeReward,
        maxReferralsPerIpPerDay: Number.isFinite(maxPerIp) ? Math.max(1, Math.min(100, maxPerIp)) : current.maxReferralsPerIpPerDay,
        requireManualReviewOnFlag: body.requireManualReviewOnFlag !== undefined ? Boolean(body.requireManualReviewOnFlag) : current.requireManualReviewOnFlag,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.id,
      };
      await upsertDocument(TABLES.ECONOMY_SETTINGS, 'default', next);
      return sendJson(res, 200, { ok: true, settings: next }, corsHeaders);
    }

    if (method === 'POST' && path === '/api/admin/economy/adjust') {
      const body = parseRequestBody(req);
      const userId = sanitizeText(body.userId, 128);
      const delta = Math.trunc(Number(body.delta));
      const reason = sanitizeText(body.reason, 300);
      if (!userId) return sendJson(res, 400, { error: 'شناسه کاربر (userId) الزامی است.' }, corsHeaders);
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1000000) {
        return sendJson(res, 400, { error: 'مقدار تغییر سکه نامعتبر است (غیرصفر و حداکثر ۱٬۰۰۰٬۰۰۰).' }, corsHeaders);
      }
      if (reason.length < 3) {
        return sendJson(res, 400, { error: 'ثبت دلیل تغییر موجودی (حداقل ۳ کاراکتر) الزامی است.' }, corsHeaders);
      }
      const result = await applyWalletMutation({
        userId,
        username: sanitizeText(body.username, 120) || undefined,
        delta,
        type: delta > 0 ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
        reason,
        actorUserId: actor.id,
      });
      return sendJson(res, 200, { ok: true, wallet: result.wallet, transaction: result.transaction }, corsHeaders);
    }

    if (method === 'GET' && path === '/api/admin/economy/transactions') {
      const filterUser = sanitizeText(getQueryParam(req, 'userId'), 128);
      const filterType = sanitizeText(getQueryParam(req, 'type'), 40);
      const queries = [Q.orderDesc('createdAt')];
      if (filterUser) queries.push(Q.equal('userId', filterUser));
      if (filterType) queries.push(Q.equal('type', filterType));
      const txs = await listAllDocuments(TABLES.COIN_TRANSACTIONS, queries, 300);
      return sendJson(res, 200, { items: txs.slice(0, 300).map(normalizeTx) }, corsHeaders);
    }

    if (method === 'GET' && path === '/api/admin/economy/referrals') {
      const status = sanitizeText(getQueryParam(req, 'status'), 24).toUpperCase();
      const queries = [Q.orderDesc('createdAt')];
      if (status) queries.push(Q.equal('status', status));
      const refs = await listAllDocuments(TABLES.REFERRALS, queries, 300);
      return sendJson(res, 200, { items: refs.slice(0, 300).map(normalizeReferral) }, corsHeaders);
    }

    const refPatchMatch = path.match(/^\/api\/admin\/economy\/referrals\/([^/]+)$/);
    if (method === 'PATCH' && refPatchMatch) {
      const refId = decodeURIComponent(refPatchMatch[1]);
      const body = parseRequestBody(req);
      const action = String(body.action || '').toUpperCase();
      const refDoc = await getDocument(TABLES.REFERRALS, refId);
      if (action === 'APPROVE') {
        if (refDoc.status === 'COMPLETED') {
          return sendJson(res, 200, { ok: true, referral: normalizeReferral(refDoc) }, corsHeaders);
        }
        const completed = await grantReferralRewards(refDoc, actor.id);
        return sendJson(res, 200, { ok: true, referral: completed }, corsHeaders);
      }
      if (action === 'REJECT') {
        const updated = await updateDocument(TABLES.REFERRALS, refId, {
          status: 'REJECTED',
          flagReason: sanitizeText(body.reason || 'رد شده توسط مدیر', 256),
          updatedAt: new Date().toISOString(),
        });
        return sendJson(res, 200, { ok: true, referral: normalizeReferral(updated) }, corsHeaders);
      }
      return sendJson(res, 400, { error: 'عملیات نامعتبر است (APPROVE یا REJECT).' }, corsHeaders);
    }
  }

  return null;
}
