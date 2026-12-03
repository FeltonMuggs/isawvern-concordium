// Builds Vern's Agent Card (ERC-8004 + A2A fields) and lets the Agent Registry MCP service
// inject the Verified by Concordium badge. Writes the exact bytes to docs/agent-card.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, loadAccount, readState, registryTool, writeState } from '../src/config.mjs';

export const AGENT_URI =
  process.env.AGENT_URI || 'https://feltonmuggs.github.io/isawvern-concordium/agent-card.json';
const REPO = 'https://github.com/FeltonMuggs/isawvern-concordium';

function baseCard(vernAddress) {
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Vern (iSawVern)',
    description:
      'Vern is the iSawVern intake agent for public defense. It answers people who need a public defender, ' +
      'collects five intake fields, routes emergencies to 911 and crises to 988, and hands the intake to the ' +
      'right public defender office. Sponsors (legal-aid funders, partner firms) pay Vern per completed intake ' +
      'over x402, and each paid intake gets a receipt whose hash is anchored on Concordium. Receipts carry no ' +
      'personal data. Legal navigation, not legal advice.',
    url: AGENT_URI,
    version: '0.1.0',
    provider: { organization: 'Cloud Control LLC', url: 'https://cloudcontrolllc.com/isawvern/' },
    documentationUrl: REPO,
    image: 'https://cloudcontrolllc.com/favicon.ico',
    active: true,
    x402Support: true,
    services: [
      { name: 'web', endpoint: 'https://cloudcontrolllc.com/isawvern/', version: '0.1.0' },
      { name: 'x402-intake-receipts', endpoint: `${REPO}#run-it`, version: '0.1.0' },
    ],
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['application/json'],
    capabilities: { streaming: false, pushNotifications: false, extensions: [] },
    skills: [
      {
        id: 'pd-intake',
        name: 'Public defender intake',
        description: 'Collects name, callback phone, county, next court date and matter type; no case narrative.',
        tags: ['legal-aid', 'public-defense', 'intake'],
      },
      {
        id: 'office-routing',
        name: 'Office routing',
        description: 'Routes a completed intake to the public defender office for the caller\'s county.',
        tags: ['routing', 'virginia'],
      },
      {
        id: 'paid-intake-receipt',
        name: 'Paid intake receipt (x402)',
        description: 'Sponsors pay 1 CCD per intake over x402; Vern returns a PII-free receipt anchored on Concordium.',
        tags: ['x402', 'receipts', 'audit-trail'],
      },
    ],
    agentWallet: vernAddress,
  };
}

export async function writeCard(state = readState()) {
  const vern = loadAccount('vern');
  const merged = await registryTool('build_agent_badge', {
    card_json: JSON.stringify(baseCard(vern.address), null, 2),
    owner_account: vern.address,
    token_id: state.tokenId ?? null,
  });
  const bytes = merged.agent_card_json;
  const hash = crypto.createHash('sha256').update(bytes, 'utf8').digest('hex');
  if (merged.metadata_hash_hex && merged.metadata_hash_hex !== hash) {
    throw new Error(`Hash mismatch between registry service (${merged.metadata_hash_hex}) and local (${hash}).`);
  }
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'agent-card.json'), bytes); // exact bytes; no trailing newline added
  writeState({ agentUri: AGENT_URI, cardSha256: hash });
  console.log(`[card] wrote docs/agent-card.json  sha256 ${hash}`);
  return { hash, uri: AGENT_URI };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await writeCard();
}
