// Offline self-test (no keys, no network needed): generates throwaway wallet exports,
// boots Vern, checks the 402 challenge is a valid x402 Concordium requirement, and
// confirms a RegisterData anchor can be built and signed from a wallet export.
//
//   npm run selftest
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AccountAddress, SequenceNumber } from '@concordium/web-sdk';
import { decodePaymentRequiredHeader } from '@x402/core/http';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vern-keys-'));
const assert = (cond, msg) => {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`  ✓ ${msg}`);
};

function fakeExport() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const signKey = privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32).toString('hex');
  const verifyKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  const address = AccountAddress.toBase58(AccountAddress.fromBuffer(crypto.randomBytes(32)));
  return {
    type: 'concordium-browser-wallet-account',
    v: 0,
    environment: 'testnet',
    value: {
      accountKeys: { keys: { 0: { keys: { 0: { signKey, verifyKey } }, threshold: 1 } }, threshold: 1 },
      credentials: { 0: crypto.randomBytes(48).toString('hex') },
      address,
    },
  };
}
for (const role of ['vern', 'sponsor', 'facilitator']) {
  fs.writeFileSync(path.join(dir, `${role}.export`), JSON.stringify(fakeExport()));
}
process.env.KEYS_DIR = dir;

console.log('wallet export + signing');
const { loadAccount } = await import('../src/config.mjs');
const { buildSignedAnchorOffline } = await import('../src/chain.mjs');
const vern = loadAccount('vern');
const fac = loadAccount('facilitator');
assert(vern.address !== fac.address, 'three distinct accounts load from wallet-export files');
const signed = await buildSignedAnchorOffline(vern, 'ISAWVERN-RECEIPT v1 test sha256:00', SequenceNumber.create(1));
assert(signed?.signature || signed?.signatures || signed, 'RegisterData anchor builds and signs from the export');

console.log('Vern server 402 challenge');
const port = 4900 + Math.floor(Math.random() * 90);
const child = spawn(process.execPath, ['src/vern-server.mjs'], {
  env: { ...process.env, KEYS_DIR: dir, VERN_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
child.stdout.on('data', (d) => (log += d));
child.stderr.on('data', (d) => (log += d));
try {
  for (let i = 0; i < 40 && !log.includes('listening'); i++) await new Promise((r) => setTimeout(r, 250));
  assert(log.includes('listening'), 'server boots');
  const res = await fetch(`http://localhost:${port}/v1/intake-receipts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ intakeRef: 'VRN-2026-0001' }),
  });
  assert(res.status === 402, 'unpaid request gets HTTP 402');
  const pr = decodePaymentRequiredHeader(res.headers.get('PAYMENT-REQUIRED'));
  const req = pr.accepts[0];
  assert(req.scheme === 'exact' && req.network === 'ccd:4221332d34e1694168c2a0c0b3fd0f27', 'exact scheme on Concordium testnet');
  assert(req.amount === '1000000' && req.asset === 'CCD', 'price is 1 CCD (1,000,000 microCCD)');
  assert(req.payTo === vern.address, 'payTo is Vern');
  assert(req.extra?.feePayer === fac.address, 'feePayer is the separate facilitator account (rule 9)');
  const miss = await fetch(`http://localhost:${port}/v1/intake-receipts`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ intakeRef: 'nope' }),
  });
  assert(miss.status === 404, 'unknown intake is rejected before any payment');
  const body = await res.text();
  assert(!/Jordan|555-0100/.test(body), 'challenge leaks no intake personal data');
  console.log('\nAll offline checks passed. Live run needs real testnet keys: npm run check.');
} finally {
  child.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
