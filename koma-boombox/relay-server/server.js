import http from 'node:http';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_MSG_BYTES = Number(process.env.MAX_MSG_BYTES || 8192);
const MAX_MSGS_PER_10S = Number(process.env.MAX_MSGS_PER_10S || 40);
const MAX_BOOMBOXES_PER_SESSION = Number(process.env.MAX_BOOMBOXES_PER_SESSION || 32);
const STALE_BOOMBOX_TTL_MS = Number(process.env.STALE_BOOMBOX_TTL_MS || 30 * 60 * 1000);
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 25_000);

const VALID_STATES = new Set(['STOPPED', 'BUFFERING', 'PLAYING', 'PAUSED', 'ERROR']);

/** @type {Map<string, { clients: Set<import('ws').WebSocket>, boomboxes: Map<string, any> }>} */
const sessions = new Map();

function sanitizeStr(val, maxLen = 96) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
}

function isSafeSessionKey(key) {
  return typeof key === 'string' && /^[a-z0-9_-]{8,64}$/i.test(key);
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

function sanitizeBoombox(raw, ownerClientId) {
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
  };
}

function getOrCreateSession(sessionKey) {
  let s = sessions.get(sessionKey);
  if (!s) {
    s = { clients: new Set(), boomboxes: new Map() };
    sessions.set(sessionKey, s);
  }
  return s;
}

function broadcast(session, payload, excludeWs = null) {
  const json = JSON.stringify(payload);
  for (const client of session.clients) {
    if (client !== excludeWs && client.readyState === 1) {
      client.send(json);
    }
  }
}

function removeClientFromSession(ws) {
  const sessionKey = ws.komaSessionKey;
  if (!sessionKey) return;
  const session = sessions.get(sessionKey);
  if (!session) return;
  session.clients.delete(ws);

  // Clean up portable Boomboxes owned by the departing client
  for (const [id, bb] of session.boomboxes.entries()) {
    if (bb.mode === 'PORTABLE' && bb.ownerClientId === ws.komaClientId) {
      session.boomboxes.delete(id);
      broadcast(session, { type: 'boombox_remove', boomboxId: id });
    }
  }

  if (session.clients.size === 0) {
    sessions.delete(sessionKey);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, sessions: sessions.size }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server, maxPayload: MAX_MSG_BYTES });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.komaSessionKey = '';
  ws.komaClientId = '';
  ws.msgTimestamps = [];

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (data) => {
    // Simple sliding-window rate limiter per client
    const now = Date.now();
    ws.msgTimestamps = ws.msgTimestamps.filter((ts) => now - ts < 10_000);
    if (ws.msgTimestamps.length >= MAX_MSGS_PER_10S) {
      return;
    }
    ws.msgTimestamps.push(now);

    if (data.length > MAX_MSG_BYTES) return;
    let msg;
    try {
      msg = JSON.parse(data.toString('utf8'));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') {
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'pong', ts: now }));
      return;
    }

    if (msg.type === 'join') {
      if (!isSafeSessionKey(msg.sessionKey)) return;
      removeClientFromSession(ws);
      ws.komaSessionKey = msg.sessionKey;
      ws.komaClientId = sanitizeStr(msg.clientId, 64) || 'anon';
      const session = getOrCreateSession(ws.komaSessionKey);
      session.clients.add(ws);
      ws.send(JSON.stringify({
        type: 'snapshot',
        boomboxes: Array.from(session.boomboxes.values()),
      }));
      return;
    }

    const session = sessions.get(ws.komaSessionKey);
    if (!session) return;

    if (msg.type === 'boombox_update') {
      const sanitized = sanitizeBoombox(msg.boombox, ws.komaClientId);
      if (!sanitized) return;
      if (!session.boomboxes.has(sanitized.id) && session.boomboxes.size >= MAX_BOOMBOXES_PER_SESSION) {
        return;
      }
      session.boomboxes.set(sanitized.id, sanitized);
      broadcast(session, { type: 'boombox_update', boombox: sanitized }, ws);
      return;
    }

    if (msg.type === 'boombox_remove') {
      const id = sanitizeStr(msg.boomboxId, 80);
      if (!id) return;
      const existing = session.boomboxes.get(id);
      if (existing && (existing.ownerClientId === ws.komaClientId || existing.mode === 'PLACED')) {
        session.boomboxes.delete(id);
        broadcast(session, { type: 'boombox_remove', boomboxId: id }, ws);
      }
    }
  });

  ws.on('close', () => removeClientFromSession(ws));
  ws.on('error', () => removeClientFromSession(ws));
});

// Periodic heartbeat + stale Boombox sweep
setInterval(() => {
  const now = Date.now();
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
  for (const [key, session] of sessions.entries()) {
    for (const [id, bb] of session.boomboxes.entries()) {
      if (now - bb.updatedAtMs > STALE_BOOMBOX_TTL_MS) {
        session.boomboxes.delete(id);
        broadcast(session, { type: 'boombox_remove', boomboxId: id });
      }
    }
    if (session.clients.size === 0) {
      sessions.delete(key);
    }
  }
}, HEARTBEAT_MS);

server.listen(PORT, HOST, () => {
  console.log(`[KOMA Boombox Relay] listening on ws://${HOST}:${PORT} (health: /health)`);
});
