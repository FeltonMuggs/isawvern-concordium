// Sponsor agent (buyer side): a legal-aid funder or partner firm that pays Vern per intake.
// It refuses to pay unless Vern's Verified by Concordium badge checks out, then pays over x402.
//
//   node src/sponsor-agent.mjs [intakeRef]
import { ExactConcordiumScheme as ClientScheme } from '@x402/concordium/exact/client';
import { encodePaymentSignatureHeader, decodePaymentResponseHeader } from '@x402/core/http';
import { GRPC_URL, VERN_URL, checkBadge, loadAccount, readState, txUrl } from './config.mjs';

const intakeRef = process.argv[2] || 'VRN-2026-0001';
const sponsor = loadAccount('sponsor');
const sponsorBadge = process.env.SPONSOR_BADGE; // optional: if the sponsor is also registered

const line = (s = '') => console.log(s);

// 1. Who is Vern? Check the badge before any money moves.
const { badge } = readState();
if (!badge) throw new Error('No Vern badge in vern.state.json. Run `npm run register` first.');
line(`[sponsor] checking Vern's badge ${badge} ...`);
const check = await checkBadge(badge);
if (!check.badge_valid) {
  console.error('[sponsor] badge did NOT verify; refusing to pay.', check.issues);
  process.exit(1);
}
const vernWallet = check.on_chain?.owner_account;
line(`[sponsor] badge valid: owner ${vernWallet}, status ${check.on_chain?.status}, card hash matches on-chain`);

// 2. Ask for the receipt; expect 402.
const url = `${VERN_URL}/v1/intake-receipts`;
const body = JSON.stringify({ intakeRef });
const headers = { 'content-type': 'application/json', ...(sponsorBadge ? { 'X-Concordium-Badge': sponsorBadge } : {}) };
let res = await fetch(url, { method: 'POST', headers, body });
if (res.status !== 402) throw new Error(`Expected 402, got ${res.status}: ${await res.text()}`);
const paymentRequired = await res.json();
const requirements = paymentRequired.accepts[0];
line(`[sponsor] 402 Payment Required: ${Number(requirements.amount) / 1e6} CCD to ${requirements.payTo}`);
line(`[sponsor] fee payer (facilitator): ${requirements.extra?.feePayer}`);

// 3. Only pay the agent the badge vouches for.
if (requirements.payTo !== vernWallet) {
  console.error(`[sponsor] payTo ${requirements.payTo} is not the badge owner ${vernWallet}; refusing to pay.`);
  process.exit(1);
}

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

line();
line('=== iSawVern intake receipt ===');
line(JSON.stringify(out.receipt, null, 2));
line();
line(`receipt sha256 : ${out.receiptHash}`);
line(`payment tx     : ${txUrl(settle?.transaction ?? out.onChain.paymentTx)}`);
line(`receipt anchor : ${out.onChain.anchorTxUrl ?? '(anchor failed; see Vern log)'}`);
