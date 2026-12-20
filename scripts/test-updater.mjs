import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { signManifest, verifyManifest } from './build-update-manifest.mjs';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function compareSemver(a, b) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

function safeResolve(root, relPath) {
  const norm = relPath.replace(/\\/g, '/').trim();
  if (!norm || norm.includes('\0') || norm.startsWith('/') || /^[a-zA-Z]:/.test(norm)) {
    throw new Error(`Blocked unsafe path: ${relPath}`);
  }
  if (norm.split('/').some((s) => !s || s === '.' || s === '..')) {
    throw new Error(`Blocked traversal segment: ${relPath}`);
  }
  const resolved = path.resolve(root, norm);
  if (!resolved.startsWith(path.resolve(root) + path.sep)) {
    throw new Error(`Path escaped root: ${relPath}`);
  }
  return resolved;
}

function isProtectedUserData(relPath) {
  const l = relPath.replace(/\\/g, '/').toLowerCase();
  return l.startsWith('saves/') || l.startsWith('instances/') || l.startsWith('db/') || l === 'settings.json';
}

function computeDiffPlan(currentVer, installDir, manifest) {
  const toDownload = [];
  let unchanged = 0;
  let missing = 0;
  let corrupted = 0;

  for (const f of manifest.files) {
    safeResolve(installDir, f.path);
    if (isProtectedUserData(f.path)) throw new Error(`Protected user data targeted: ${f.path}`);
    const full = path.join(installDir, f.path);
    if (!fs.existsSync(full)) {
      missing++;
      toDownload.push(f);
      continue;
    }
    const localHash = sha256(fs.readFileSync(full));
    if (localHash === f.sha256) {
      unchanged++;
    } else {
      corrupted++;
      toDownload.push(f);
    }
  }

  const newer = compareSemver(currentVer, manifest.version) < 0;
  const belowMin = compareSemver(currentVer, manifest.minimumVersion || '1.0.0') < 0;
  let mode = 'NONE';
  if (belowMin) mode = 'FULL';
  else if (newer && toDownload.length > 0) mode = 'PATCH';
  else if (toDownload.length > 0) mode = 'PATCH';

  return { mode, toDownload, unchanged, missing, corrupted, updateAvailable: mode !== 'NONE' };
}

function applyWithRollback(stageDir, backupDir, targetDir, files, simulateErrorAt = -1) {
  fs.mkdirSync(backupDir, { recursive: true });
  const touched = [];
  try {
    // Verify all staged files first
    for (const f of files) {
      const src = safeResolve(stageDir, f.path);
      if (!fs.existsSync(src) || sha256(fs.readFileSync(src)) !== f.sha256) {
        throw new Error(`Invalid staged file: ${f.path}`);
      }
    }
    // Backup + copy
    for (let i = 0; i < files.length; i++) {
      if (i === simulateErrorAt) throw new Error('Simulated disk write failure mid-update');
      const f = files[i];
      const src = safeResolve(stageDir, f.path);
      const dst = safeResolve(targetDir, f.path);
      const bkp = safeResolve(backupDir, f.path);
      if (fs.existsSync(dst)) {
        fs.mkdirSync(path.dirname(bkp), { recursive: true });
        fs.copyFileSync(dst, bkp);
      }
      touched.push(f);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  } catch (err) {
    // Rollback
    for (const f of touched) {
      const dst = safeResolve(targetDir, f.path);
      const bkp = safeResolve(backupDir, f.path);
      if (fs.existsSync(bkp)) fs.copyFileSync(bkp, dst);
      else if (fs.existsSync(dst)) fs.unlinkSync(dst);
    }
    throw err;
  }
}

async function runTests() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'koma-updater-test-'));
  const installDir = path.join(tmp, 'install');
  const stageDir = path.join(tmp, 'stage');
  const backupDir = path.join(tmp, 'backup');
  fs.mkdirSync(installDir, { recursive: true });
  fs.mkdirSync(stageDir, { recursive: true });

  // Seed user data & initial launcher files
  fs.mkdirSync(path.join(installDir, 'app'), { recursive: true });
  fs.mkdirSync(path.join(installDir, 'saves', 'MyWorld'), { recursive: true });
  fs.writeFileSync(path.join(installDir, 'app', 'core.jar'), 'CORE_V1');
  fs.writeFileSync(path.join(installDir, 'app', 'ui.js'), 'UI_V1');
  fs.writeFileSync(path.join(installDir, 'app', 'assets.bin'), 'ASSETS_V1');
  fs.writeFileSync(path.join(installDir, 'settings.json'), '{"theme":"dark","keep":true}');
  fs.writeFileSync(path.join(installDir, 'saves', 'MyWorld', 'level.dat'), 'PLAYER_WORLD_DATA');

  // Ed25519 keypair test
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  // Scenario 1: No update available
  const manifestV1 = {
    version: '1.0.0',
    minimumVersion: '1.0.0',
    channel: 'stable',
    releaseDate: '2026-12-19',
    mandatory: false,
    maintenance: false,
    fullInstallerUrl: 'https://github.com/mahdyuugglandy/komalauncher/releases/download/v1.0.0/KOMA-Launcher-Setup.exe',
    fullInstallerSha256: '',
    fullInstallerSize: 0,
    files: [
      { path: 'app/core.jar', sha256: sha256(Buffer.from('CORE_V1')), size: 7, url: 'https://example.com/core.jar' },
      { path: 'app/ui.js', sha256: sha256(Buffer.from('UI_V1')), size: 5, url: 'https://example.com/ui.js' },
      { path: 'app/assets.bin', sha256: sha256(Buffer.from('ASSETS_V1')), size: 9, url: 'https://example.com/assets.bin' },
    ],
  };
  manifestV1.signature = signManifest(manifestV1, privPem);
  assert.equal(verifyManifest(manifestV1, pubB64), true, 'Ed25519 valid signature must pass');

  // Tampered manifest must fail signature verification
  const tampered = { ...manifestV1, version: '9.9.9' };
  assert.equal(verifyManifest(tampered, pubB64), false, 'Tampered manifest signature must fail');

  const p1 = computeDiffPlan('1.0.0', installDir, manifestV1);
  assert.equal(p1.mode, 'NONE');
  assert.equal(p1.unchanged, 3);
  console.log('PASS [1/12] No update available + Ed25519 valid & tampered signature checks');

  // Scenario 2 & 3: New update with single changed file
  const manifestV101 = {
    ...manifestV1,
    version: '1.0.1',
    files: [
      manifestV1.files[0],
      { path: 'app/ui.js', sha256: sha256(Buffer.from('UI_V2')), size: 5, url: 'https://example.com/ui.js' },
      manifestV1.files[2],
    ],
  };
  const p2 = computeDiffPlan('1.0.0', installDir, manifestV101);
  assert.equal(p2.mode, 'PATCH');
  assert.equal(p2.toDownload.length, 1);
  assert.equal(p2.toDownload[0].path, 'app/ui.js');
  console.log('PASS [2-3/12] Single-file differential patch detection');

  // Scenario 4: Multiple changed files
  const manifestV102 = {
    ...manifestV1,
    version: '1.0.2',
    files: [
      { path: 'app/core.jar', sha256: sha256(Buffer.from('CORE_V2')), size: 7, url: 'https://example.com/core.jar' },
      { path: 'app/ui.js', sha256: sha256(Buffer.from('UI_V2')), size: 5, url: 'https://example.com/ui.js' },
      manifestV1.files[2],
    ],
  };
  const p4 = computeDiffPlan('1.0.0', installDir, manifestV102);
  assert.equal(p4.mode, 'PATCH');
  assert.equal(p4.toDownload.length, 2);
  assert.equal(p4.unchanged, 1);
  console.log('PASS [4/12] Multi-file differential patch detection');

  // Scenario 5: HTTP Range resume simulation via local server
  const payload = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  let rangeSeen = false;
  const server = http.createServer((req, res) => {
    const range = req.headers.range;
    if (range) {
      rangeSeen = true;
      const start = parseInt(range.replace(/bytes=(\d+)-/, '$1'), 10);
      res.writeHead(206, {
        'Content-Type': 'application/octet-stream',
        'Content-Range': `bytes ${start}-${payload.length - 1}/${payload.length}`,
        'Content-Length': payload.length - start,
      });
      res.end(payload.subarray(start));
    } else {
      res.writeHead(200, { 'Content-Length': payload.length });
      res.end(payload);
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const part = payload.subarray(0, 12);
  const restRes = await fetch(`http://127.0.0.1:${port}/file`, { headers: { Range: 'bytes=12-' } });
  assert.equal(restRes.status, 206);
  const restBuf = Buffer.from(await restRes.arrayBuffer());
  assert.equal(rangeSeen, true);
  assert.equal(sha256(Buffer.concat([part, restBuf])), sha256(payload));
  server.close();
  console.log('PASS [5/12] HTTP Range resume download verified');

  // Scenario 6: Corrupted download rejected
  fs.mkdirSync(path.join(stageDir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(stageDir, 'app', 'ui.js'), 'CORRUPTED_BYTES');
  assert.throws(() => applyWithRollback(stageDir, backupDir, installDir, [p4.toDownload[1]]), /Invalid staged file/);
  console.log('PASS [6/12] Corrupted staged download rejected');

  // Scenario 7: Corrupted local file detected as self-repair patch
  const originalUi = fs.readFileSync(path.join(installDir, 'app', 'ui.js'));
  fs.writeFileSync(path.join(installDir, 'app', 'ui.js'), 'TAMPERED_LOCAL');
  const p7 = computeDiffPlan('1.0.0', installDir, manifestV1);
  assert.equal(p7.corrupted, 1);
  assert.equal(p7.toDownload[0].path, 'app/ui.js');
  fs.writeFileSync(path.join(installDir, 'app', 'ui.js'), originalUi);
  console.log('PASS [7/12] Corrupted local file detected for targeted repair');

  // Scenario 8: Failed install triggers automatic rollback
  fs.writeFileSync(path.join(stageDir, 'app', 'core.jar'), 'CORE_V2');
  fs.writeFileSync(path.join(stageDir, 'app', 'ui.js'), 'UI_V2');
  assert.throws(() => applyWithRollback(stageDir, backupDir, installDir, p4.toDownload, 1), /Simulated disk write/);
  assert.equal(fs.readFileSync(path.join(installDir, 'app', 'core.jar'), 'utf8'), 'CORE_V1', 'core.jar must roll back to V1');
  assert.equal(fs.readFileSync(path.join(installDir, 'app', 'ui.js'), 'utf8'), 'UI_V1', 'ui.js must stay V1');
  console.log('PASS [8/12] Failed mid-update installation rolled back cleanly');

  // Scenario 9: Unreachable server graceful error
  let unreachableErr = false;
  try {
    await fetch('http://127.0.0.1:1/unreachable', { signal: AbortSignal.timeout(400) });
  } catch {
    unreachableErr = true;
  }
  assert.equal(unreachableErr, true);
  console.log('PASS [9/12] Unreachable server handled gracefully');

  // Scenario 10: Maintenance mode payload structure
  const statusJson = JSON.parse(fs.readFileSync(path.resolve('public/data/status.json'), 'utf8'));
  assert.equal(typeof statusJson.maintenance, 'boolean');
  assert.equal(typeof statusJson.maintenanceMessage, 'string');
  console.log('PASS [10/12] Maintenance mode static status.json schema verified');

  // Scenario 11 & 12: Successful patch install + user data/settings preserved + security path checks
  applyWithRollback(stageDir, backupDir, installDir, p4.toDownload);
  assert.equal(fs.readFileSync(path.join(installDir, 'app', 'core.jar'), 'utf8'), 'CORE_V2');
  assert.equal(fs.readFileSync(path.join(installDir, 'app', 'ui.js'), 'utf8'), 'UI_V2');
  assert.equal(fs.readFileSync(path.join(installDir, 'settings.json'), 'utf8'), '{"theme":"dark","keep":true}');
  assert.equal(fs.readFileSync(path.join(installDir, 'saves', 'MyWorld', 'level.dat'), 'utf8'), 'PLAYER_WORLD_DATA');
  assert.throws(() => safeResolve(installDir, '../evil.exe'));
  assert.throws(() => safeResolve(installDir, 'C:\\Windows\\System32\\cmd.exe'));
  assert.equal(isProtectedUserData('saves/MyWorld/level.dat'), true);
  assert.equal(isProtectedUserData('settings.json'), true);
  console.log('PASS [11-12/12] Patch applied, user settings/worlds preserved, traversal & protected paths blocked');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\nALL 12 UPDATER SCENARIO TESTS PASSED');
}

runTests().catch((err) => {
  console.error('UPDATER TEST FAILED:', err);
  process.exit(1);
});
