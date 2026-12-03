// Sponsor spending limits (soft controls, enforced in the sponsor's own code before it signs).
//
// Concordium's Protocol-Level Locks (simple locks due on testnet/mainnet in January 2027) will
// enforce the same rules on-chain: allowed recipients, an amount cap, an expiry. Each rule
// below maps to a lock field so it can be swapped for a lock without changing the flow:
//
//   rule                 -> lock field
//   allowedPayees        -> recipients
//   maxPerPaymentMicro   -> (per-send amount; enhanced locks)
//   dailyCapMicro        -> locked amount, re-funded daily
//   asset/network        -> token in the lock
import fs from 'node:fs';
import path from 'node:path';
import { NETWORK, ROOT } from './config.mjs';

export const DEFAULT_POLICY = {
  asset: 'CCD',
  network: NETWORK,
  maxPerPaymentMicro: BigInt(process.env.SPONSOR_MAX_PER_INTAKE_MICRO || 1_000_000), // 1 CCD per intake
  dailyCapMicro: BigInt(process.env.SPONSOR_DAILY_CAP_MICRO || 5_000_000), // 5 CCD per UTC day
  maxIntakesPerDay: Number(process.env.SPONSOR_MAX_INTAKES_PER_DAY || 5),
  // Payees are added at runtime only after their Verified by Concordium badge checks out.
  allowedPayees: (process.env.SPONSOR_ALLOWED_PAYEES || '').split(',').filter(Boolean),
};

const LEDGER = process.env.SPONSOR_LEDGER || path.join(ROOT, 'evidence', 'sponsor-ledger.json');
const today = (d = new Date()) => d.toISOString().slice(0, 10);

export function readLedger(file = LEDGER) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { payments: [] };
}

/** Totals for one UTC day. */
export function spentOn(ledger, day = today()) {
  const rows = ledger.payments.filter((p) => p.day === day);
  return { count: rows.length, micro: rows.reduce((s, p) => s + BigInt(p.amountMicro), 0n), intakes: rows.map((p) => p.intakeRef) };
}

/**
 * Decide whether the sponsor may pay these x402 requirements. Returns { ok, reasons[] }.
 * Pure function: no network, no signing.
 */
export function checkPayment({ requirements, intakeRef, policy = DEFAULT_POLICY, ledger = readLedger(), day = today() }) {
  const reasons = [];
  const amount = BigInt(requirements.amount);
  const spent = spentOn(ledger, day);

  if (requirements.network !== policy.network) reasons.push(`network ${requirements.network} is not ${policy.network}`);
  if (requirements.asset !== policy.asset) reasons.push(`asset ${requirements.asset} is not ${policy.asset}`);
  if (!policy.allowedPayees.includes(requirements.payTo)) reasons.push(`payee ${requirements.payTo} is not on the allow-list`);
  if (amount > policy.maxPerPaymentMicro) reasons.push(`price ${amount} microCCD exceeds per-intake cap ${policy.maxPerPaymentMicro}`);
  if (spent.micro + amount > policy.dailyCapMicro) reasons.push(`would exceed daily cap: ${spent.micro} + ${amount} > ${policy.dailyCapMicro} microCCD`);
  if (spent.count + 1 > policy.maxIntakesPerDay) reasons.push(`daily intake limit ${policy.maxIntakesPerDay} reached`);
  if (spent.intakes.includes(intakeRef)) reasons.push(`intake ${intakeRef} was already paid today`);

  return { ok: reasons.length === 0, reasons, spentToday: spent };
}

export function recordPayment({ intakeRef, amountMicro, payTo, tx, file = LEDGER }) {
  const ledger = readLedger(file);
  ledger.payments.push({ day: today(), at: new Date().toISOString(), intakeRef, amountMicro: String(amountMicro), payTo, tx });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(ledger, null, 2) + '\n');
  return ledger;
}

export function describePolicy(policy = DEFAULT_POLICY) {
  const ccd = (m) => `${Number(m) / 1e6} CCD`;
  return `max ${ccd(policy.maxPerPaymentMicro)}/intake, ${ccd(policy.dailyCapMicro)}/day, ${policy.maxIntakesPerDay} intakes/day, badge-verified payees only`;
}
