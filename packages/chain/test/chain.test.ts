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
