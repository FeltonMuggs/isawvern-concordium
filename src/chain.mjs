// Small on-chain helpers: sign + submit a contract update or a RegisterData anchor,
// then wait for ConcordiumBFT finalization.
import { Buffer } from 'node:buffer';
import {
  CcdAmount,
  ContractAddress,
  DataBlob,
  Energy,
  Parameter,
  ReceiveName,
  Transaction,
  TransactionExpiry,
  TransactionHash,
} from '@concordium/web-sdk';
import { grpcClient } from './config.mjs';

async function signSubmitWait(builder, account) {
  const client = grpcClient();
  const { nonce } = await client.getNextAccountNonce(account.accountAddress);
  const tx = builder
    .addMetadata({
      sender: account.accountAddress,
      nonce,
      expiry: TransactionExpiry.futureMinutes(5),
    })
    .build();
  const finalized = await Transaction.signAndFinalize(tx, account.signer);
  const hash = await client.sendTransaction(finalized);
  const summary = await client.waitForTransactionFinalization(hash, 120_000);
  const hashHex = TransactionHash.toHexString(hash);
  const outcome = summary.summary;
  const failed = outcome?.type === 'accountTransaction' && outcome?.transactionType === 'failed';
  if (failed) {
    throw new Error(`Transaction ${hashHex} was rejected on-chain: ${JSON.stringify(outcome.rejectReason)}`);
  }
  return { hash: hashHex, blockHash: summary.blockHash?.toString?.() ?? String(summary.blockHash), summary };
}

/** Submit a CIS-8004 call built by the Agent Registry MCP service ({contract_address, receive_name, parameter_hex, suggested_energy}). */
export function submitRegistryCall(account, built) {
  const builder = Transaction.updateContract(
    {
      amount: CcdAmount.zero(),
      address: ContractAddress.create(BigInt(built.contract_address.index), BigInt(built.contract_address.subindex)),
      receiveName: ReceiveName.fromString(built.receive_name),
      message: Parameter.fromHexString(built.parameter_hex),
    },
    Energy.create(BigInt(built.suggested_energy || 30000)),
  );
  return signSubmitWait(builder, account);
}

/** Anchor up to 256 bytes on-chain from `account` (used for the intake receipt hash). */
export function anchorData(account, text) {
  const bytes = Buffer.from(text, 'utf8');
  if (bytes.length > 256) throw new Error(`Anchor payload is ${bytes.length} bytes; RegisterData allows 256.`);
  const builder = Transaction.registerData({ data: new DataBlob(bytes) });
  return signSubmitWait(builder, account);
}

/** Build (but do not submit) a signed RegisterData transaction. Used by the offline self-test. */
export async function buildSignedAnchorOffline(account, text, nonce = 1n) {
  const tx = Transaction.registerData({ data: new DataBlob(Buffer.from(text, 'utf8')) })
    .addMetadata({ sender: account.accountAddress, nonce, expiry: TransactionExpiry.futureMinutes(5) })
    .build();
  return Transaction.signAndFinalize(tx, account.signer);
}
