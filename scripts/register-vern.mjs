// Step 1 of 2: mint Vern's agent NFT in the CIS-8004 Agent Registry (testnet <12802,0>)
// and write the badge-bearing Agent Card to docs/agent-card.json.
//
//   npm run register
//
// Then commit + push docs/agent-card.json (GitHub Pages serves it), and run `npm run pin`.
import { loadAccount, readState, registryTool, txUrl, writeState, appendEvidence } from '../src/config.mjs';
import { submitRegistryCall } from '../src/chain.mjs';
import { writeCard } from './build-card.mjs';

const vern = loadAccount('vern');
let state = readState();

if (state.tokenId == null) {
  console.log(`[register] building CIS-8004 register call for ${vern.address} ...`);
  const built = await registryTool('build_register', { sender: vern.address });
  console.log(`[register] signing + submitting from Vern's account (contract <${built.contract_address.index},${built.contract_address.subindex}>) ...`);
  const tx = await submitRegistryCall(vern, built);
  console.log(`[register] finalized: ${txUrl(tx.hash)}`);
  appendEvidence({ at: new Date().toISOString(), step: 'register', tx: tx.hash, txUrl: txUrl(tx.hash) });

  // The indexer can lag a few seconds behind finalization.
  let agent;
  for (let i = 0; i < 20 && !agent; i++) {
    const owned = await registryTool('agents_by_owner', { owner_account: vern.address }).catch(() => null);
    agent = owned?.agents?.sort((a, b) => b.token_id - a.token_id)[0];
    if (!agent) await new Promise((r) => setTimeout(r, 3000));
  }
  if (!agent) throw new Error(`Registered (tx ${tx.hash}) but the indexer has not listed the agent yet. Re-run in a minute.`);
  const addr = await registryTool('token_address', { contract_index: 12802, contract_subindex: 0, token_id: agent.token_id });
  const badge = typeof addr === 'string' ? addr : addr.token_address;
  state = writeState({ tokenId: agent.token_id, badge, owner: vern.address, registerTx: tx.hash });
  console.log(`[register] Vern is agent #${agent.token_id}, badge ${badge}`);
} else {
  console.log(`[register] already registered as agent #${state.tokenId} (badge ${state.badge}); rebuilding card only.`);
}

const { hash, uri } = await writeCard(state);
console.log(`
Next:
  1. git add docs/agent-card.json vern.state.json && git commit -m "Vern agent card" && git push
  2. Wait ~1 minute for GitHub Pages, confirm ${uri} loads
  3. npm run pin        (pins sha256 ${hash} on-chain and checks the badge)`);
