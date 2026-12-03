// Preflight: the three key files load, are distinct testnet accounts, the node is reachable,
// and each account has enough test CCD for its job.
//
//   npm run check
import { CcdAmount } from '@concordium/web-sdk';
import { GRPC_URL, accountUrl, grpcClient, loadAccount, readState } from '../src/config.mjs';

const needs = { vern: 5, sponsor: 2, facilitator: 30 }; // CCD: register+pin+anchors | payments | sponsored fees (~5 CCD each)
let ok = true;
const accounts = {};

for (const role of Object.keys(needs)) {
  try {
    accounts[role] = loadAccount(role);
    console.log(`✓ keys/${role}.export  ${accounts[role].address}`);
  } catch (e) {
    ok = false;
    console.log(`✗ ${e.message}`);
  }
}
const addrs = Object.values(accounts).map((a) => a.address);
if (new Set(addrs).size !== addrs.length) {
  ok = false;
  console.log('✗ Two roles share an account. Vern, sponsor and facilitator must be three different accounts.');
}

if (addrs.length) {
  const client = grpcClient();
  try {
    await client.getConsensusStatus();
    console.log(`✓ node reachable at ${GRPC_URL}`);
    for (const [role, acct] of Object.entries(accounts)) {
      const info = await client.getAccountInfo(acct.accountAddress);
      const ccd = Number(CcdAmount.toMicroCcd(info.accountAmount)) / 1e6;
      const enough = ccd >= needs[role];
      if (!enough) ok = false;
      console.log(`${enough ? '✓' : '✗'} ${role.padEnd(11)} ${ccd.toFixed(2)} CCD (needs ≥ ${needs[role]})  ${accountUrl(acct.address)}`);
    }
  } catch (e) {
    ok = false;
    console.log(`✗ could not query ${GRPC_URL}: ${e.message}`);
  }
}

const s = readState();
console.log(s.badge ? `✓ Vern registered: agent #${s.tokenId}, badge ${s.badge}` : '· Vern not registered yet (npm run register)');
console.log(ok ? '\nReady.' : '\nFix the ✗ items above. Low balance: wallet > account > Activity > Request CCD (once per account).');
process.exit(ok ? 0 : 1);
