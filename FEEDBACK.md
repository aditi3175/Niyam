# Feedback on Bloxchain Protocol

From building **Niyam** on `@bloxchain/contracts@2.0.0` and `@bloxchain/sdk@2.0.2`, using the official
`createx-v1.1.0` catalog. Niyam's accounts are deployed on **Base Sepolia (84532)**; Base mainnet is read for history
and its bytecode checked by our freshness gate, but no account was deployed there. Each item says where it came from. Items are added as the
build goes, with the date they were found.

**Builder Feedback Form:** submitted 2026-12-06 (repo URL + link to this file).

Sources: [ARCHITECTURE.md §12.2](ARCHITECTURE.md#122-feedbackmd-seeded-with-real-findings) (items 1–4),
[docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md) (items 5–11, cited by file and line) and the
build itself (items 12–16). On 2026-12-04 we ran the on-chain proof on **Base Sepolia**
([ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532), 37 steps, 0 failures).
Items marked **On-chain:** link the transaction that proves them. Items without that mark are still from source
or docs only.

---

## What worked well

- **The official-address catalog** (`official-deployed-addresses.json`) is excellent: one file, one shared
  catalog, a declaration policy, and the same addresses on every network. Our freshness gate checks it
  against live bytecode on every run.
- **The sponsor's own docs are candid.** `five-things-the-revert-will-teach-you.md` says plainly that the
  guard never decodes calldata. That one sentence saved us from shipping a false claim.

## Findings

### 1. The 1–90 day time-lock bound should be in the first paragraph of the docs · 2026-12-04

`timeLockPeriodSec` is bounded to 1–90 days. This is the constraint that most shapes a design, and you only
see it once you read `getting-started.md`. It decides whether an application needs one account or two. There
is no short undo window, and there cannot be one.

### 2. "Signed paths skip the time lock" is a feature, so present it as a pattern · 2026-12-04

It is listed as a known limitation. In practice it is what makes a fast-path account possible. A documented
two-account pattern would turn a disclosed weakness into a recommended design: a time-locked Vault holding
the bulk, plus a signed-path Spend account holding a float.

### 3. A deny-by-default target whitelist is the strongest property, and it deserves a headline · 2026-12-04

An empty `functionTargetWhitelist[selector]` permits no targets, and there is no fallback. Today this is buried
in `TECHNICAL_OVERVIEW.md`. *Amended by item 5:* it holds for every selector **except**
`NATIVE_TRANSFER_SELECTOR`. The headline needs that exception next to it.

**On-chain:** a payment to a one-character look-alike under a whitelisted selector reverts
`TargetNotWhitelisted(lookalike, niyamPay)` ([3b](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513)). Retargeting the config-batch handlers at an outside
address with ETH attached hits the empty whitelists of their execution selectors and reverts the same way
([3d-8](https://sepolia.basescan.org/tx/0xbafab33b0973cee4ad9998421b8c4ca24f30fe0cb9f88848e34c9d49a97a0494), and 3d-9 to 3d-11 in §7.3).

### 4. State the ~16.2M-gas, EOA-only mint next to the networks table · 2026-12-04

The mint rules out mainnet for consumer onboarding, so in effect it picks the chain for the developer. That
should be visible where the developer picks a network. (The catalog records 16,269,478 gas observed.)

### 5. `TECHNICAL_OVERVIEW.md` §4.3 omits the native-transfer exception, and the docs still describe v1.0.0 recipient whitelists · 2026-12-04

It states the whitelist rule with no exception. In 2.0.0, `_validateTargetWhitelist` returns early for
`NATIVE_TRANSFER_SELECTOR` (`EngineBlox.sol:1482-1485`), and `addTargetToWhitelist` under that selector
reverts `NotSupported` (`:1387-1400`), which fails the whole guard batch. `guard-controller.md:434` notes that
1.0.0 accounts *did* use a destination whitelist for native transfers. That is a breaking behaviour change, and
the overview does not mention it. A reader meets the v1.0.0 behaviour (native destinations whitelisted)
in the docs and the opposite in the 2.0.0 code. We designed against the overview and had to redesign.

**On-chain (partial):** a native transfer to the look-alike is refused only because no role holds the selector. The
revert is `NoPermission(broadcaster)` ([3c](https://sepolia.basescan.org/tx/0x602b9b4da0d51633dde6b25c786d7a06c5d05b315fac637ed21f59e3b94217b5)), not `TargetNotWhitelisted`. We did not test that destinations
are open once a role holds the selector, or the `NotSupported` on whitelisting it; those two remain from source.

### 6. There is no recipient allowlist on the official account for any asset · 2026-12-04

- ERC-20: the guard checks `(target, selector)` and never reads calldata. You document this.
- Native ETH: destinations are open by design (item 5).
- `ATTACHED_PAYMENT_RECIPIENT_SELECTOR` exists and is enforced in the core (`EngineBlox.sol:1442-1453`), but
  `BasicAccount` turns attached payments off (`BasicAccount.sol:62-94`). That makes the one native
  recipient-allowlist mechanism unreachable on the official mint.

**Request:** an opt-in native destination allowlist, or a way to enable the attached-payment recipient policy,
on the official account. Address poisoning is the main use case. **Our workaround:** register a
pseudo-selector (`niyamPay()`), whitelist payee EOAs as targets under it, and grant no role
`NATIVE_TRANSFER_SELECTOR`. It uses only documented features. It is still a pattern we had to invent, it sends
4 bytes of calldata to the payee, and it fails for contract payees.

**On-chain:** attached payments are off on `BasicAccount`: `executeWithPayment` reverts `NotSupported`
([3d-4](https://sepolia.basescan.org/tx/0x4bef5c0233e9394c9b45dac7692ac420810423b47781c6181937aab3c639c81e)), and an attached recipient on the signed path reverts `InvalidPayment` ([3d-5](https://sepolia.basescan.org/tx/0x57c5c52fed757627804da85260e35c267c393b11a964778d7767d15e5ef289b2)). The
workaround holds: the listed payee is paid the exact amount ([3a](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21)) and the look-alike reverts
([3b](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513)). Seventeen bypass paths, enumerated from the source, all revert (§7.3). A contract payee with no
fallback gets a `FAILED` record ([3f-2](https://sepolia.basescan.org/tx/0x045d7724346a73b59420e41a6b4b8ce0635e819e07fd0813426854498015a205)).

### 7. Guard-config and role-config batches have no time-delay path · 2026-12-04

The batch schemas support only `SIGN_META_REQUEST_AND_APPROVE` and `EXECUTE_META_REQUEST_AND_APPROVE`
(`GuardControllerDefinitions.sol:128-130, 228-251`; `RuntimeRBACDefinitions.sol:53-54, 75-76`). So on an
account with a one-day time lock, *payments* wait but *rule changes* take effect at once. An owner key plus a
broadcaster can whitelist an attacker with one batch and, with a role batch that is just as immediate, grant
the signed path on the Vault and pay them. Nothing in that sequence waits for the time lock. This is the most surprising property we
found, and it is not on the known-limitations page. **Request:** an optional time-delay path for config
batches, or at least a known-limitations entry that says this.

**On-chain:** on an account with `timeLockPeriodSec = 86400`, each config batch reached `COMPLETED` in the same
transaction that submitted it ([2a](https://sepolia.basescan.org/tx/0x568087b3a315f454d4852ec1d1a60b00d17067d95daf44709387736df90f74da), [2b](https://sepolia.basescan.org/tx/0xa4354dc646aa96dbcdd0f9d35dc07b6554e81c86034d006f48f08f36c70fabf3), [3f-1](https://sepolia.basescan.org/tx/0x8e35b75463e24c203d83b82f5758a76a7d36982d494e05d7d3b0160fa7955fa9)). One key acting alone cannot change
the whitelist. OWNER submitting its own batch reverts `NoPermission(owner)` ([3g](https://sepolia.basescan.org/tx/0xbe664bb73b827a1af64c8f3f52eb5b89e829d6422a74a76ff1dfdabcc0b17347)). The broadcaster signing,
forging or omitting the owner's signature reverts `SignerNotAuthorized`, `InvalidSignature` or
`InvalidSignatureLength`. The guardian reverts `NoPermission` or `SignerNotAuthorized` (3h, 3i in §7.5). We did
**not** run the two-key case, on purpose; the source and the immediacy above are enough. This is why the Vault's
broadcaster must be a separate device or person.

### 8. Hooks are stored but never invoked · 2026-12-04

`functionTargetHooks` can be set, cleared and read (`EngineBlox.sol:1559-1617`), but nothing in the execution
path reads them. `GuardController` also exposes no batch action to set one. An API surface that looks live but
is inert invites false security claims. Mark it as reserved, or remove it.

### 9. A failed inner call is a successful transaction · 2026-12-04

If the target rejects the call, or the account lacks `value`, the outer transaction succeeds and the record
ends `FAILED` (`EngineBlox.sol:687-694, 2262-2266`). This is reasonable, but UIs and explorers show it as a
green transaction. It belongs next to the error list, so builders do not present a `FAILED` record as a
refusal.

**On-chain:** `niyamPay` to a whitelisted contract that has no matching function and no fallback gives a successful
transaction, a `FAILED` record and no value moved ([3f-2](https://sepolia.basescan.org/tx/0x045d7724346a73b59420e41a6b4b8ce0635e819e07fd0813426854498015a205)). We also hit this on our own mistake in a fork
rehearsal. A config batch whose inner `gasLimit` was 60,000 ran out of gas inside `executeGuardConfigBatch`, yet the
outer transaction succeeded. Only the record said `FAILED`. Nothing on the explorer page tells you that a rulebook
did not apply.

### 10. No on-chain amount cap · 2026-12-04

You already document it: *"Do not describe a whitelist … as a spend limit."* We record it here as a feature
request. A per-selector value ceiling on the native path would let a Spend account bound its own float rather
than rely on the balance.

### 11. Version labels: Engine `1.1.0` inside package `2.0.0` · 2026-12-04

The catalog's notes say "Engine VERSION 1.1.0", and the catalog id is `createx-v1.1.0`, but it ships in
`@bloxchain/contracts@2.0.0`. Together with item 5's "1.0.0 accounts" wording, it is hard to tell which
behaviour a given deployed account has. A short table in the docs would help: package version, engine
version, catalog id, and the behaviour changes between them.

### 12. SDK: `ROLES` is hex-encoded twice and matches no role · 2026-12-04

`@bloxchain/sdk@2.0.2`, `dist/types/lib.index.js:2-4` defines

```js
const keccak256 = (str) => {
    return toHex(k256(new TextEncoder().encode(str)));
};
```

viem's `keccak256` already returns a hex string, so `toHex` hex-encodes the **text** of the hash a second time.
`ROLES` (`:31-35`) is built with it. Every value is a 134-character hex string and matches no role on-chain.
Nothing inside the SDK uses `ROLES`, so it fails only in integrators' code, and the types (`string`) don't catch it.
`TxStatus`, `TxAction` and the selector constants are unaffected.

Minimal repro (Node 22, `@bloxchain/sdk@2.0.2`, viem 2.58.8):

```js
import { ROLES, encodeAddFunctionToRole } from '@bloxchain/sdk';
import { keccak256, toBytes, hexToString, zeroAddress } from 'viem';
const want = keccak256(toBytes('OWNER_ROLE'));
ROLES.OWNER_ROLE.length;                  // 134, expected 66
ROLES.OWNER_ROLE === want;                // false
hexToString(ROLES.OWNER_ROLE) === want;   // true: the right hash, encoded twice
encodeAddFunctionToRole(null, zeroAddress, ROLES.OWNER_ROLE,
  { functionSelector: '0x846cbbd7', grantedActionsBitmap: 8, handlerForSelectors: ['0x846cbbd7'] });
// throws AbiEncodingBytesSizeMismatchError: … (bytes66) does not match expected size (bytes32)
```

**Fix:** drop the `toHex`, i.e. `k256(toBytes(str))`. We found it when our role batch would not encode.
`scripts/onchain-proof.ts` now computes the three role hashes itself.

### 13. On the signed path, a permission revert names the submitter, not the signer · 2026-12-04

`requestAndApprove` checks the **submitter's** permission on both selectors (`EngineBlox.sol:599`) before it
verifies the signer (`:604`, `SignerNotAuthorized` at `:1862`). So an owner-signed native transfer reverts
`NoPermission(<broadcaster>)` ([3c](https://sepolia.basescan.org/tx/0x602b9b4da0d51633dde6b25c786d7a06c5d05b315fac637ed21f59e3b94217b5)), even though the owner holds no grant either. That is correct, but
a UI that turns the error into "the broadcaster isn't allowed" misleads the user. A sentence in the error docs
would help: on meta-transaction paths, `NoPermission` names the submitter and `SignerNotAuthorized` names the signer.

### 14. A requester-only role needs a grant that can never be removed · 2026-12-06

Granting a custom role `EXECUTE_TIME_DELAY_REQUEST` on a registered function (here `niyamPay()`) is not enough: the
engine also checks the caller's permission on the **handler** selector (`EngineBlox.sol:2444-2450`), so the role needs
the same action on `executeWithTimeLock` too. That handler's schema sets `isGrantRevocable: false`
(`GuardControllerDefinitions.sol:166`), so the grant can never be removed from the role (`GrantNotRevocable`,
`EngineBlox.sol:1141`). Revocation still works by removing the wallet from the role (`REVOKE_WALLET`,
`RuntimeRBAC.sol:206`). **On-chain:** the agent's role batch
[`0xdaa1…830e`](https://sepolia.basescan.org/tx/0xdaa1c4d59c3f166015ddcb8c5455d37d62064cb8a6158216b125a477a547830e),
the owner's `REVOKE_WALLET` [`0xe7fe…b557`](https://sepolia.basescan.org/tx/0xe7fe8494839a8e20c1cdba7fb0fd8c31d0da7839f0df4c03d7addb7263c6b557),
and the removed agent's next request reverting `NoPermission`
[`0xe1a5…1161`](https://sepolia.basescan.org/tx/0xe1a51fa706e4f199ca925630a793ac70977c9dd054f02101b0ac2192c6361161)
([ENFORCEMENT_FINDINGS §10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay)). A sentence in the
agent-assisted-requests guide would help: a requester role needs the handler grant, it is permanent, and you revoke the
agent by removing its wallet.

### 15. Removing a wallet from a role leaves its pending requests approvable · 2026-12-06

`txDelayedApproval` (`EngineBlox.sol:477-489`) checks the approver's permission, the record's `PENDING` status, the
target whitelist and the release time, but not whether the requester still holds a role. So `REVOKE_WALLET` stops an
agent's new requests, while requests it made before stay `PENDING` and approvable. **On-chain:** the agent's request
A1 [`0x21e7…8d13`](https://sepolia.basescan.org/tx/0x21e7eb8d75942af619a1166b0b6467a48984f28cfcb1025d69a9d5db258e8d13)
was made before its removal [`0xe7fe…b557`](https://sepolia.basescan.org/tx/0xe7fe8494839a8e20c1cdba7fb0fd8c31d0da7839f0df4c03d7addb7263c6b557)
and is still `PENDING` after it ([ENFORCEMENT_FINDINGS §10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay)).
Request: an option to cancel a wallet's pending requests when it is removed from a role, or a docs line saying they
survive.

### 16. The official mint needs the whole per-transaction gas cap, and a consumer wallet's relay could not send it · 2026-12-06

`BasicFactory.cloneBlox` uses about 16.15M gas but needs about 16.6M *available* (the clone's nested initialisation
under EIP-150's 63/64 rule): with a 16.5M limit it reverts `OperationFailed()`, so the mint must be sent at 16,777,216,
the EIP-7825 per-transaction cap. From the deployed site (`niyam-lake.vercel.app`) MetaMask could not send that mint:
three attempts ended in *"Transaction relay error - FAILED_TIMEOUT"* (Smart Transactions off, RPC switched to
`sepolia.base.org`), and nothing reached the chain. The same call from `http://localhost:3000` went through
([ENFORCEMENT_FINDINGS §9](docs/ENFORCEMENT_FINDINGS.md#9-browser-provisioning-run-base-sepolia-84532)). For a
self-owner mint from a consumer wallet this is an onboarding blocker. Request: a mint path that leaves headroom under the
cap (a lighter clone initialisation, or a two-step deploy then initialise), and a docs line on the gas a mint needs.
A second wallet, the same day: Rabby sent the mint from the deployed site (no relay failure), but ignored the page's gas
limit and sent its own estimate, 150,000; two mints reverted out of gas
([`0x0f75…bc02`](https://sepolia.basescan.org/tx/0x0f750043e45fb015f72d5774cb9e5199a92e91c7c174c3d58e1f446f53f2bc02),
[`0x01d0…059d`](https://sepolia.basescan.org/tx/0x01d0dc2fa00cd3b26810645d06648c3653ab72118aa18991b5e8fb76f7f3059d)) until
the gas limit was set to 16,777,216 by hand. So with either wallet a consumer cannot mint without a manual step.
