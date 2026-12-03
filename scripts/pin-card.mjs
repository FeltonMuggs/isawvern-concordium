// Step 2 of 2: confirm GitHub Pages serves the exact card bytes, pin agent_uri + sha256 on-chain
// (CIS-8004 setAgentURI, signed by Vern), then run the public badge check.
//
//   npm run pin
import crypto from 'node:crypto';
import { appendEvidence, checkBadge, loadAccount, readState, registryTool, txUrl, writeState } from '../src/config.mjs';
import { submitRegistryCall } from '../src/chain.mjs';

const vern = loadAccount('vern');
const state = readState();
if (state.tokenId == null || !state.agentUri) throw new Error('Run `npm run register` first.');

const served = await fetch(state.agentUri, { cache: 'no-store' });
if (!served.ok) throw new Error(`${state.agentUri} returned ${served.status}. Push docs/ and wait for GitHub Pages.`);
const servedHash = crypto.createHash('sha256').update(Buffer.from(await served.arrayBuffer())).digest('hex');
if (servedHash !== state.cardSha256) {
  throw new Error(`Served card hash ${servedHash} != local ${state.cardSha256}. Pages may still be deploying; retry in a minute.`);
}
console.log(`[pin] served card matches sha256 ${servedHash}`);

const built = await registryTool('build_set_agent_uri', {
  token_id: state.tokenId,
  agent_uri: state.agentUri,
  metadata_hash_hex: servedHash,
  sender: vern.address,
});
const tx = await submitRegistryCall(vern, built);
console.log(`[pin] setAgentURI finalized: ${txUrl(tx.hash)}`);
appendEvidence({ at: new Date().toISOString(), step: 'setAgentURI', tx: tx.hash, txUrl: txUrl(tx.hash) });
writeState({ pinTx: tx.hash });

const check = await checkBadge(state.badge);
console.log(`[pin] badge_valid=${check.badge_valid}  issues=${JSON.stringify(check.issues)}`);
console.log(`[pin] public check: https://agent-registry-mcp.concordium.com/v1/badge-check/${state.badge}?network=testnet`);
if (!check.badge_valid) process.exit(1);
