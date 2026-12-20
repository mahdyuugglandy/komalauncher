#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates an Ed25519 keypair for signing KOMA Launcher differential update manifests.
 * - Private key is written outside public/ and MUST NEVER be committed to Git or bundled in the launcher.
 * - Public key (Base64 SPKI DER) is printed so you can paste it into ManifestVerifier.java.
 */
const outDir = path.resolve(process.argv[2] || '.koma-signing-keys');
fs.mkdirSync(outDir, { recursive: true });

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const pubSpkiDer = publicKey.export({ type: 'spki', format: 'der' });
const pubB64 = pubSpkiDer.toString('base64');
const pubPem = publicKey.export({ type: 'spki', format: 'pem' });

const privPath = path.join(outDir, 'koma-update-private.pem');
const pubPath = path.join(outDir, 'koma-update-public.pem');
const pubB64Path = path.join(outDir, 'koma-update-public.b64');

fs.writeFileSync(privPath, privPem, { mode: 0o600 });
fs.writeFileSync(pubPath, pubPem, { mode: 0o644 });
fs.writeFileSync(pubB64Path, pubB64 + '\n', { mode: 0o644 });

console.log('Ed25519 keypair generated in:', outDir);
console.log('');
console.log('PRIVATE KEY (KEEP SECRET — NEVER commit or put in launcher):');
console.log(' ', privPath);
console.log('');
console.log('PUBLIC KEY (Base64 SPKI — safe to paste in ManifestVerifier.java DEFAULT_PUBLIC_KEY_B64):');
console.log(pubB64);
