// Vern: the iSawVern public-defense intake agent (seller side).
//
// A sponsor (legal-aid funder or partner law firm) pays Vern per completed intake so the
// service stays free for the person calling. For each paid request Vern:
//   1. answers 402 with x402 payment requirements (1 CCD, Concordium testnet),
//   2. verifies + settles the sponsor's signed payment through the facilitator,
//   3. issues a privacy-preserving intake receipt (no personal data, only a salted hash),
//   4. anchors the receipt hash on-chain from Vern's own verified account (RegisterData).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ExactConcordiumScheme as ServerScheme } from '@x402/concordium/exact/server';
import { ExactConcordiumScheme as FacilitatorScheme } from '@x402/concordium/exact/facilitator';
import { toConcordiumFacilitatorSigner } from '@x402/concordium';
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from '@x402/core/http';
import {
  GRPC_HOST,
  GRPC_PORT,
  NETWORK,
  RECEIPT_PRICE_MICRO_CCD,
  ROOT,
  VERN_PORT,
  VERN_URL,
  appendEvidence,
  checkBadge,
  loadAccount,
  readState,
  txUrl,
} from './config.mjs';
import { anchorData } from './chain.mjs';

const vern = loadAccount('vern');
const facilitatorAccount = loadAccount('facilitator');

const serverScheme = new ServerScheme();
const facilitator = new FacilitatorScheme({
  signer: toConcordiumFacilitatorSigner(facilitatorAccount.address, facilitatorAccount.signer, {
    host: GRPC_HOST,
    port: GRPC_PORT,
    useTls: true,
    network: NETWORK,
  }),
  requireFinalization: true,
});

// Synthetic intakes Vern has completed (demo data, not real people).
const intakes = JSON.parse(fs.readFileSync(path.join(ROOT, 'demo', 'intakes.json'), 'utf8'));
const settledPayments = new Set(); // replay guard: one receipt per settled payment

async function paymentRequirements() {
  const price = await serverScheme.parsePrice({ amount: RECEIPT_PRICE_MICRO_CCD, asset: 'CCD' }, NETWORK);
  const base = {
    scheme: 'exact',
    network: NETWORK,
    asset: price.asset,
    amount: price.amount,
    payTo: vern.address,
    maxTimeoutSeconds: 300,
    extra: { ...(price.extra || {}) },
  };
  return serverScheme.enhancePaymentRequirements(
    base,
    { x402Version: 2, scheme: 'exact', network: NETWORK, extra: facilitator.getExtra(NETWORK) },
    [],
  );
}

// Deterministic JSON (sorted keys at every level) so hashes are reproducible.
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function buildReceipt(intake, settle, payerBadge) {
  const salt = crypto.randomBytes(16).toString('hex');
  const intakeCommitment = crypto
    .createHash('sha256')
    .update(salt + canonical(intake.fields))
    .digest('hex');
  const receipt = {
    type: 'isawvern.intake-receipt/v1',
    intakeRef: intake.ref,
    county: intake.fields.county,
    completedAt: intake.completedAt,
    fieldsCollected: Object.keys(intake.fields).length,
    routedTo: intake.routedTo,
    intakeCommitment, // salted SHA-256 of the five intake fields; salt stays with the office
    agent: { name: 'Vern', badge: readState().badge ?? null, account: vern.address },
    payment: {
      network: NETWORK,
      tx: settle.transaction,
      payer: settle.payer,
      amountMicroCcd: RECEIPT_PRICE_MICRO_CCD,
      payerBadge: payerBadge ?? null,
    },
    issuedAt: new Date().toISOString(),
  };
  const receiptHash = crypto.createHash('sha256').update(canonical(receipt)).digest('hex');
  return { receipt, receiptHash, salt };
}

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, agent: 'Vern', network: NETWORK, payTo: vern.address }));

app.post('/v1/intake-receipts', async (req, res) => {
  const intakeRef = req.body?.intakeRef;
  const intake = intakes.find((i) => i.ref === intakeRef);
  if (!intake) return res.status(404).json({ error: 'unknown_intake', intakeRef });

  const requirements = await paymentRequirements();
  const resource = {
    url: `${VERN_URL}/v1/intake-receipts`,
    description: `iSawVern intake receipt for ${intakeRef}`,
    mimeType: 'application/json',
  };

  const sig = req.get('PAYMENT-SIGNATURE');
  if (!sig) {
    const paymentRequired = { x402Version: 2, error: 'payment_required', resource, accepts: [requirements] };
    res.set('PAYMENT-REQUIRED', encodePaymentRequiredHeader(paymentRequired));
    return res.status(402).json(paymentRequired);
  }

  // Optional: sponsor proves an accountable human/business stands behind it.
  const payerBadgeId = req.get('X-Concordium-Badge');
  let payerBadge;
  if (payerBadgeId) {
    const check = await checkBadge(payerBadgeId).catch(() => null);
    payerBadge = { id: payerBadgeId, valid: Boolean(check?.badge_valid) };
    if (!payerBadge.valid) return res.status(403).json({ error: 'payer_badge_invalid', payerBadge });
  }

  let payload;
  try {
    payload = decodePaymentSignatureHeader(sig);
  } catch {
    return res.status(400).json({ error: 'bad_payment_header' });
  }

  console.log(`[vern] verifying payment for ${intakeRef} ...`);
  const verify = await facilitator.verify(payload, requirements);
  if (!verify.isValid) return res.status(402).json({ error: 'payment_invalid', reason: verify.invalidReason });

  console.log('[vern] settling (facilitator sponsors the fee, waits for finalization) ...');
  const settle = await facilitator.settle(payload, requirements);
  if (!settle.success) return res.status(402).json({ error: 'settlement_failed', reason: settle.errorReason });
  if (settledPayments.has(settle.transaction)) return res.status(409).json({ error: 'payment_already_used' });
  settledPayments.add(settle.transaction);
  console.log(`[vern] payment final: ${txUrl(settle.transaction)}`);

  const { receipt, receiptHash } = buildReceipt(intake, settle, payerBadge);

  let anchor = null;
  try {
    console.log('[vern] anchoring receipt hash on-chain ...');
    anchor = await anchorData(vern, `ISAWVERN-RECEIPT v1 ${intakeRef} sha256:${receiptHash}`);
    console.log(`[vern] receipt anchored: ${txUrl(anchor.hash)}`);
  } catch (err) {
    console.error('[vern] anchor failed (receipt still issued):', err.message);
  }

  const record = {
    at: new Date().toISOString(),
    intakeRef,
    receiptHash,
    paymentTx: settle.transaction,
    paymentTxUrl: txUrl(settle.transaction),
    anchorTx: anchor?.hash ?? null,
    anchorTxUrl: anchor ? txUrl(anchor.hash) : null,
    payer: settle.payer,
    payTo: vern.address,
  };
  appendEvidence(record);

  res.set('PAYMENT-RESPONSE', encodePaymentResponseHeader(settle));
  res.json({ receipt, receiptHash, onChain: record });
});

app.listen(VERN_PORT, () => {
  console.log(`[vern] listening on ${VERN_URL}`);
  console.log(`[vern] payTo ${vern.address} | fee payer ${facilitatorAccount.address} | ${NETWORK}`);
});
