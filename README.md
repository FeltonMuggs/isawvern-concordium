# iSawVern × Concordium: a verified intake agent for public defense

**Vern** is the iSawVern intake agent. It answers people who need a public defender, collects five
intake fields, sends emergencies to 911 and crises to 988, and routes the intake to the right
public defender office. Legal navigation, not legal advice.

Public defense is underfunded, so intake has to be free for the person calling. In this build a
**sponsor** (a legal-aid funder or partner law firm) pays Vern per completed intake. On Concordium
that payment works the way a funder needs it to:

- **The sponsor knows who it's paying.** Vern carries a *Verified by Concordium* badge (CIS-8004
  Agent Registry). The sponsor agent checks the badge before money moves and refuses to pay any
  `payTo` that isn't the badge owner.
- **Payment is machine-to-machine.** Vern answers `402 Payment Required`; the sponsor signs a
  1 CCD x402 payment; a facilitator verifies it against the 9 x402 rules, sponsors the fee and
  settles with final-block finality.
- **The sponsor's agent can't overspend.** Before signing, it enforces its own limits: pay only the
  badge owner, at most 1 CCD per intake, 5 CCD and 5 intakes per day, never the same intake twice.
  Each rule maps to a field of Concordium's Protocol-Level Locks, so they can move on-chain when
  locks reach testnet (January 2027).
- **No consent, no bill.** Vern records the caller's yes or no to "Can I send these five details to
  the public defender office for your county?" If the caller declined, Vern refuses with `409` before
  quoting a price, so nothing is paid and nothing goes on-chain. The receipt carries a salted
  commitment to the full consent record.
- **Every paid intake leaves an audit trail with no personal data.** Vern issues a receipt holding a
  *salted* SHA-256 commitment to the intake (the salt stays with the office), the county, the office
  it was routed to and the payment transaction. Vern anchors the receipt's hash on-chain from its own
  identity-verified account. A funder can audit volume and spend, and an office can later prove a
  specific intake matches, without anyone's name ever going on-chain.

Built for the **Concordium Trusted Agents Hackathon** (Encode Club, Nov–Dec 2026). Testnet only.
Starting point used: *add the badge, ERC-8004 card and x402 to an existing agent*, plus *audit trails*.

## Concordium components used

| Component | How Vern uses it | Code |
|---|---|---|
| Concordium ID (identity-verified accounts) | Vern, sponsor and facilitator are all testnet accounts created under a verified identity | `keys/README.md` |
| Agent Registry (CIS-8004, testnet `<12802,0>`) | Vern is minted as an agent NFT; its card's SHA-256 is pinned on-chain | `scripts/register-vern.mjs`, `scripts/pin-card.mjs` |
| Verified by Concordium badge + ERC-8004/A2A Agent Card | Card served from GitHub Pages; sponsor checks the badge before paying | `scripts/build-card.mjs`, `docs/agent-card.json`, `src/sponsor-agent.mjs` |
| x402 on Concordium (`@x402/concordium`, exact scheme, V1 sponsored tx) | 402 challenge, sponsor signs, facilitator verifies + settles | `src/vern-server.mjs`, `src/sponsor-agent.mjs` |
| RegisterData | Receipt hash anchored on-chain from Vern's account | `src/chain.mjs` |
| Spending controls (lock-ready) | Payee allow-list, per-intake and daily caps, replay guard; mapped to Protocol-Level Lock fields | `src/spend-policy.mjs` |
| Consent + audit commitments | Consent gate before any price is quoted; salted commitments to intake and consent | `src/receipt.mjs`, `scripts/verify-receipt.mjs` |

## Evidence (testnet)

| What | Link |
|---|---|
| Vern agent registration | _fill after `npm run register`_ |
| Card hash pinned (setAgentURI) | _fill after `npm run pin`_ |
| Badge check | _https://agent-registry-mcp.concordium.com/v1/badge-check/BADGE?network=testnet_ |
| x402 payment (sponsor → Vern) | _fill after first receipt_ |
| Receipt anchor (RegisterData) | _fill after first receipt_ |

Every run also appends to `evidence/evidence.jsonl`.

## Run it

Needs Node 20+ and three testnet accounts (see `keys/README.md`).

```bash
npm install
npm run selftest        # offline: throwaway keys, checks the 402 challenge and signing
# put vern.export, sponsor.export, facilitator.export in keys/
npm run check           # keys load, node reachable, balances OK
npm run register        # mint Vern in the Agent Registry, write docs/agent-card.json
git add docs/agent-card.json vern.state.json && git commit -m "Vern agent card" && git push
npm run pin             # after Pages serves the card: pin its hash, run the badge check
npm run vern            # terminal 1: Vern
npm run sponsor         # terminal 2: sponsor checks badge + limits, pays 1 CCD, gets the receipt
npm run sponsor VRN-2026-0003   # caller declined: Vern refuses, nothing is paid
npm run verify evidence/receipt-VRN-2026-0001.json   # office proves intake + consent with its salt
```

Spending limits are set with `SPONSOR_MAX_PER_INTAKE_MICRO`, `SPONSOR_DAILY_CAP_MICRO` and
`SPONSOR_MAX_INTAKES_PER_DAY` (defaults: 1 CCD, 5 CCD, 5).

Why three accounts and not two: x402 rule 9 forbids the fee payer from being the payer or the
payee, so the facilitator has to be its own account.

## Path to mainnet

1. **Pilot partner.** First pitch is the Virginia Indigent Defense Commission; sponsors are legal-aid
   funders and partner firms who want verifiable cost-per-intake.
2. **Stablecoin pricing.** Switch the price from CCD to a USD Protocol-Level Token (USDR) through
   the server scheme's money parser, so sponsors budget in dollars.
3. **Hosted facilitator.** Move the facilitator out of Vern's process into its own service with its
   own key management, rate limits and an allow-list of sponsors.
4. **Sponsor badges required.** Today the sponsor's badge is optional (`X-Concordium-Badge`); on
   mainnet Vern only accepts badged sponsors.
5. **Locks.** When Protocol-Level Locks ship, replace the sponsor's code-level limits with an on-chain
   lock (recipients = Vern, amount = the daily budget, re-funded daily), and hold each payment until
   the office confirms the intake was received.
6. **Consent through Concordium ID.** Move the caller's consent from Vern's recorded yes to a
   Verify & Pay consent in the Concordium ID app.
7. **Mainnet registry** `<10082,0>`: re-register Vern, re-pin the card, same code with
   `CCD_GRPC_URL` and network constants switched.

## Honest limits

- The badge proves an accountable person stands behind Vern. It does not prove Vern gives good
  advice, and Vern gives no legal advice.
- Intake data in `demo/intakes.json` is synthetic. Real intakes stay with the office; only the
  salted commitment leaves.
- The facilitator runs inside Vern's process for the demo.
- Spending limits are enforced by the sponsor's own code, not yet on-chain. A compromised sponsor
  machine could skip them; Protocol-Level Locks close that gap.
- Consent is Vern's record of a spoken yes, not a cryptographic signature from the caller.

## License

Apache-2.0. Cloud Control LLC.
