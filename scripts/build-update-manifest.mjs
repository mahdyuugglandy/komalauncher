#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Builds the KOMA-UPDATE/ directory structure and signed differential manifest.json:
 *
 * KOMA-UPDATE/
 *   stable/
 *     manifest.json
 *     files/<rel-path>
 *   versions/
 *     <version>/manifest.json
 *   patches/
 *     <prevVersion>-to-<version>/files/<changed-rel-path>
 *
 * Usage:
 *   node scripts/build-update-manifest.mjs \
 *     --input ./koma-launcher/build/jpackage/app-image/"KOMA Launcher" \
 *     --version 1.0.1 \
 *     --prev-manifest ./public/data/manifest.json \
 *     --base-url https://mahdyuugglandy.github.io/komalauncher/KOMA-UPDATE/stable/files \
 *     --out ./public/KOMA-UPDATE \
 *     --min-version 1.0.0 \
 *     --installer-url https://github.com/mahdyuugglandy/komalauncher/releases/download/v1.0.1/KOMA-Launcher-Setup.exe \
 *     --notes "Bug fixes|Performance improvements" \
 *     --private-key ./.koma-signing-keys/koma-update-private.pem
 */

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      args[key] = val;
    }
  }
  return args;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function walkFiles(rootDir, baseDir = rootDir, out = []) {
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const full = path.join(rootDir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({ full, rel });
    }
  }
  return out;
}

export function canonicalManifestBytes(manifest) {
  const sortedFiles = [...(manifest.files || [])]
    .sort((a, b) => a.path.replace(/\\/g, '/').localeCompare(b.path.replace(/\\/g, '/')))
    .map((f) => ({
      path: f.path.replace(/\\/g, '/'),
      sha256: String(f.sha256 || '').toLowerCase(),
      size: Number(f.size || 0),
      url: String(f.url || ''),
    }));

  const canonical = {
    version: String(manifest.version || ''),
    minimumVersion: String(manifest.minimumVersion || ''),
    channel: String(manifest.channel || 'stable'),
    releaseDate: String(manifest.releaseDate || ''),
    mandatory: Boolean(manifest.mandatory),
    maintenance: Boolean(manifest.maintenance),
    fullInstallerUrl: String(manifest.fullInstallerUrl || ''),
    fullInstallerSha256: String(manifest.fullInstallerSha256 || '').toLowerCase(),
    fullInstallerSize: Number(manifest.fullInstallerSize || 0),
    files: sortedFiles,
  };
  return Buffer.from(JSON.stringify(canonical), 'utf8');
}

export function signManifest(manifest, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  const sig = crypto.sign(null, canonicalManifestBytes(manifest), key);
  return sig.toString('base64');
}

export function verifyManifest(manifest, publicKeyB64) {
  const der = Buffer.from(publicKeyB64, 'base64');
  const key = crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  const sig = Buffer.from(manifest.signature || '', 'base64');
  return crypto.verify(null, canonicalManifestBytes(manifest), key, sig);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isMain) {
  const args = parseArgs(process.argv);
  const inputDir = args.input ? path.resolve(args.input) : null;
  const version = args.version || '1.0.0';
  const minVersion = args['min-version'] || '1.0.0';
  const baseUrl = (args['base-url'] || 'https://mahdyuugglandy.github.io/komalauncher/KOMA-UPDATE/stable/files').replace(/\/+$/, '');
  const outRoot = path.resolve(args.out || './public/KOMA-UPDATE');
  const channel = args.channel || 'stable';
  const releaseNotes = args.notes ? args.notes.split('|').map((s) => s.trim()).filter(Boolean) : [`KOMA Launcher ${version}`];
  const mandatory = args.mandatory === 'true';

  if (!inputDir || !fs.existsSync(inputDir)) {
    console.error('Error: --input <app-image-dir> is required and must exist.');
    process.exit(1);
  }

  const prevManifest = args['prev-manifest'] && fs.existsSync(args['prev-manifest'])
    ? JSON.parse(fs.readFileSync(args['prev-manifest'], 'utf8'))
    : null;
  const prevMap = new Map((prevManifest?.files || []).map((f) => [f.path, f.sha256]));

  const stableFilesDir = path.join(outRoot, channel, 'files');
  const versionDir = path.join(outRoot, 'versions', version);
  fs.mkdirSync(stableFilesDir, { recursive: true });
  fs.mkdirSync(versionDir, { recursive: true });

  const patchFolder = prevManifest && prevManifest.version && prevManifest.version !== version
    ? path.join(outRoot, 'patches', `${prevManifest.version}-to-${version}`, 'files')
    : null;

  const entries = walkFiles(inputDir);
  const files = [];
  let changedCount = 0;

  for (const { full, rel } of entries) {
    // Never include user data folders in update manifest
    const lower = rel.toLowerCase();
    if (lower.startsWith('saves/') || lower.startsWith('instances/') || lower.startsWith('db/') || lower === 'settings.json') {
      continue;
    }
    const stat = fs.statSync(full);
    const hash = sha256File(full);
    const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
    files.push({
      path: rel,
      url: `${baseUrl}/${encodedRel}`,
      sha256: hash,
      size: stat.size,
      critical: true,
    });

    const destStable = path.join(stableFilesDir, rel);
    fs.mkdirSync(path.dirname(destStable), { recursive: true });
    fs.copyFileSync(full, destStable);

    if (patchFolder && prevMap.get(rel) !== hash) {
      changedCount++;
      const destPatch = path.join(patchFolder, rel);
      fs.mkdirSync(path.dirname(destPatch), { recursive: true });
      fs.copyFileSync(full, destPatch);
    }
  }

  let fullInstallerSha256 = args['installer-sha256'] || '';
  let fullInstallerSize = Number(args['installer-size'] || 0);
  if (args.installer && fs.existsSync(args.installer)) {
    fullInstallerSha256 = sha256File(args.installer);
    fullInstallerSize = fs.statSync(args.installer).size;
  }

  const manifest = {
    version,
    minimumVersion: minVersion,
    channel,
    releaseDate: new Date().toISOString().slice(0, 10),
    mandatory,
    maintenance: false,
    maintenanceMessage: '',
    estimatedReturn: '',
    releaseNotes,
    fullInstallerUrl: args['installer-url'] || `https://github.com/mahdyuugglandy/komalauncher/releases/download/v${version}/KOMA-Launcher-Setup.exe`,
    fullInstallerSha256,
    fullInstallerSize,
    files,
    signature: '',
  };

  const privKeyEnv = (process.env.KOMA_SIGNING_PRIVATE_KEY || '').trim();
  const privKeyFile = args['private-key'] && fs.existsSync(args['private-key'])
    ? fs.readFileSync(args['private-key'], 'utf8')
    : '';
  const privPem = privKeyEnv || privKeyFile;

  if (privPem) {
    manifest.signature = signManifest(manifest, privPem);
    console.log('Manifest signed with Ed25519.');
  } else {
    console.warn('Warning: No private key supplied. Manifest written unsigned.');
  }

  const outJson = JSON.stringify(manifest, null, 2);
  fs.writeFileSync(path.join(outRoot, channel, 'manifest.json'), outJson, 'utf8');
  fs.writeFileSync(path.join(versionDir, 'manifest.json'), outJson, 'utf8');
  console.log(`Built KOMA-UPDATE manifest v${version} (${files.length} files, ${changedCount} changed vs previous).`);
}
