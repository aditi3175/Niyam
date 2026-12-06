import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NETWORKS } from '@niyam/config';
import { rolesProblems, ensureChain } from '../app/provision-flow';

const O = '0xeD0eaaebb65D359423d4117bD601112B5bBB8D12', A = '0x36dcED39A3344c3f72b0ea580cFB6c0b41858c13', B = '0x3840E9486877112b3A805931ebB601c71F53f7b4', G = '0x76F3B83F2a6B14864A34BD630D08713fa3d70090';
test('the page refuses to mint unless the Vault broadcaster, Spend broadcaster, guardian and owner are four different keys', () => {
  assert.deepEqual(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: G }), []);
  assert.match(rolesProblems(O, { vaultBroadcaster: O.toLowerCase(), spendBroadcaster: B, guardian: G }).join(), /Vault broadcaster must be a different key from the owner/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: A, guardian: G }).join(), /Vault and Spend broadcasters must be different/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: O }).join(), /guardian must be a different key/);
  assert.match(rolesProblems(O, { vaultBroadcaster: 'nope', spendBroadcaster: B, guardian: G }).join(), /not an address/);
  // all six pairs: the guardian against each broadcaster too (the preflight on a fork found these accepted)
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: A }).join(), /guardian must be a different key from the Vault broadcaster/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: B }).join(), /guardian must be a different key from the Spend broadcaster/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: '0x' + '0'.repeat(40) }).join(), /zero address/);
});

/** A fake EIP-1193 wallet that starts on Ethereum mainnet and may not know Base Sepolia. */
const fakeWallet = (knows: boolean) => {
  let chain = '0x1'; const calls: string[] = [];
  const known = new Set(['0x1', ...(knows ? ['0x14a34'] : [])]);
  return { calls, request: async ({ method, params }: { method: string; params?: any[] }) => {
    calls.push(method);
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') { if (!known.has(params![0].chainId)) throw Object.assign(new Error('Unrecognized chain ID'), { code: 4902 }); chain = params![0].chainId; return null; }
    if (method === 'wallet_addEthereumChain') { const c = params![0]; assert.equal(c.chainId, '0x14a34'); assert.ok(c.rpcUrls[0].startsWith('https://') && !/alchemy|g\.alchemy/.test(c.rpcUrls[0]), 'public RPC only'); known.add(c.chainId); chain = c.chainId; return null; }
    throw new Error(method);
  } };
};
test('connect: switches to Base Sepolia, adds it when the wallet does not know it, and refuses another chain', async () => {
  const net = NETWORKS['base-sepolia'];
  const a = fakeWallet(true); await ensureChain(a, net);
  assert.deepEqual(a.calls, ['eth_chainId', 'wallet_switchEthereumChain', 'eth_chainId']);
  const b = fakeWallet(false); await ensureChain(b, net);
  assert.deepEqual(b.calls, ['eth_chainId', 'wallet_switchEthereumChain', 'wallet_addEthereumChain', 'eth_chainId']);
  const stuck = { request: async ({ method }: { method: string }) => (method === 'eth_chainId' ? '0x1' : null) };
  await assert.rejects(ensureChain(stuck, net), /not Base Sepolia \(84532\)/);
  const refused = { request: async ({ method }: { method: string }) => { if (method === 'eth_chainId') return '0x1'; throw Object.assign(new Error('User rejected'), { code: 4001 }); } };
  await assert.rejects(ensureChain(refused, net), /User rejected/);
});

test('an empty revert reason reads as a plain sentence, not "reverted with the following reason:" and nothing', async () => {
  const { plainError } = await import('../app/provision-flow');
  const empty = new Error('The contract function "cloneBlox" reverted with the following reason:\n\n\nContract Call:\n  address: 0xd0b7');
  assert.match(plainError(empty), /^the wallet reports the transaction would fail, without a reason\. Nothing was sent\..*16,777,216/);
  assert.match(plainError(new Error('The contract function "cloneBlox" reverted.\n\nDetails: x')), /without a reason/);
  assert.equal(plainError(new Error('The contract function "cloneBlox" reverted with the following reason:\nRestrictedOwner\n')), 'The contract function "cloneBlox" reverted with the following reason: RestrictedOwner');
  assert.equal(plainError(new Error('User rejected the request.\nDetails')), 'User rejected the request.');
});

test('empty key fields block the mint without a red "is not an address" warning', async () => {
  const { KEYS_MISSING } = await import('../app/provision-flow');
  assert.deepEqual(rolesProblems(O, { vaultBroadcaster: '', spendBroadcaster: '', guardian: '' }), [KEYS_MISSING]);
  assert.deepEqual(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: '' }), [KEYS_MISSING]);
  assert.match(rolesProblems(O, { vaultBroadcaster: 'nope', spendBroadcaster: '', guardian: '' }).join(), /Vault broadcaster is not an address/);
});

test('a wallet relay failure is not a revert: plain words, nothing was sent', async () => {
  const { plainError, RELAY_MESSAGE } = await import('../app/provision-flow');
  assert.equal(RELAY_MESSAGE, "Your wallet could not send the transaction (its relay timed out). Nothing was sent. MetaMask's relay can't send this mint. Rabby sends it directly; set the gas limit to 16,777,216 in its confirm screen.");
  // what the live page got (2026-12-06): MetaMask Smart Transactions' error, wrapped by viem, rethrown by the SDK
  const wallet = Object.assign(new Error('Transaction relay error - FAILED_TIMEOUT'), { code: -32603 });
  const viem = Object.assign(new Error('The contract function "cloneBlox" reverted with the following reason:\nTransaction relay error - FAILED_TIMEOUT\n\nContract Call:\n  address: 0xd0b7'), { cause: wallet });
  const sdk = { name: 'ContractFunctionExecutionError', message: viem.message, originalError: viem, kind: 'unknown' };
  for (const e of [sdk, viem, wallet, { message: 'The contract function "cloneBlox" reverted.', originalError: { details: 'Smart transaction failed' } }]) assert.equal(plainError(e), RELAY_MESSAGE);
  // a real revert still reads as one
  assert.match(plainError(new Error('The contract function "cloneBlox" reverted with the following reason:\nRestrictedOwner\n')), /reverted with the following reason: RestrictedOwner$/);
});

test('a mint the wallet sent with a lower gas limit says so, with the number it needs', async () => {
  const { mintFailedMessage } = await import('../app/provision-flow');
  // what the live page got (2026-12-06, tx 0x0f75…bc02): the wallet sent the mint with 150,000 gas
  const h = '0x0f750043e45fb015f72d5774cb9e5199a92e91c7c174c3d58e1f446f53f2bc02';
  assert.equal(mintFailedMessage(150_000n, h), `the mint reverted because your wallet sent it with a gas limit of 150,000; it needs 16,777,216. In the wallet's confirm screen, set the gas limit to 16,777,216 and try again. Only the fee for the failed transaction was spent (tx ${h}).`);
  assert.equal(mintFailedMessage(16_777_216n, h), `the mint transaction reverted (tx ${h}).`);
  assert.equal(mintFailedMessage(undefined, h), `the mint transaction reverted (tx ${h}).`);
});

test('a read-back before the broadcaster submits says "Signed, not submitted yet", not a failure', async () => {
  const { readBackVerdict } = await import('../app/provision-flow');
  const none = { OWNER: null, BROADCASTER: null, RECOVERY: null };
  const clean = { OWNER: [], BROADCASTER: [], RECOVERY: [] };
  // what the live page read on 2026-12-06 before submit-signed: whitelist empty, niyamPay on no role, nothing forbidden
  assert.equal(readBackVerdict({ ok: false, held: clean, niyamPayBitmap: none }), 'not-submitted');
  assert.equal(readBackVerdict({ ok: true, held: clean, niyamPayBitmap: { OWNER: 7, BROADCASTER: null, RECOVERY: null } }), 'protected');
  // applied but wrong: a payee mismatch, or a forbidden grant, stays "Not protected yet"
  assert.equal(readBackVerdict({ ok: false, held: clean, niyamPayBitmap: { OWNER: 7, BROADCASTER: null, RECOVERY: null } }), 'not-protected');
  assert.equal(readBackVerdict({ ok: false, held: { ...clean, OWNER: ['approve(address,uint256)'] }, niyamPayBitmap: none }), 'not-protected');
});
