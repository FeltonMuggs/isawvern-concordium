# Encode Club submission kit: iSawVern (Concordium Trusted Agents Hackathon)

Deadline on the platform: **Wed 9 Dec 2026, 23:59 UTC (6:59 PM ET)**. Target: submitted by 6:00 PM ET.

## Form fields (paste-ready)

**Project name:** iSawVern: Vern, a verified intake agent for public defense

**One-liner:** Sponsors pay Vern per public-defender intake over x402 on Concordium, only after checking
Vern's Verified by Concordium badge, and every paid intake gets a PII-free receipt anchored on-chain.

**Description:**
People charged with a crime often don't know how to reach a public defender, and public defense is too
underfunded to staff intake around the clock. Vern is iSawVern's intake agent: it collects five intake
fields, routes emergencies to 911 and crises to 988, and sends the intake to the right public defender
office. Legal navigation, not legal advice.

To keep intake free for the caller, a sponsor (a legal-aid funder or partner firm) pays Vern per
completed intake. Concordium makes that trustworthy for both sides. Vern is registered in the CIS-8004
Agent Registry and carries a Verified by Concordium badge, so the sponsor agent checks that an accountable,
identity-verified owner stands behind Vern before paying, and refuses any payTo that isn't the badge
owner, and its own spending limits cap what it can pay (1 CCD per intake, 5 CCD per day, no paying
the same intake twice), ready to move on-chain as Protocol-Level Locks. Payment runs over x402 (`@x402/concordium`, exact scheme, sponsored V1 transactions), with a
separate facilitator account paying the fee. Vern only bills for intakes where the caller said yes to
having their details forwarded; if they said no, Vern refuses before quoting a price. Vern then issues a receipt that holds a salted SHA-256
commitment to the intake, never the intake itself, and anchors the receipt hash on-chain from its own
verified account. Funders can audit cost-per-intake, and offices can later prove a specific intake
matches, without a name or phone number ever touching the chain.

**Concordium components:** Concordium ID-verified accounts; spending controls mapped to Protocol-Level Locks; Agent Registry (CIS-8004, testnet <12802,0>);
Verified by Concordium badge with ERC-8004/A2A Agent Card; x402 on Concordium; RegisterData audit anchors.

**Repo:** https://github.com/FeltonMuggs/isawvern-concordium

**CCDExplorer link:** (paste the x402 payment tx URL printed by `npm run sponsor`)

**Demo video:** (YouTube unlisted link, ≤ 3:00)

**Plan for going live (short):**
Pilot with the Virginia Indigent Defense Commission and one partner funder; price in a USD Protocol-Level
Token instead of CCD; move the facilitator to a hosted service with its own key management; require
badged sponsors; add escrow with Protocol-Level Locks so payment releases when the office confirms
receipt; re-register on the mainnet registry <10082,0>.

## Demo video script (target 2:45)

Record the screen at 1080p. Two terminals side by side (Vern left, sponsor right), browser in a third
tab group. Speak over it live or record voice after.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:20 | cloudcontrolllc.com/isawvern | "This is Vern, iSawVern's intake agent for public defense. It gets people charged with a crime to a public defender. It's free for the caller, so someone has to pay for each intake: a legal-aid funder or partner firm. That's the sponsor." |
| 0:20–0:45 | Badge-check URL in browser, then `docs/agent-card.json` on GitHub Pages | "Before a sponsor pays an AI agent, it needs to know who stands behind it. Vern is registered in Concordium's Agent Registry. This is its Verified by Concordium badge: owner verified, status active, card hash matches what's pinned on-chain." |
| 0:45–1:05 | Left terminal: `npm run vern` | "Vern runs as a paid service. Vern's account, the sponsor's account and the fee-paying facilitator are three identity-verified Concordium testnet accounts." |
| 1:05–1:45 | Right terminal: `npm run sponsor` | "The sponsor agent asks for a receipt for intake 0001. Vern answers 402 Payment Required: 1 CCD. The sponsor checks the badge, checks that Vern's wallet is the badge owner, and checks its spending limits: 1 CCD per intake, 5 a day. Then it signs. The facilitator verifies nine rules, pays the fee and settles. Final in seconds." |
| 1:45–1:55 | Right terminal: `npm run sponsor VRN-2026-0003` | "This caller said no to forwarding their details. Vern refuses to bill it. Nothing is paid, nothing goes on-chain." |
| 1:55–2:20 | Receipt JSON, then `npm run verify`, then the payment tx on CCDExplorer | "Here's the receipt. County, the office, the caller's consent, the payment. No name, no phone number. Just salted hashes, and the salt stays with the office, which can prove the intake and the consent match." |
| 2:20–2:35 | Anchor tx on CCDExplorer | "And Vern anchors the receipt hash on-chain from its own verified account. That's an audit trail a funder can check." |
| 2:35–2:50 | README "Path to mainnet" | "Next: a pilot with the Virginia Indigent Defense Commission, dollar stablecoin pricing, escrow with Protocol-Level Locks, and mainnet. iSawVern, from Cloud Control LLC." |

Upload as **Unlisted** on YouTube and paste the link above and in the README.
