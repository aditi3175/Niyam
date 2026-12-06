import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageFromJson, packageToJson, type SignedPackage } from '../src/index';

test('a signed package survives JSON exactly (bigints kept, not rounded)', () => {
  const big = 2n ** 200n + 7n;
  const pkg = {
    kind: 'niyam-signed-batches/1', chainId: 84532, account: '0x0000000000000000000000000000000000000001', owner: '0x0000000000000000000000000000000000000002',
    broadcaster: '0x0000000000000000000000000000000000000003', profile: 'vault', deadline: '1796483141',
    batches: [{ kind: 'guard', part: 1, parts: 1, actions: 2, outerGas: '2300000', meta: { params: { nonce: 5n, deadline: big }, signature: '0xab' } as never }],
  } satisfies SignedPackage;
  const back = packageFromJson(packageToJson(pkg));
  assert.deepEqual(back, pkg);
  assert.equal(typeof (back.batches[0]!.meta as any).params.nonce, 'bigint');
  assert.throws(() => packageFromJson('{"kind":"something-else","batches":[]}'));
});

/**
 * EIP-7825 caps a transaction at 2^24 gas. A mint needs ~16.6M available, so the mint must send that cap explicitly:
 * a wallet left to estimate and pad it fails (found on the live /provision run, 2026-12-06).
 */
test('mint: explicit gas = 2^24 on the send, and the same gas on the public-RPC pre-check', async () => {
  const { mintAccount, MINT_GAS_LIMIT, GAS } = await import('../src/index');
  const { NETWORKS } = await import('@niyam/config');
  const { baseSepolia } = await import('viem/chains');
  assert.equal(MINT_GAS_LIMIT, 2n ** 24n);
  assert.equal(GAS.mint, MINT_GAS_LIMIT);
  const owner = '0xB508a41DDeDF9aBC7CfE20E2454b8196EBE09f98' as const;
  const p = { owner, broadcaster: '0x36dcED39A3344c3f72b0ea580cFB6c0b41858c13' as const, recovery: '0x76F3B83F2a6B14864A34BD630D08713fa3d70090' as const, timeLockPeriodSec: 86_400n };
  for (const precheck of [false, true]) {
    const sent: any[] = []; const simulated: any[] = [];
    const pub: any = { simulateContract: async (r: any) => { simulated.push(r); return { result: undefined }; } };
    const wallet: any = { account: { address: owner }, writeContract: async (r: any) => { sent.push(r); throw new Error('stop before sending'); } };
    await assert.rejects(mintAccount(pub, wallet, NETWORKS['base-sepolia'], baseSepolia, p, { precheck }));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].gas, 2n ** 24n, 'the mint carries an explicit gas limit');
    assert.equal(sent[0].address.toLowerCase(), NETWORKS['base-sepolia'].contracts.BasicFactory.toLowerCase());
    assert.equal(sent[0].functionName, 'cloneBlox');
    assert.deepEqual(simulated.map((s) => s.gas), precheck ? [2n ** 24n] : [], 'the pre-check uses the same gas');
  }
});
