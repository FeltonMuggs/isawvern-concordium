// Sponsor agent (buyer side): a legal-aid funder or partner firm that pays Vern per intake.
// Before any money moves it (1) checks Vern's Verified by Concordium badge, (2) only pays the
// account that badge vouches for, and (3) applies its spending limits (src/spend-policy.mjs).
//
//   node src/sponsor-agent.mjs [intakeRef]
import { ExactConcordiumScheme as ClientScheme } from '@x402/concordium/exact/client';
import { encodePaymentSignatureHeader, decodePaymentResponseHeader } from '@x402/core/http';
import { GRPC_URL, VERN_URL, checkBadge, loadAccount, readState, txUrl } from './config.mjs';
import { DEFAULT_POLICY, checkPayment, describePolicy, recordPayment } from './spend-policy.mjs';

const intakeRef = process.argv[2] || 'VRN-2026-0001';
const sponsor = loadAccount('sponsor');
const sponsorBadge = process.env.SPONSOR_BADGE; // sponsor's own badge, sent so Vern can check who is paying

const line = (s = '') => console.log(s);
const refuse = (why, details) => {
  console.error(`[sponsor] REFUSED: ${why}`);
  for (const d of [].concat(details ?? [])) console.error(`          - ${typeof d === 'string' ? d : JSON.stringify(d)}`);
  process.exit(1);
};

// 1. Who is Vern? Check the badge before any money moves.
const { badge } = readState();
if (!badge) throw new Error('No Vern badge in vern.state.json. Run `npm run register` first.');
line(`[sponsor] checking Vern's badge ${badge} ...`);
const check = await checkBadge(badge);
if (!check.badge_valid) refuse("Vern's badge did not verify", check.issues);
const vernWallet = check.on_chain?.owner_account;
line(`[sponsor] badge valid: owner ${vernWallet}, status ${check.on_chain?.status}, card hash matches on-chain`);

const policy = { ...DEFAULT_POLICY, allowedPayees: [...DEFAULT_POLICY.allowedPayees, vernWallet] };
line(`[sponsor] spending limits: ${describePolicy(policy)}`);

// 2. Ask for the receipt; expect 402 (or a refusal if the caller never consented).
const url = `${VERN_URL}/v1/intake-receipts`;
const body = JSON.stringify({ intakeRef });
const headers = { 'content-type': 'application/json', ...(sponsorBadge ? { 'X-Concordium-Badge': sponsorBadge } : {}) };
let res = await fetch(url, { method: 'POST', headers, body });
if (res.status !== 402) {
  const detail = await res.json().catch(() => ({}));
  refuse(`Vern answered ${res.status} instead of 402, so nothing was paid`, detail.error ? `${detail.error}: ${detail.message ?? ''}` : detail);
}
const paymentRequired = await res.json();
const requirements = paymentRequired.accepts[0];
line(`[sponsor] 402 Payment Required: ${Number(requirements.amount) / 1e6} CCD to ${requirements.payTo}`);
line(`[sponsor] fee payer (facilitator): ${requirements.extra?.feePayer}`);

// 3. Spending limits: only the badge owner, within the per-intake and daily caps.
const decision = checkPayment({ requirements, intakeRef, policy });
if (!decision.ok) refuse('payment is outside the sponsor spending limits', decision.reasons);
line(`[sponsor] within limits (today so far: ${decision.spentToday.count} intakes, ${Number(decision.spentToday.micro) / 1e6} CCD)`);

// 4. Sign the sponsored transfer (sponsor never needs CCD for gas) and retry.
const scheme = new ClientScheme(
  { accountAddress: sponsor.accountAddress, signer: sponsor.signer },
  { grpcUrl: GRPC_URL, useTls: true },
);
const partial = await scheme.createPaymentPayload(2, requirements);
const paymentPayload = { ...partial, accepted: requirements, resource: paymentRequired.resource };
line('[sponsor] payment signed; sending to Vern ...');
res = await fetch(url, {
  method: 'POST',
  headers: { ...headers, 'PAYMENT-SIGNATURE': encodePaymentSignatureHeader(paymentPayload) },
  body,
});
const out = await res.json();
if (!res.ok) {
  console.error(`[sponsor] Vern answered ${res.status}:`, out);
  process.exit(1);
}
const settle = res.headers.get('PAYMENT-RESPONSE') ? decodePaymentResponseHeader(res.headers.get('PAYMENT-RESPONSE')) : null;
const paymentTx = settle?.transaction ?? out.onChain.paymentTx;
recordPayment({ intakeRef, amountMicro: requirements.amount, payTo: requirements.payTo, tx: paymentTx });

line();
line('=== iSawVern intake receipt ===');
line(JSON.stringify(out.receipt, null, 2));
line();
line(`receipt sha256 : ${out.receiptHash}`);
line(`caller consent : ${out.receipt.consent.given ? `given (${out.receipt.consent.method}, ${out.receipt.consent.at})` : 'MISSING'}`);
line(`payment tx     : ${txUrl(paymentTx)}`);
line(`receipt anchor : ${out.onChain.anchorTxUrl ?? '(anchor failed; see Vern log)'}`);

// Keep the receipt so it can be checked later (scripts/verify-receipt.mjs).
const { writeFileSync, mkdirSync } = await import('node:fs');
mkdirSync('evidence', { recursive: true });
writeFileSync(`evidence/receipt-${intakeRef}.json`, JSON.stringify({ receipt: out.receipt, receiptHash: out.receiptHash, onChain: out.onChain }, null, 2) + '\n');
line(`saved          : evidence/receipt-${intakeRef}.json`);
