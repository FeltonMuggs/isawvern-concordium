// The office's side: prove a receipt matches a real intake and the caller's consent,
// using the salt only the office holds. Nothing personal is ever needed on-chain.
//
//   node scripts/verify-receipt.mjs evidence/receipt-VRN-2026-0001.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, canonical } from '../src/config.mjs';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/verify-receipt.mjs evidence/receipt-<ref>.json');
const { receipt, receiptHash, onChain } = JSON.parse(fs.readFileSync(file, 'utf8'));
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

const salts = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'receipt-salts.local.json'), 'utf8'));
const entry = salts[receiptHash];
if (!entry) throw new Error('No salt for this receipt on this machine; only the office that holds it can verify.');
const intake = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'intakes.json'), 'utf8')).find((i) => i.ref === receipt.intakeRef);

const checks = {
  'receipt hash recomputes': sha256(canonical(receipt)) === receiptHash,
  'intake fields match commitment': sha256(entry.salt + canonical(intake.fields)) === receipt.intakeCommitment,
  'consent record matches commitment': sha256(entry.salt + canonical({ intakeRef: intake.ref, ...intake.consent })) === receipt.consent.commitment,
  'consent was given before completion': intake.consent.given === true && Date.parse(intake.consent.at) <= Date.parse(intake.completedAt),
  'receipt contains no personal data': !Object.values(intake.fields).some((v) => JSON.stringify(receipt).includes(v) && !receipt.county?.includes(v)),
};
for (const [k, v] of Object.entries(checks)) console.log(`${v ? '✓' : '✗'} ${k}`);
console.log(`\non-chain anchor: ${onChain?.anchorTxUrl ?? '(none)'}`);
console.log(`anchor data should read: ISAWVERN-RECEIPT v1 ${receipt.intakeRef} sha256:${receiptHash}`);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
