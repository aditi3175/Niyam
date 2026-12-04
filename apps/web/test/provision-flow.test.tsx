import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rolesProblems } from '../app/provision-flow';

const O = '0xeD0eaaebb65D359423d4117bD601112B5bBB8D12', A = '0x36dcED39A3344c3f72b0ea580cFB6c0b41858c13', B = '0x3840E9486877112b3A805931ebB601c71F53f7b4', G = '0x76F3B83F2a6B14864A34BD630D08713fa3d70090';
test('the page refuses to mint unless the Vault broadcaster, Spend broadcaster, guardian and owner are four different keys', () => {
  assert.deepEqual(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: G }), []);
  assert.match(rolesProblems(O, { vaultBroadcaster: O.toLowerCase(), spendBroadcaster: B, guardian: G }).join(), /Vault broadcaster must be a different key from the owner/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: A, guardian: G }).join(), /Vault and Spend broadcasters must be different/);
  assert.match(rolesProblems(O, { vaultBroadcaster: A, spendBroadcaster: B, guardian: O }).join(), /guardian must be a different key/);
  assert.match(rolesProblems(O, { vaultBroadcaster: 'nope', spendBroadcaster: B, guardian: G }).join(), /not an address/);
});
