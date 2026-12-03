// Shared configuration: network constants, wallet-export loading, gRPC client.
// Keys are read from the wallet's own export files in ./keys and never printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AccountAddress,
  buildAccountSigner,
  parseWallet,
} from '@concordium/web-sdk';
import { ConcordiumGRPCNodeClient, credentials } from '@concordium/web-sdk/nodejs';
import {
  CONCORDIUM_TESTNET_CAIP2,
  CONCORDIUM_TESTNET_GRPC,
  getExplorerTxUrl,
  getExplorerAccountUrl,
} from '@x402/concordium';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const KEYS_DIR = process.env.KEYS_DIR || path.join(ROOT, 'keys');
export const EVIDENCE_DIR = path.join(ROOT, 'evidence');

export const NETWORK = CONCORDIUM_TESTNET_CAIP2; // ccd:4221332d34e1694168c2a0c0b3fd0f27
export const NETWORK_NAME = 'testnet';
export const GRPC_URL = process.env.CCD_GRPC_URL || CONCORDIUM_TESTNET_GRPC; // grpc.testnet.concordium.com:20000
export const [GRPC_HOST, GRPC_PORT] = (() => {
  const [h, p] = GRPC_URL.split(':');
  return [h, Number(p || 20000)];
})();

export const REGISTRY = { index: 12802n, subindex: 0n }; // CIS-8004 Agent Registry on testnet
export const REGISTRY_MCP = 'https://agent-registry-mcp.concordium.com';

export const VERN_PORT = Number(process.env.VERN_PORT || 4020);
export const VERN_URL = process.env.VERN_URL || `http://localhost:${VERN_PORT}`;
// Price per completed intake receipt, in microCCD (1 CCD = 1,000,000).
export const RECEIPT_PRICE_MICRO_CCD = process.env.RECEIPT_PRICE_MICRO_CCD || '1000000';

/** Load one of keys/{vern,sponsor,facilitator}.export */
export function loadAccount(role) {
  const file = path.join(KEYS_DIR, `${role}.export`);
  if (!fs.existsSync(file)) {
    throw new Error(
      `Missing keys/${role}.export. Export this account from the Concordium Wallet for Web ` +
        `(account menu > Export private key) and save it as keys/${role}.export.`,
    );
  }
  const wallet = parseWallet(fs.readFileSync(file, 'utf8'));
  if (wallet.environment && wallet.environment !== 'testnet') {
    throw new Error(`keys/${role}.export is a ${wallet.environment} account. Use testnet accounts only.`);
  }
  const address = wallet.value.address;
  return {
    role,
    address,
    accountAddress: AccountAddress.fromBase58(address),
    signer: buildAccountSigner(wallet),
  };
}

export function grpcClient() {
  return new ConcordiumGRPCNodeClient(GRPC_HOST, GRPC_PORT, credentials.createSsl(), {
    timeout: 15000,
  });
}

export const txUrl = (hash) => getExplorerTxUrl(NETWORK, hash);
export const accountUrl = (addr) => getExplorerAccountUrl(NETWORK, addr);

/** Call a tool on the public Agent Registry MCP service (holds no keys). */
export async function registryTool(name, args) {
  const res = await fetch(`${REGISTRY_MCP}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name, arguments: { network: NETWORK_NAME, ...args } },
    }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`${name}: ${body.error.message}`);
  const text = body.result?.content?.[0]?.text ?? '';
  if (body.result?.isError) throw new Error(`${name}: ${text}`);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** REST badge check (permanent verifyUrl alias). */
export async function checkBadge(badge) {
  const res = await fetch(`${REGISTRY_MCP}/v1/badge-check/${badge}?network=${NETWORK_NAME}`);
  return res.json();
}

export function appendEvidence(record) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.appendFileSync(path.join(EVIDENCE_DIR, 'evidence.jsonl'), JSON.stringify(record) + '\n');
}

export function readState() {
  const f = path.join(ROOT, 'vern.state.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}
export function writeState(patch) {
  const f = path.join(ROOT, 'vern.state.json');
  const next = { ...readState(), ...patch };
  fs.writeFileSync(f, JSON.stringify(next, null, 2) + '\n');
  return next;
}

// Deterministic JSON (sorted keys at every level) so receipt hashes are reproducible.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
