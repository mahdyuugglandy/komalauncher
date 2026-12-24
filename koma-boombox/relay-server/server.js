import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_MSG_BYTES = Number(process.env.MAX_MSG_BYTES || 16384);
const MAX_MSGS_PER_10S = Number(process.env.MAX_MSGS_PER_10S || 80);
const MAX_BOOMBOXES_PER_SESSION = Number(process.env.MAX_BOOMBOXES_PER_SESSION || 32);
const STALE_BOOMBOX_TTL_MS = Number(process.env.STALE_BOOMBOX_TTL_MS || 30 * 60 * 1000);
const PROTOCOL_PING_INTERVAL_MS = Number(process.env.HEARTBEAT_MS || 30_000);
const CLIENT_TIMEOUT_MS = Number(process.env.CLIENT_TIMEOUT_MS || 90_000);
const DEBUG_LOGS = process.env.DEBUG_LOGS === 'true' || process.env.DEBUG_LOGS === '1';

const VALID_STATES = new Set(['STOPPED', 'BUFFERING', 'PLAYING', 'PAUSED', 'ERROR']);

/**
 * Connected client registry across the entire relay instance.
 * @type {Map<string, import('ws').WebSocket>}
 */
const activeClientsById = new Map();

/**
 * Scoped multiplayer sessions keyed by anonymous SHA-256(serverAddress | dimension).
 * @type {Map<string, { clients: Map<string, import('ws').WebSocket>, boomboxes: Map<string, any>, seq: number }>}
 */
const sessions = new Map();

let shuttingDown = false;
const startedAtMs = Date.now();

function logInfo(msg) {
  console.log(`[KOMA Relay] ${new Date().toISOString()} INFO  ${msg}`);
}

function logDebug(msg) {
  if (DEBUG_LOGS) {
    console.log(`[KOMA Relay] ${new Date().toISOString()} DEBUG ${msg}`);
  }
}

function logWarn(msg) {
  console.warn(`[KOMA Relay] ${new Date().toISOString()} WARN  ${msg}`);
}

function sanitizeStr(val, maxLen = 96) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
}

function isSafeSessionKey(key) {
  return typeof key === 'string' && /^[a-z0-9_-]{8,64}$/i.test(key);
}

function isSafeClientId(id) {
  return typeof id === 'string' && /^[a-z0-9_.:-]{4,64}$/i.test(id);
}

function isSafeAudioUrl(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
    return true;
  } catch {
    return false;
  }
}

function sanitizeBoombox(raw, ownerClientId, serverSeq) {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeStr(raw.id, 80);
  if (!id) return null;

  const state = VALID_STATES.has(raw.state) ? raw.state : 'STOPPED';
  const mode = raw.mode === 'PLACED' ? 'PLACED' : 'PORTABLE';

  let track = null;
  if (raw.track && typeof raw.track === 'object' && isSafeAudioUrl(raw.track.url)) {
    track = {
      url: raw.track.url.trim(),
      title: sanitizeStr(raw.track.title, 96) || 'Stream Audio',
      artist: sanitizeStr(raw.track.artist, 64),
      artworkUrl: isSafeAudioUrl(raw.track.artworkUrl) ? raw.track.artworkUrl.trim() : '',
      durationMs: Math.max(0, Number(raw.track.durationMs) || 0),
    };
  }

  return {
    id,
    ownerClientId,
    ownerTag: sanitizeStr(raw.ownerTag, 32) || 'Player',
    mode,
    x: Number.isFinite(raw.x) ? Math.max(-30_000_000, Math.min(30_000_000, Number(raw.x))) : 0,
    y: Number.isFinite(raw.y) ? Math.max(-2048, Math.min(4096, Number(raw.y))) : 0,
    z: Number.isFinite(raw.z) ? Math.max(-30_000_000, Math.min(30_000_000, Number(raw.z))) : 0,
    yaw: Number.isFinite(raw.yaw) ? Number(raw.yaw) : 0,
    volume: Number.isFinite(raw.volume) ? Math.max(0, Math.min(1, Number(raw.volume))) : 0.7,
    state: track ? state : 'STOPPED',
    track,
    startTimeEpochMs: Number.isFinite(raw.startTimeEpochMs) ? Number(raw.startTimeEpochMs) : 0,
    pausedPositionMs: Number.isFinite(raw.pausedPositionMs) ? Math.max(0, Number(raw.pausedPositionMs)) : 0,
    updatedAtMs: Date.now(),
    serverSeq,
  };
}

function getOrCreateSession(sessionKey) {
  let s = sessions.get(sessionKey);
  if (!s) {
    s = { clients: new Map(), boomboxes: new Map(), seq: 0 };
    sessions.set(sessionKey, s);
  }
  return s;
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    return true;
  } catch (err) {
    logWarn(`Send failed for client=${ws.komaClientId || 'unknown'}: ${err.message}`);
    return false;
  }
}

function broadcast(session, payload, excludeWs = null) {
  const json = JSON.stringify(payload);
  for (const client of session.clients.values()) {
    if (client !== excludeWs && client.readyState === 1) {
      safeSend(client, json);
    }
  }
}

function broadcastPeerCount(session) {
  broadcast(session, {
    type: 'peer_count',
    peers: session.clients.size,
    serverTimeMs: Date.now(),
  });
}

function sendSnapshot(ws, session, restored = false) {
  safeSend(ws, {
    type: 'snapshot',
    sessionKey: ws.komaSessionKey,
    peers: session.clients.size,
    seq: session.seq,
    restored,
    serverTimeMs: Date.now(),
    boomboxes: Array.from(session.boomboxes.values()),
  });
}

function totalBoomboxCount() {
  let total = 0;
  for (const s of sessions.values()) {
    total += s.boomboxes.size;
  }
  return total;
}

function removeClientFromSession(ws, reason = 'disconnect') {
  const sessionKey = ws.komaSessionKey;
  const clientId = ws.komaClientId;

  // Only remove global registry entry if this exact socket is still registered for clientId
  if (clientId && activeClientsById.get(clientId) === ws) {
    activeClientsById.delete(clientId);
  }

  if (!sessionKey) return;
  const session = sessions.get(sessionKey);
  if (!session) return;

  // Only mutate session if this exact socket is still the active socket for clientId.
  // Prevents a late 'close' from an evicted duplicate socket from wiping the reconnected player's Boombox!
  if (clientId && session.clients.get(clientId) === ws) {
    session.clients.delete(clientId);
    logInfo(`Client left session=${sessionKey.slice(0, 8)} client=${clientId} reason=${reason} peers=${session.clients.size}`);

    // Clean up portable Boomboxes owned by the departing client
    for (const [id, bb] of session.boomboxes.entries()) {
      if (bb.mode === 'PORTABLE' && bb.ownerClientId === clientId) {
        session.boomboxes.delete(id);
        session.seq += 1;
        broadcast(session, {
          type: 'boombox_remove',
          boomboxId: id,
          serverSeq: session.seq,
          serverTimeMs: Date.now(),
        });
      }
    }

    if (session.clients.size === 0) {
      sessions.delete(sessionKey);
      logDebug(`Removed empty session=${sessionKey.slice(0, 8)}`);
    } else {
      broadcastPeerCount(session);
    }
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: !shuttingDown,
      service: 'koma-boombox-relay',
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      sessions: sessions.size,
      connectedClients: activeClientsById.size,
      boomboxes: totalBoomboxCount(),
      timestamp: Date.now(),
    }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MSG_BYTES });

wss.on('connection', (ws) => {
  if (shuttingDown) {
    ws.close(1001, 'Server shutting down');
    return;
  }

  const now = Date.now();
  ws.isAlive = true;
  ws.lastPongAt = now;
  ws.lastActivityAt = now;
  ws.komaSessionKey = '';
  ws.komaClientId = '';
  ws.msgTimestamps = [];

  ws.on('pong', () => {
    ws.isAlive = true;
    ws.lastPongAt = Date.now();
    ws.lastActivityAt = ws.lastPongAt;
    logDebug(`WS protocol PONG client=${ws.komaClientId || 'unjoined'}`);
  });

  ws.on('message', (data) => {
    const ts = Date.now();
    ws.isAlive = true;
    ws.lastActivityAt = ts;

    // Sliding-window rate limiter per socket
    ws.msgTimestamps = ws.msgTimestamps.filter((t) => ts - t < 10_000);
    if (ws.msgTimestamps.length >= MAX_MSGS_PER_10S) {
      safeSend(ws, { type: 'error', code: 'RATE_LIMIT', message: 'Too many messages' });
      return;
    }
    ws.msgTimestamps.push(ts);

    if (data.length > MAX_MSG_BYTES) return;
    let msg;
    try {
      msg = JSON.parse(data.toString('utf8'));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    const msgType = msg.type.toUpperCase();

    // Application-level HEARTBEAT / PING support
    if (msgType === 'HEARTBEAT' || msgType === 'PING') {
      ws.lastPongAt = ts;
      const replyClientId = sanitizeStr(msg.clientId || ws.komaClientId, 64);
      const session = ws.komaSessionKey ? sessions.get(ws.komaSessionKey) : null;
      safeSend(ws, {
        type: 'pong',
        ack: msgType,
        clientId: replyClientId,
        ts: Number.isFinite(msg.ts) ? Number(msg.ts) : ts,
        serverTimeMs: ts,
        peers: session ? session.clients.size : 0,
      });
      logDebug(`${msgType} -> PONG client=${replyClientId || 'unjoined'}`);
      return;
    }

    if (msgType === 'JOIN') {
      if (!isSafeSessionKey(msg.sessionKey)) {
        safeSend(ws, { type: 'error', code: 'INVALID_SESSION', message: 'Invalid sessionKey' });
        return;
      }
      const nextClientId = isSafeClientId(msg.clientId)
        ? msg.clientId.trim()
        : `anon-${Math.random().toString(36).slice(2, 10)}`;
      const restored = Boolean(msg.restore);

      // Evict any stale duplicate socket with the same clientId BEFORE adding the new one
      const existingGlobalWs = activeClientsById.get(nextClientId);
      if (existingGlobalWs && existingGlobalWs !== ws) {
        logInfo(`Replacing duplicate session socket for client=${nextClientId}`);
        const oldSessionKey = existingGlobalWs.komaSessionKey;
        const oldSession = oldSessionKey ? sessions.get(oldSessionKey) : null;
        if (oldSession && oldSession.clients.get(nextClientId) === existingGlobalWs) {
          oldSession.clients.delete(nextClientId);
          if (oldSessionKey !== msg.sessionKey && oldSession.clients.size === 0) {
            sessions.delete(oldSessionKey);
          }
        }
        existingGlobalWs.komaSessionKey = '';
        existingGlobalWs.komaClientId = '';
        try { existingGlobalWs.close(4000, 'Replaced by newer session'); } catch {}
      }

      // If this socket was previously in a different session, leave it cleanly
      if (ws.komaSessionKey && ws.komaSessionKey !== msg.sessionKey) {
        removeClientFromSession(ws, 'switch-session');
      }

      ws.komaSessionKey = msg.sessionKey;
      ws.komaClientId = nextClientId;
      activeClientsById.set(nextClientId, ws);

      const session = getOrCreateSession(ws.komaSessionKey);
      session.clients.set(nextClientId, ws);

      logInfo(`Client ${restored ? 'restored' : 'joined'} session=${ws.komaSessionKey.slice(0, 8)} client=${nextClientId} peers=${session.clients.size}`);

      // Optional inline Boombox restoration payload on reconnect
      if (Array.isArray(msg.boomboxes)) {
        for (const rawBb of msg.boomboxes.slice(0, 8)) {
          if (!rawBb || typeof rawBb !== 'object') continue;
          if (!session.boomboxes.has(rawBb.id) && session.boomboxes.size >= MAX_BOOMBOXES_PER_SESSION) continue;
          session.seq += 1;
          const sanitized = sanitizeBoombox(rawBb, nextClientId, session.seq);
          if (sanitized) {
            session.boomboxes.set(sanitized.id, sanitized);
            broadcast(session, { type: 'boombox_update', boombox: sanitized, serverSeq: sanitized.serverSeq, serverTimeMs: Date.now() }, ws);
          }
        }
      }

      sendSnapshot(ws, session, restored);
      broadcastPeerCount(session);
      return;
    }

    if (msgType === 'LEAVE') {
      removeClientFromSession(ws, 'leave');
      ws.komaSessionKey = '';
      return;
    }

    const session = ws.komaSessionKey ? sessions.get(ws.komaSessionKey) : null;
    if (!session) return;

    if (msgType === 'SYNC_REQUEST') {
      sendSnapshot(ws, session, false);
      return;
    }

    if (msgType === 'BOOMBOX_UPDATE') {
      const nextSeq = ++session.seq;
      const sanitized = sanitizeBoombox(msg.boombox, ws.komaClientId, nextSeq);
      if (!sanitized) return;
      const existing = session.boomboxes.get(sanitized.id);
      if (!existing && session.boomboxes.size >= MAX_BOOMBOXES_PER_SESSION) {
        return;
      }
      // Prevent one player from hijacking another player's portable Boombox
      if (existing && existing.mode === 'PORTABLE' && existing.ownerClientId !== ws.komaClientId) {
        return;
      }
      session.boomboxes.set(sanitized.id, sanitized);
      logDebug(`BOOMBOX_UPDATE session=${ws.komaSessionKey.slice(0, 8)} id=${sanitized.id} state=${sanitized.state} mode=${sanitized.mode} seq=${nextSeq}`);
      broadcast(session, {
        type: 'boombox_update',
        boombox: sanitized,
        serverSeq: nextSeq,
        serverTimeMs: Date.now(),
      }, ws);
      return;
    }

    if (msgType === 'BOOMBOX_REMOVE') {
      const id = sanitizeStr(msg.boomboxId, 80);
      if (!id) return;
      const existing = session.boomboxes.get(id);
      if (existing && (existing.ownerClientId === ws.komaClientId || existing.mode === 'PLACED')) {
        session.boomboxes.delete(id);
        session.seq += 1;
        logDebug(`BOOMBOX_REMOVE session=${ws.komaSessionKey.slice(0, 8)} id=${id} seq=${session.seq}`);
        broadcast(session, {
          type: 'boombox_remove',
          boomboxId: id,
          serverSeq: session.seq,
          serverTimeMs: Date.now(),
        }, ws);
      }
    }
  });

  ws.on('close', (code) => removeClientFromSession(ws, `close:${code}`));
  ws.on('error', (err) => {
    logWarn(`Socket error client=${ws.komaClientId || 'unjoined'}: ${err.message}`);
    removeClientFromSession(ws, 'error');
  });
});

// Periodic WebSocket PING/PONG sweep + stale Boombox cleanup
const sweepTimer = setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    const idleMs = now - Math.max(ws.lastPongAt || 0, ws.lastActivityAt || 0);
    if (!ws.isAlive || idleMs > CLIENT_TIMEOUT_MS) {
      logWarn(`Terminating unresponsive client=${ws.komaClientId || 'unjoined'} idleMs=${idleMs}`);
      removeClientFromSession(ws, 'timeout');
      try { ws.terminate(); } catch {}
      continue;
    }
    ws.isAlive = false;
    try { ws.ping(); } catch {}
  }

  for (const [key, session] of sessions.entries()) {
    for (const [id, bb] of session.boomboxes.entries()) {
      if (now - bb.updatedAtMs > STALE_BOOMBOX_TTL_MS) {
        session.boomboxes.delete(id);
        session.seq += 1;
        broadcast(session, {
          type: 'boombox_remove',
          boomboxId: id,
          serverSeq: session.seq,
          serverTimeMs: now,
        });
      }
    }
    if (session.clients.size === 0) {
      sessions.delete(key);
    }
  }
}, PROTOCOL_PING_INTERVAL_MS);

function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logInfo(`Received ${signal}, shutting down cleanly...`);
  clearInterval(sweepTimer);
  for (const ws of wss.clients) {
    try { ws.close(1001, 'Server shutting down'); } catch {}
  }
  wss.close(() => {
    server.close(() => {
      logInfo('Relay stopped.');
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('uncaughtException', (err) => {
  logWarn(`Uncaught exception (kept alive): ${err.message}`);
});

server.listen(PORT, HOST, () => {
  logInfo(`Listening on ws://${HOST}:${PORT} (health: /health, heartbeatMs=${PROTOCOL_PING_INTERVAL_MS}, timeoutMs=${CLIENT_TIMEOUT_MS})`);
});
