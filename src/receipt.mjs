// Intake receipts: consent gate + PII-free, salted commitments.
import crypto from 'node:crypto';
import { NETWORK, RECEIPT_PRICE_MICRO_CCD, canonical } from './config.mjs';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Vern only bills for intakes the caller agreed to have forwarded.
export function consentProblem(intake) {
  const c = intake.consent;
  if (!c) return 'no consent record for this intake';
  if (c.given !== true) return 'caller declined to have the intake forwarded';
  if (c.scope !== 'forward-intake-to-routed-office') return `consent scope "${c.scope}" does not cover forwarding`;
  if (!c.at || Date.parse(c.at) > Date.parse(intake.completedAt)) return 'consent must be captured before the intake is completed';
  return null;
}

export function buildReceipt(intake, settle, payerBadge, agentInfo) {
  // One random salt per receipt. The office keeps it with the intake; deleting both makes the
  // on-chain hash impossible to trace back to the caller.
  const salt = crypto.randomBytes(16).toString('hex');
  const intakeCommitment = sha256(salt + canonical(intake.fields));
  const consentCommitment = sha256(salt + canonical({ intakeRef: intake.ref, ...intake.consent }));
  const receipt = {
    type: 'isawvern.intake-receipt/v1',
    intakeRef: intake.ref,
    county: intake.fields.county,
    completedAt: intake.completedAt,
    fieldsCollected: Object.keys(intake.fields).length,
    routedTo: intake.routedTo,
    intakeCommitment, // salted SHA-256 of the five intake fields; salt stays with the office
    consent: {
      given: intake.consent.given,
      at: intake.consent.at,
      method: intake.consent.method,
      scope: intake.consent.scope,
      commitment: consentCommitment, // salted SHA-256 of the full consent record (incl. the question asked)
    },
    agent: { name: 'Vern', ...agentInfo },
    payment: {
      network: NETWORK,
      tx: settle.transaction,
      payer: settle.payer,
      amountMicroCcd: RECEIPT_PRICE_MICRO_CCD,
      payerBadge: payerBadge ?? null,
    },
    issuedAt: new Date().toISOString(),
  };
  const receiptHash = sha256(canonical(receipt));
  return { receipt, receiptHash, salt };
}

