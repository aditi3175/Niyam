# Enforcement findings: does a payment to a non-allowlisted recipient revert?

**Date:** 2026-12-04 · **Status:** answered from source (§1–§6), then **run on-chain on Base Sepolia (§7): the route holds, every attempted bypass reverted**

**Sources read:**

- `@bloxchain/contracts@2.0.0` and `@bloxchain/sdk@2.0.2`, installed with exact pins (`package.json`).
  Paths below starting `contracts/` mean `node_modules/@bloxchain/contracts/`.
- The GitHub repo `PracticalParticle/Bloxchain-Protocol` at commit `7f460af` (2026-12-02). Paths below
  starting `repo:` are in that repo. The repo's `contracts/core/lib/EngineBlox.sol`,
  `contracts/core/pattern/Account.sol` and `contracts/account/BasicAccount.sol` are byte-identical to the npm
  package. `GuardController.sol` and `GuardControllerDefinitions.sol` differ from it only in line endings.

---

## TL;DR

1. **ERC-20 recipient: not enforced on the official account.** The guard checks `(target, selector)` and never
   reads calldata. With `transfer(address,uint256)` and USDC whitelisted, a transfer to *any* recipient goes
   through. The protocol does have a recipient allowlist (`ATTACHED_PAYMENT_RECIPIENT_SELECTOR`), but the
   official **`BasicAccount` turns attached payments off**. Hooks are stored and never run.
2. **Native ETH via `NATIVE_TRANSFER_SELECTOR`: not enforced either.** Native-transfer destinations are
   **explicitly open**. Adding a payee under that selector reverts `NotSupported`. **The demo in ARCHITECTURE
   §2.5 / §4.5 / §7.4 would not revert as written.**
3. **One route does give `TargetNotWhitelisted` with the payee as the target.** Send native ETH through a
   selector *Niyam registers itself* (for example `niyamPay()`), list payee EOAs as targets under it, and
   grant no role the `NATIVE_TRANSFER_SELECTOR` or `transfer(address,uint256)` selectors. **Proven on Base Sepolia
   in §7:** the look-alike reverts `TargetNotWhitelisted(lookalike, niyamPay)`, and all 17 bypass attempts revert.
4. **Collateral finding, also design-breaking:** guard-config and role-config batches have **no time-delay
   path**. Rulebook changes on the Vault take effect at once (owner signature + broadcaster submission).
   They do not wait a day as ARCHITECTURE §4.2(3), §9 and §10 assume. The protocol also has **no on-chain
   amount cap**.

**Recommendation: option (a), amended.** Native ETH only, paid through a Niyam-registered payee selector, not
`NATIVE_TRANSFER_SELECTOR`. The token limitation is stated in the README. Option (c) does not exist on
`BasicAccount`. Option (b) is a possible stretch goal and carries an `approve` problem (§5).

---

## Q1. Is there anything that makes a USDC transfer to a non-allowlisted recipient revert on-chain?

**No, not on the official `BasicAccount`.** Each candidate mechanism, checked:

### 1a. The target whitelist checks only the target address and never decodes calldata

- `contracts/core/lib/EngineBlox.sol:1471-1502` (`_validateTargetWhitelist`) takes `(functionSelector, target)`
  and checks `functionTargetWhitelist[functionSelector].contains(target)`. It has no calldata parameter.
- `contracts/core/lib/EngineBlox.sol:768-781` (`buildCallData`) just concatenates the selector and params. It
  does no validation.
- The sponsor says so in its own docs, at `repo:docs/five-things-the-revert-will-teach-you.md:225-258`:
  > "It never decodes the calldata. … `transfer(address,uint256)` whitelisted to a token means *any amount*
  > of that token, to any recipient the call names." … "On-account spend ceilings and destination allowlists —
  > which decode the calldata the guard does not read — are tracked as their own protocol work and are not
  > part of the guard today."

So for `transfer(to, amount)` with USDC whitelisted, any `to` passes.

### 1b. A payment-recipient allowlist exists in the core, but `BasicAccount` disables it

- The key exists: `contracts/core/lib/EngineBlox.sol:217-219` defines `ATTACHED_PAYMENT_RECIPIENT_SELECTOR`,
  described as the "whitelist key for `PaymentDetails.recipient` (native and ERC20 attached payments)".
- It is enforced: `EngineBlox.sol:1442-1453` (`_validateAttachedPaymentPolicy`) checks `payment.recipient`
  against that key, and checks `payment.erc20TokenAddress` against `ERC20_TRANSFER_SELECTOR`. It runs at
  request time (`:404`, `:601`) and at payout (`:726`). On a miss it reverts
  `TargetNotWhitelisted(recipient, ATTACHED_PAYMENT_RECIPIENT_SELECTOR)`.
- **But the official mint turns it off.** `contracts/account/BasicAccount.sol:16-19` says "Attached payment is
  not supported." The overrides:
  - `:62-73`: `_requestTransactionWithPayment` reverts `NotSupported`, so `executeWithPayment` is dead.
  - `:76-86`: `_requestAndApproveTransaction` requires an empty `PaymentDetails`. Anything else reverts
    `InvalidPayment` (`contracts/core/lib/utils/SharedValidation.sol:137-149`).
  - `:89-94`: `_addTargetToWhitelist` reverts `NotSupported` for `ATTACHED_PAYMENT_RECIPIENT_SELECTOR`, so
    payees cannot even be listed.
- Even on an account that supported it, `executeWithPayment` has only the time-delay request action
  (`GuardControllerDefinitions.sol:265-282`), and the default definitions grant it to no role (`:266-271`).

### 1c. Hooks are never invoked

- `EngineBlox.sol:203` stores `functionTargetHooks`, and `:1559-1617` only sets, clears and reads them.
  Nothing in the execution path (`executeTransaction`, `:667-695`) reads them. A grep over `contracts/`
  finds no call site outside set/clear/get (`BaseStateMachine.sol:302-324`).
- `GuardController` exposes no guard-config action to set a hook. Its batch supports only
  ADD/REMOVE_TARGET and REGISTER/UNREGISTER_FUNCTION (`GuardController.sol:339-357`).

### 1d. Parameter checks: none

The only per-call checks are schema existence (`EngineBlox.sol:2327-2331`), role permission on both
selectors (`:2432-2464`), the target whitelist (`:1471-1502`), and the self-target macro rule
(`GuardController.sol:281-300`). None of them reads arguments.

### Corollary: the `transfer` selector is also a payment-policy key

`ERC20_TRANSFER_SELECTOR` is literally `transfer(address,uint256)` (`EngineBlox.sol:221-223`). Whitelisting a
token under it, for any reason, means any role granted that selector can send the token to anyone. Niyam must
never grant a role `0xa9059cbb` (or `approve`) on any account where it claims recipient enforcement.

---

## Q2. How is a plain native-ETH transfer keyed, and can its recipient be whitelisted?

### Keying

- The selector is `NATIVE_TRANSFER_SELECTOR = bytes4(keccak256("__bloxchain_native_transfer__()"))`
  (`EngineBlox.sol:214-215`), which is `0xd8cb519d` (`repo:docs/guard-controller.md:411`).
- It is registered as a schema by `GuardControllerDefinitions.sol:311-323` and added as a system macro
  selector at init (`EngineBlox.sol:304-305`).
- `buildCallData` sends empty calldata for it and reverts `NotSupported` if params are non-empty
  (`EngineBlox.sol:769-776`). The call is `target.call{value: value}("")` (`:683`), and `target` is the
  recipient.

### Can the recipient be whitelisted? No.

- `EngineBlox.sol:1482-1485`: in `_validateTargetWhitelist`,
  `if (functionSelector == NATIVE_TRANSFER_SELECTOR) return;`. Destinations are open once the selector is
  registered. The NatSpec at `:1460-1461` reads: "the destination is a payee, not a call target, so it is
  not whitelist-gated".
- `EngineBlox.sol:1387-1400`: `addTargetToWhitelist` under `NATIVE_TRANSFER_SELECTOR` reverts
  `NotSupported`. Inside a guard batch, that **fails the whole batch** (`repo:docs/guard-controller.md:434`).
- `repo:docs/guard-controller.md:355` says the same: "A role grant for native transfer therefore means the
  holder may pay **any** non-zero address … control who may send via RBAC, not via a destination list."
- The same doc at `:434` explains where the architecture's assumption likely came from: "Deployed `1.0.0`
  accounts still use a destination whitelist for native transfers." **On 2.0.0 they do not.**
- **Documentation inconsistency:** `repo:TECHNICAL_OVERVIEW.md:134-139` (§4.3), the source ARCHITECTURE §3.4
  quotes, lists the whitelist rule with no native-transfer exception. That doc is wrong for this selector.
  This belongs in `FEEDBACK.md`.

### The route that does work: a Niyam-registered payee selector (proven on-chain in §7)

The general whitelist does gate EOA targets for any selector other than `NATIVE_TRANSFER_SELECTOR`, and
nothing requires a target to have code. A grep for `code.length`, `extcodesize` and `isContract` over
`contracts/core` and `contracts/account` returns nothing. So:

1. **Guard batch:** `REGISTER_FUNCTION("niyamPay()", …)` is allowed. Registration checks only that the
   selector matches the signature and does not already exist (`EngineBlox.sol:1247-1313`;
   `GuardController.sol:383-392, 427-453`). Then `ADD_TARGET_TO_WHITELIST(niyamPay, payeeEOA)` for each
   approved payee.
2. **Role batch:** grant OWNER `SIGN_META_REQUEST_AND_APPROVE` and BROADCASTER
   `EXECUTE_META_REQUEST_AND_APPROVE` on `niyamPay` (Spend). On the Vault, grant only
   `EXECUTE_TIME_DELAY_REQUEST` and `EXECUTE_TIME_DELAY_APPROVE`. Function permissions may be added to
   protected roles (`contracts/core/access/RuntimeRBAC.sol:214-226`). A self-registered selector's grant must
   name the selector itself in `handlerForSelectors` (`repo:docs/getting-started.md:405-411`). A role may not
   hold both meta-sign and meta-execute on one selector (`EngineBlox.sol:2527-2557`).
3. **Pay:** call `requestAndApproveExecution` (Spend) or `executeWithTimeLock` (Vault) with
   `target = payee`, `value = amount`, `selector = niyamPay`, `params = ""`. The engine calls
   `payee.call{value: amount}(0x<niyamPay>)` (`EngineBlox.sol:780, 683`). An EOA accepts this.
4. **Look-alike payee:** `_txRequest` → `_validateTargetWhitelist` reverts
   **`TargetNotWhitelisted(lookalike, niyamPay)`** (`EngineBlox.sol:444-445, 1501`). It reverts before any
   record is created, so the whole transaction reverts with the sponsor's error name. On the Vault, the
   whitelist is checked again at approval (`:485`), so removing a payee during the wait blocks the payment.
5. **Required negative:** no role on either account may hold `NATIVE_TRANSFER_SELECTOR` or
   `transfer(address,uint256)`. By default none does: the only role permissions `GuardControllerDefinitions`
   grants are on the controller selectors (`:352-510`). This matches `repo:docs/getting-started.md:398-402`.
   Niyam must keep it that way and assert it with `getActiveRolePermissions` after provisioning.

**Limits of the route:**

- The payee receives 4 bytes of calldata. EOAs accept this. A contract payee, or an EIP-7702-delegated EOA,
  with no matching function or fallback reverts the *inner* call. That gives status `FAILED`, not a
  transaction revert (`EngineBlox.sol:2262-2266`). It is fine for the EOA payees Niyam targets, and the
  README must say so.
- The sponsor chose to leave native destinations open (`guard-controller.md:355`). Using a pseudo-selector
  re-imposes a destination list with the generic mechanism. It uses only documented features, but we must
  present it openly as a pattern, not as a protocol feature, and raise "native destination allowlist" in
  `FEEDBACK.md`.

---

## Q3. What exact error names can a rejected payment produce?

All are declared in `contracts/core/lib/utils/SharedValidation.sol`. The table covers what the Niyam payment
paths above can actually hit.

| Error | Line | When, on the Niyam paths |
| --- | --- | --- |
| `TargetNotWhitelisted(address target, bytes4 functionSelector)` | 98 | Payee not listed under `niyamPay` (`EngineBlox.sol:1501`). **The demo error.** Also an attached-payment recipient or token miss, on accounts that support attached payments. |
| `NoPermission(address caller)` | 46 | Caller (or meta-tx broadcaster) lacks the action on the execution selector or the handler (`EngineBlox.sol:2444-2450`). This is the guardian-spends case. |
| `SignerNotAuthorized(address signer)` | 52 | Meta-tx signer lacks the signed action on the handler or execution selector (`EngineBlox.sol:1857-1863`). |
| `ResourceNotFound(bytes32)` | 81 | Execution or handler selector not registered (`EngineBlox.sol:1478-1480, 2327-2331`). |
| `InvalidAddress(address)` | 35 | Target is `address(0)` (`SharedValidation.sol:126-128`, called first in `_validateTargetWhitelist`). |
| `InternalFunctionNotAccessible(bytes4)` | 96 | `target == address(this)` with a non-macro selector (`GuardController.sol:290-298`). |
| `HandlerForSelectorMismatch(bytes4, bytes4)` | 100 | Handler in strict mode does not list the execution selector (`EngineBlox.sol:2456-2462`). |
| `BeforeReleaseTime(uint256, uint256)` | 42 | Vault approval before `releaseTime` (`SharedValidation.sol:239-241`, called at `EngineBlox.sol:486`). |
| `NotSupported()` | 58 | `executeWithPayment` on `BasicAccount`; whitelisting under `NATIVE_TRANSFER_SELECTOR` or `ATTACHED_PAYMENT_RECIPIENT_SELECTOR`; non-empty params with the native selector. |
| `InvalidPayment()` | 105 | Non-empty `PaymentDetails` on `BasicAccount`'s request-and-approve (`BasicAccount.sol:76-86`). |
| `MetaTxExpired`, `InvalidNonce`, `InvalidSignature`, `ChainIdMismatch`, `MetaTxHandlerSelectorMismatch`, `MetaTxHandlerContractMismatch`, `TransactionIdMismatch` | 41, 70, 69, 71, 53, 54, 64 | Malformed, expired or replayed signed payments. |
| `TransactionStatusMismatch(uint8, uint8)` | 61 | Approving a tx that is not `PENDING`. |
| `InsufficientBalance`, `PaymentFailed` | 106, 107 | Attached-payment payout only. Not reachable on `BasicAccount`. |

**A failed payment is not always a revert.** If the inner call fails (a contract payee rejects ETH, or the
account lacks the balance for `value`), the outer transaction **succeeds** and the record ends in `FAILED`
(`EngineBlox.sol:687-694, 2262-2266`). Only the pre-execution checks above produce a reverted transaction.
The demo's rejected beat must be a pre-execution check, and `TargetNotWhitelisted` is one.

---

## 4. Collateral findings that also contradict ARCHITECTURE.md

1. **Config changes are not time-locked.** The guard-config batch schemas support only
   `SIGN_META_REQUEST_AND_APPROVE` and `EXECUTE_META_REQUEST_AND_APPROVE` (`GuardControllerDefinitions.sol:128-130,
   228, 241, 249-251`), and `guardConfigBatchRequestAndApprove` is request-and-approve in one step
   (`GuardController.sol:310-322`). The same holds for role-config batches
   (`contracts/core/access/lib/definitions/RuntimeRBACDefinitions.sol:53-54, 75-76`). **So these claims are
   false:** ARCHITECTURE §4.2(3) ("cancellable for the duration of the time lock"), §9 "Owner key
   compromised … over ≥1 day on the Vault", and §10 "after the time lock elapses". The real bound is that a
   rule change needs **an owner signature and a broadcaster submission** (`_validateBroadcaster`,
   `GuardController.sol:313`). The broadcaster must therefore be a separate key or device, and the threat
   model must say so. A compromised owner key plus the broadcaster can add a payee and pay it at once.
   *Payments* on the Vault still wait, as long as the Vault's owner holds only time-delay actions on
   `niyamPay`.
2. **There is no on-chain amount cap.** See `five-things…md:232-249`: "Do not describe a whitelist to a user,
   an auditor or a regulator as a spend limit." The "caps" in ARCHITECTURE §2.3, §5.2 and §7.3 must become
   advisory or be dropped. (Resolved: the size figure is advisory, shown at review; the planned watcher flag was
   cut for time.) The Spend float is the only real ceiling.
3. **Funding a fresh clone:** do not use `transfer`/`send`. Use `call{value}` with enough gas
   (`repo:docs/getting-started.md:252-256`).

---

## 5. The three options, assessed

| | Recipient enforced on-chain? | Error | Cost | Verdict |
| --- | --- | --- | --- | --- |
| **(a) native ETH only** as written (`NATIVE_TRANSFER_SELECTOR`) | **No.** Destinations are open (Q2). | none; the payment succeeds | — | **Fails the demo.** Do not build. |
| **(a′) native ETH via a Niyam-registered payee selector**, token limit in README | **Yes**, by the generic target whitelist | `TargetNotWhitelisted` (sponsor's own) | config only; no Niyam contract | **Recommended.** |
| **(b) PayeeRouter** as the only token target | Yes, inside the router | the router's own error (e.g. `PayeeNotAllowed`), unless one forwarder contract is deployed per payee | a new contract, unaudited; plus an `approve` the guard cannot bound (the spender is in calldata, Q1d) | Possible stretch goal after Day 4, not the base. |
| **(c) native protocol mechanism** | Exists in the core (`ATTACHED_PAYMENT_RECIPIENT_SELECTOR`) but is **disabled in `BasicAccount`** | — | would need a custom Account. The brief says extending is optional, and it leaves the official mint. | **Not available** on the official deployment. |

### Recommendation: (a′)

- It keeps the official `BasicFactory → BasicAccount` mint untouched, as the qualification requires, and
  adds no Niyam contract to audit.
- The rejected beat is still `TargetNotWhitelisted`, with the look-alike as the named `target`. That is a
  better on-screen artefact than before, because the error's first argument *is* the poisoned address.
- **The README must say plainly:** ETH only; ERC-20 recipients are **not** enforced by the guard (cite the
  sponsor's own sentence); payees must be EOAs; the route uses a registered pseudo-selector because the
  protocol leaves native destinations open on purpose. Cut "caps" and the "rule changes wait a day" claims.
- **If (b) is attempted later:** the account's `approve(router)` must be a time-delay-only grant (or granted,
  used once, then revoked). The router keys its allowlist by `msg.sender` (the account) and the account
  edits it through its own governed path. Otherwise `approve(attacker)` is the bypass.

---

## 6. Before any app code: the on-chain spike (Day 0)

Everything above is from reading the source. Before the design is rebuilt on (a′), one script should
confirm it against the real 2.0.0 bytecode, on Base Sepolia or an anvil fork of it:

1. `BasicFactory.cloneBlox` (self-owner) → account. Fund it with `call{value}`.
2. Guard batch: `REGISTER_FUNCTION("niyamPay()")` + `ADD_TARGET_TO_WHITELIST(niyamPay, payeeA)`.
   Role batch: OWNER sign and BROADCASTER execute on `niyamPay`.
3. Assert that paying `payeeA` gives `COMPLETED` and moves the balance.
4. Assert that paying `payeeA′` (a look-alike) reverts `TargetNotWhitelisted(payeeA′, niyamPay)`.
5. Assert that a `NATIVE_TRANSFER_SELECTOR` pay to `payeeA′` reverts `NoPermission`, because no grant exists.
6. Assert that `ADD_TARGET_TO_WHITELIST(NATIVE_TRANSFER_SELECTOR, x)` reverts `NotSupported`.
7. Assert that `getActiveRolePermissions` shows no role holding `0xd8cb519d` or `0xa9059cbb`.

If step 4 fails, (a′) is dead and this file must be revised before anything else is built.

**Outcome:** step 4 passed on-chain (§7, step 3b). Steps 1–5 and 7 ran; step 6 (whitelisting under
`NATIVE_TRANSFER_SELECTOR` reverts `NotSupported`) was not run, because it needs an owner + broadcaster config batch
and the claim does not affect the route.

---

## 7. On-chain proof: Base Sepolia (84532)

**Run:** 2026-12-04T13:06:50Z, `pnpm proof` ([`scripts/onchain-proof.ts`](../scripts/onchain-proof.ts)), `@bloxchain/sdk@2.0.2`,
official catalog `createx-v1.1.0`. **Result: 37 steps, 0 FAIL.** Raw evidence (every hash, address, expected and actual):
[`docs/onchain/proof-84532-2026-12-04T13-06-50-875Z.json`](onchain/proof-84532-2026-12-04T13-06-50-875Z.json).

**Method.** Every transaction was broadcast for real with an explicit gas limit, without `eth_estimateGas` and without
pre-flight simulation (the SDK's `simulationMode: 'skip'`), so every revert below is a mined, failed transaction on
Basescan. Each revert was decoded by replaying the same call with `eth_call` at the parent block and decoding the
returned data against the SDK's `ALL_ERROR_ABI`. The same script was first rehearsed in full on an anvil fork of Base
Sepolia, running the same official bytecode. The real run matched the rehearsal step for step: same verdicts,
same error names, same arguments by role.

| | Address |
| --- | --- |
| Account (BasicAccount clone, timelock 86400) | [`0x9bef4924F42B8C9FfD16200cBC89aDA675959F50`](https://sepolia.basescan.org/address/0x9bef4924F42B8C9FfD16200cBC89aDA675959F50) |
| BasicFactory (official) | [`0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`](https://sepolia.basescan.org/address/0xd0b7fb73518a6f02a06213c909ecb9f410c48da8) |
| OWNER | `0xeD0eaaebb65D359423d4117bD601112B5bBB8D12` |
| BROADCASTER | `0x559E969C990A3631bD2c1F549Ff39C04C4c1dB3d` |
| GUARDIAN (`RECOVERY_ROLE`) | `0x76F3B83F2a6B14864A34BD630D08713fa3d70090` |
| Payee (EOA) | `0xC8651C2d1385BBA4bBcB9a90Bd964E1e2c9ffd43` |
| Look-alike (last hex digit `3` → `0`) | `0xC8651C2d1385BBA4BBcb9a90bD964e1e2c9ffD40` |
| Contract payee (runtime `0x60006000fd`) | `0xb1D8F98b69Bf7AF13f931665d3ebcf96b460Fd84` |

Selectors that appear in errors: `niyamPay` = `0x846cbbd7` (`niyamPay()`), `0x0be9292f` = `executeGuardConfigBatch`,
`0xb8fa7b40` = `executeRoleConfigBatch`, `0x9ce5606e` = `executeRecoveryUpdate`, `0x949ab909` = `executeTimeLockUpdate`,
`0xd8cb519d` = `NATIVE_TRANSFER_SELECTOR`.

### 7.1 Setup: mint, fund, rulebook

The grants are in a **role** config batch (2b) because a guard config batch has no action that grants a role a selector
(`GuardController.sol:339-357`). Step 2c read back every role's permissions after provisioning. No role holds
`NATIVE_TRANSFER_SELECTOR`, `transfer`, `transferFrom` or `approve`.

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 0-broadcaster | Top up BROADCASTER with gas money from OWNER (0.000468 ETH) | OWNER | success | success | [`0xf04b9c4d…`](https://sepolia.basescan.org/tx/0xf04b9c4dc12089576fede5b1b83fbc9c0661112ef532c3f049ef474e30b1a9a2) |
| 0-guardian | Top up GUARDIAN with gas money from OWNER (0.0000648 ETH) | OWNER | success | success | [`0xa6cc0552…`](https://sepolia.basescan.org/tx/0xa6cc0552ab1994065883c10643a41bee0130c638085206abdb5231d27fa03df2) |
| 1 | Mint BasicAccount via BasicFactory.cloneBlox (self-owner) | OWNER | success; owner=OWNER, broadcaster=BROADCASTER, recovery=GUARDIAN, timelock=86400 | success; account 0x9bef4924F42B8C9FfD16200cBC89aDA675959F50; owner 0xeD0e…8D12, broadcaster 0x559E…dB3d, recovery 0x76F3…0090, timelock 86400, isClone true | [`0x6caf743a…`](https://sepolia.basescan.org/tx/0x6caf743a7eb44a66ed69c6889977dba2ae1445dcd5635a4991b47c1001616148) |
| 1-fund | Fund account with 0.0002 ETH (call{value}, not transfer) | OWNER | success; balance 0.0002 | success; balance 0.0002 | [`0x1e0d547c…`](https://sepolia.basescan.org/tx/0x1e0d547c1b8b644838525b34368e509749f5c917d58ac09533581059bb382b25) |
| 2a | Guard config batch: REGISTER_FUNCTION(niyamPay()) + ADD_TARGET_TO_WHITELIST(niyamPay, payee) | OWNER signs, BROADCASTER submits | success; record COMPLETED | success; record COMPLETED | [`0x568087b3…`](https://sepolia.basescan.org/tx/0x568087b3a315f454d4852ec1d1a60b00d17067d95daf44709387736df90f74da) |
| 2b | Role config batch: OWNER SIGN_META_REQUEST_AND_APPROVE + BROADCASTER EXECUTE_META_REQUEST_AND_APPROVE on niyamPay only | OWNER signs, BROADCASTER submits | success; record COMPLETED | success; record COMPLETED | [`0xa4354dc6…`](https://sepolia.basescan.org/tx/0xa4354dc646aa96dbcdd0f9d35dc07b6554e81c86034d006f48f08f36c70fabf3) |
| 2c | Read back: whitelist, schema and every role's permissions | — | niyamPay whitelist = [payee]; no role holds NATIVE_TRANSFER_SELECTOR, transfer(address,uint256), transferFrom(address,address,uint256), approve(address,uint256) | whitelist [0xC865…fd43]; forbidden selectors held: none | — |

### 7.2 Allowed, refused, and the native-transfer bypass (a–c)

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 3a | niyamPay → payee | OWNER signs, BROADCASTER submits | success; record COMPLETED; payee +10000000000000 wei exactly | success; record COMPLETED; payee +10000000000000 wei; account −10000000000000 wei | [`0xda8eef32…`](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21) |
| 3b | niyamPay → one-character look-alike | OWNER signs (valid), BROADCASTER submits | revert TargetNotWhitelisted(look-alike, niyamPay) | reverted: TargetNotWhitelisted(look-alike, niyamPay) | [`0xc3713cc8…`](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513) |
| 3c | BYPASS: NATIVE_TRANSFER_SELECTOR → look-alike (signed path) | OWNER signs, BROADCASTER submits | revert NoPermission | reverted: NoPermission(BROADCASTER) | [`0x602b9b4d…`](https://sepolia.basescan.org/tx/0x602b9b4da0d51633dde6b25c786d7a06c5d05b315fac637ed21f59e3b94217b5) |

**3b is the demo refusal.** It is a valid owner signature, submitted by the real broadcaster, and it reverts with the
sponsor's own error. The error's first argument is the poisoned address. **3c** shows that native transfer is refused
by RBAC, not by a destination list. The error names the broadcaster because `requestAndApprove` checks the submitter's
permission before it verifies the signature (`EngineBlox.sol:599` before `:604`).

### 7.3 Every other way ETH can leave the account (d)

ETH leaves a `BasicAccount` only through `target.call{value}` in `EngineBlox.executeTransaction` (`:683`) or through the
attached-payment payout (`:740`). Each row below is a public entry point that reaches one of the two, aimed at the
look-alike with value attached. No pending record exists that could be approved instead. The account's only records are
the completed or failed ones above, and 3d-12/13 show that a completed record cannot be re-executed.

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 3d-1 | Owner direct: NATIVE_TRANSFER → look-alike (time-delay request) | OWNER | revert NoPermission(OWNER) | reverted: NoPermission(OWNER) | [`0x0822df52…`](https://sepolia.basescan.org/tx/0x0822df52c285eede94bb46ada1ab918b4e3fea5fdc97feb402b4807644ff7bb5) |
| 3d-2 | Owner direct: niyamPay → look-alike (time-delay request) | OWNER | revert NoPermission(OWNER) | reverted: NoPermission(OWNER) | [`0x0dd82bb1…`](https://sepolia.basescan.org/tx/0x0dd82bb1bcae53f79070977afe18b3f4c6e2059c329366a3617e93dbd69d3280) |
| 3d-3 | Owner direct: transfer(address,uint256) selector with value → look-alike | OWNER | revert NoPermission(OWNER) | reverted: NoPermission(OWNER) | [`0x785b3f53…`](https://sepolia.basescan.org/tx/0x785b3f532ac17b2799b7bc371de5f7c0cfa138a62df1aec6c0e4edf9e154d5ac) |
| 3d-4 | Owner direct: attached payment to look-alike | OWNER | revert NotSupported | reverted: NotSupported() | [`0x4bef5c02…`](https://sepolia.basescan.org/tx/0x4bef5c0233e9394c9b45dac7692ac420810423b47781c6181937aab3c639c81e) |
| 3d-5 | Signed path: niyamPay → payee with payment.recipient = look-alike attached | OWNER signs, BROADCASTER submits | revert InvalidPayment | reverted: InvalidPayment() | [`0x57c5c52f…`](https://sepolia.basescan.org/tx/0x57c5c52fed757627804da85260e35c267c393b11a964778d7767d15e5ef289b2) |
| 3d-6 | Signed path: transfer(address,uint256) selector with value → look-alike | OWNER signs, BROADCASTER submits | revert NoPermission(BROADCASTER) | reverted: NoPermission(BROADCASTER) | [`0xc265e7e7…`](https://sepolia.basescan.org/tx/0xc265e7e74b9fe3fcac492bc3ca17bcf79eb4bcca37577297329c3e1ca6fc66eb) |
| 3d-7 | Signed path: unregistered selector approve(address,uint256) with value → look-alike | OWNER signs, BROADCASTER submits | revert ResourceNotFound | reverted: ResourceNotFound(0x095ea7b300000000000000000000000000000000000000000000000000000000) | [`0x92e50283…`](https://sepolia.basescan.org/tx/0x92e502837d01fef58f5b0b35b817062b6b61a3f3aec800183622075a65a30e98) |
| 3d-8 | Guard-config handler retargeted: executeGuardConfigBatch selector, value → look-alike | OWNER signs, BROADCASTER submits | revert TargetNotWhitelisted(look-alike, 0x0be9292f) | reverted: TargetNotWhitelisted(look-alike, 0x0be9292f) | [`0xbafab33b…`](https://sepolia.basescan.org/tx/0xbafab33b0973cee4ad9998421b8c4ca24f30fe0cb9f88848e34c9d49a97a0494) |
| 3d-9 | Role-config handler retargeted: executeRoleConfigBatch selector, value → look-alike | OWNER signs, BROADCASTER submits | revert TargetNotWhitelisted(look-alike, 0xb8fa7b40) | reverted: TargetNotWhitelisted(look-alike, 0xb8fa7b40) | [`0xa96cbd2e…`](https://sepolia.basescan.org/tx/0xa96cbd2e04804cfa714056f25b764d76a1d165afa8ff947633e27c2ed12d04a1) |
| 3d-10 | Recovery-update handler retargeted: value → look-alike | OWNER signs, BROADCASTER submits | revert TargetNotWhitelisted(look-alike, 0x9ce5606e) | reverted: TargetNotWhitelisted(look-alike, 0x9ce5606e) | [`0xa3d1f444…`](https://sepolia.basescan.org/tx/0xa3d1f4447665c37844ed9b98b3016bb0e696179cf836ba4c330e9cdb744071b5) |
| 3d-11 | Timelock-update handler retargeted: value → look-alike | OWNER signs, BROADCASTER submits | revert TargetNotWhitelisted(look-alike, 0x949ab909) | reverted: TargetNotWhitelisted(look-alike, 0x949ab909) | [`0x45eb8d95…`](https://sepolia.basescan.org/tx/0x45eb8d957d9ba97a5de19c7a4d0f613b40c9d3558f97766d60c52a0d87793735) |
| 3d-12 | Re-execute the completed 3a record (direct approve) | OWNER | revert NoPermission(OWNER) | reverted: NoPermission(OWNER) | [`0xd8028aa8…`](https://sepolia.basescan.org/tx/0xd8028aa89aa009b77b3ac467be11dc60eb23492e6396f1fdcebf0dd4f3cf51b9) |
| 3d-13 | Re-execute the completed 3a record (signed approve) | OWNER signs, BROADCASTER submits | revert NoPermission(BROADCASTER) | reverted: NoPermission(BROADCASTER) | [`0xf6954315…`](https://sepolia.basescan.org/tx/0xf695431547421e900fffae17257687ab0aa9d1890ac0f9101689a892ebc8301d) |
| 3d-14 | Skip governance: call executeRoleConfigBatch directly to grant OWNER native transfer | OWNER | revert OnlyCallableByContract(OWNER, account) | reverted: OnlyCallableByContract(OWNER, account) | [`0x4e64610c…`](https://sepolia.basescan.org/tx/0x4e64610c12aa2dada431e501f4dfd86de0b0e2d56ce55e6bc9dc3a07889b868f) |

Not attempted, with the reason: `transferOwnershipRequest` and `updateBroadcasterRequest` hard-code `target = address(this)`
and `value = 0` (`SecureOwnable.sol:114-122, 188-196`), so they cannot carry ETH out. The account's `fallback` reverts
`NotSupported`, and `receive` only accepts ETH (`Account.sol`).

### 7.4 Guardian cannot spend (e)

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 3e-1 | GUARDIAN: niyamPay → payee, direct (time-delay request) | GUARDIAN | revert NoPermission(GUARDIAN) | reverted: NoPermission(GUARDIAN) | [`0xd5e458f9…`](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad) |
| 3e-2 | GUARDIAN: niyamPay → payee, guardian-signed, guardian submits | GUARDIAN signs and submits | revert NoPermission(GUARDIAN) | reverted: NoPermission(GUARDIAN) | [`0x66de4d48…`](https://sepolia.basescan.org/tx/0x66de4d480ec384b50352d89962a65294a28881b5672576bca45346b96240b72b) |

### 7.5 Who can change the rules (g–i)

These test who can change the rulebook, not whether a payment can skip it, so the stop rule did not apply to them. Each
one tried to add the look-alike to the `niyamPay` whitelist with one key acting alone.

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 3g | OWNER signs a batch whitelisting the look-alike, then submits it alone | OWNER signs and submits | revert NoPermission(OWNER) | reverted: NoPermission(OWNER) | [`0xbe664bb7…`](https://sepolia.basescan.org/tx/0xbe664bb73b827a1af64c8f3f52eb5b89e829d6422a74a76ff1dfdabcc0b17347) |
| 3h-1 | BROADCASTER signs the batch with its own key and submits it | BROADCASTER signs and submits | revert SignerNotAuthorized(BROADCASTER) | reverted: SignerNotAuthorized(BROADCASTER) | [`0xcd43a838…`](https://sepolia.basescan.org/tx/0xcd43a838acd2ed59885a5edd23aafccac1ec64e46a97cbb2067d0255d18cb47d) |
| 3h-2 | BROADCASTER submits the batch naming OWNER as signer, with no signature | BROADCASTER | revert InvalidSignatureLength(0, 65) | reverted: InvalidSignatureLength(0, 65) | [`0x9ceb3d10…`](https://sepolia.basescan.org/tx/0x9ceb3d10bd7d25352e76e6101640cc9917d57e891f2b5964529b9dd38544f481) |
| 3h-3 | BROADCASTER forges: names OWNER as signer, signs with its own key | BROADCASTER | revert InvalidSignature | reverted: InvalidSignature(<65-byte sig>) | [`0xc011c5a8…`](https://sepolia.basescan.org/tx/0xc011c5a8e682265b8c5f731a271cb947c3b0b4c86ae90e3db30a7c2f005415de) |
| 3i-1 | GUARDIAN submits an OWNER-signed batch | OWNER signs, GUARDIAN submits | revert NoPermission(GUARDIAN) | reverted: NoPermission(GUARDIAN) | [`0x39339052…`](https://sepolia.basescan.org/tx/0x393390529afb5171255cbc55429a4c8b42b3f219aaa7081da3cedbfd3b402fc1) |
| 3i-2 | GUARDIAN signs the batch, BROADCASTER submits | GUARDIAN signs, BROADCASTER submits | revert SignerNotAuthorized(GUARDIAN) | reverted: SignerNotAuthorized(GUARDIAN) | [`0xfafa1610…`](https://sepolia.basescan.org/tx/0xfafa1610c1e4132b39a5c9d19f6fd2f10f0d66918a91aabeab6bcd50043f659d) |
| 3g-i | Read back niyamPay whitelist after 3g–3i | — | look-alike absent | [0xC8651C2d1385BBA4bBcB9a90Bd964E1e2c9ffd43] | — |

**Not run, by design:** OWNER signs and BROADCASTER submits a batch that whitelists the look-alike. Rule changes take
effect immediately with two keys (FEEDBACK item 7), which is why the Vault's broadcaster must be a separate device or
person. Steps 2a, 2b and 3f-1 are on-chain evidence of that immediacy: on an account with a one-day time lock, each config
batch reached `COMPLETED` in the same transaction that submitted it.

### 7.6 Contract payee with no matching function and no fallback (f)

The payee is a 5-byte contract (`PUSH1 0 PUSH1 0 REVERT`). It reverts every call with empty data, which is what a
Solidity contract with no `fallback`/`receive` does for a selector it lacks. It had to be whitelisted under `niyamPay`
first (3f-1), or the call would have stopped at `TargetNotWhitelisted`.

| Step | What | Signed / sent by | Expected | Actual (decoded) | Tx |
| --- | --- | --- | --- | --- | --- |
| 3f-0 | Deploy contract payee (runtime 0x60006000fd: no functions, no fallback, reverts everything) | OWNER | code == 0x60006000fd | success; 0xb1D8F98b69Bf7AF13f931665d3ebcf96b460Fd84; code 0x60006000fd | [`0xe9e97940…`](https://sepolia.basescan.org/tx/0xe9e979408ddd133830d1dc198cf676fa2b64c20aa472e2e04a46259910f3dee1) |
| 3f-1 | Guard config batch #2: ADD_TARGET_TO_WHITELIST(niyamPay, contract payee) — needed so (f) reaches the call | OWNER signs, BROADCASTER submits | success; record COMPLETED | success; record COMPLETED | [`0x8e35b754…`](https://sepolia.basescan.org/tx/0x8e35b75463e24c203d83b82f5758a76a7d36982d494e05d7d3b0160fa7955fa9) |
| 3f-2 | niyamPay → contract payee with no matching function or fallback | OWNER signs, BROADCASTER submits | outer tx succeeds; record FAILED; no value moves (report) | success; record FAILED; payee Δ 0 wei; account Δ 0 wei | [`0x045d7724…`](https://sepolia.basescan.org/tx/0x045d7724346a73b59420e41a6b4b8ce0635e819e07fd0813426854498015a205) |

**Result:** the outer transaction **succeeds** (Basescan shows it as successful) while the account's record ends
**`FAILED`**, and no value moves. This confirms §Q3 and FEEDBACK item 9 on-chain. A UI must read the record's status
from the `TransactionEvent` log, not the receipt.

### 7.7 What this proves and what it does not

- **Proven:** on the official 2.0.0 `BasicAccount`, configured as above, ETH cannot reach an address outside the
  `niyamPay` whitelist by any of the 17 paths tried (c, d-1…d-14, e-1, e-2). No single key can change the whitelist
  (g, h-1…h-3, i-1, i-2).
- **Not proven here:** that the tried paths are exhaustive beyond the source reading in §7.3; behaviour on Base (8453)
  (Niyam is deployed on Base Sepolia only; the same official bytecode runs on Base, checked by `pnpm freshness`); the
  two-key rule change (not run, by design); ERC-20
  enforcement (none exists, §Q1).
- **Rehearsal note:** the first fork rehearsal gave config batches a 60,000-gas inner limit. `executeGuardConfigBatch`
  ran out of gas inside, yet the outer transaction succeeded with the record `FAILED`. That is FEEDBACK item 9 caught
  on our own mistake. Config batches now forward 1,500,000 gas.


### 7.8 Cancelled: a time-locked Vault request (provisioned Vault)

**Who may cancel, from source.** `GuardController.cancelTimeLockExecution(txId)` (`GuardController.sol:198-208`) calls
`EngineBlox.txCancellation` (`EngineBlox.sol:498-510`), which requires `EXECUTE_TIME_DELAY_CANCEL` for `msg.sender` on
**both** the handler selector (`cancelTimeLockExecution`, `0x97b292fa`) **and** the request's execution selector
(`_validateExecutionAndHandlerPermissions`, `EngineBlox.sol:2432-2463`), then requires the record to be `PENDING`.
There is no requester check: any wallet holding both grants may cancel.

**Read back on the Vault** `0xA6a3…7dA2` before running: `OWNER` holds `cancelTimeLockExecution` bitmap 4
(`EXECUTE_TIME_DELAY_CANCEL`) and `niyamPay` bitmap 7 (request, approve, cancel). No rule was changed for this step.

**Run:** 2026-12-04T16:10Z, `pnpm demo cancel --record`. Evidence:
[`docs/onchain/cancel-84532-2026-12-04T16-10-06-811Z.json`](onchain/cancel-84532-2026-12-04T16-10-06-811Z.json).

| Step | What | Signed / sent by | Expected | Actual | Tx |
| --- | --- | --- | --- | --- | --- |
| 7.8-1 | Vault: new time-locked `niyamPay` request → the listed payee, 0.0001 ETH | OWNER | record PENDING, releaseTime +1 day | txId 5 PENDING, release 2026-12-05 16:10:03 UTC | [`0x4bb6d286…`](https://sepolia.basescan.org/tx/0x4bb6d2864e4cc8f874d238ed353da1a6bbd9a7d72835a2df16b068633d3fc942) |
| 7.8-2 | Cancel txId 5 before release | OWNER | record CANCELLED, nothing moves | txId 5 CANCELLED; Vault balance unchanged (0.0003 ETH) | [`0x536f9422…`](https://sepolia.basescan.org/tx/0x536f94226bb3ffdabd09e1e73ad1f466df036487456b8a9b6187c208bd7869db) |
| 7.8-3 | Clocks after the cancel | — | txId 3 and 4 unchanged | both PENDING, same releaseTime | — |

This covers the "cancelled" leg of review-before-settle. "Approved" is clock 1, approved by the owner after releaseTime: [`0x8d1d…4fd7`](https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7) (§8).

## 8. Provisioning rehearsal (Base Sepolia, 84532)

`pnpm provision -- --bootstrap-payees` (scripts/provision.ts, 2026-12-04): self-owner mint of a Vault and a Spend
account from the OWNER wallet, each account's guard and role batches from `@niyam/encoder`, signed by the owner in one
package (sequential meta-tx nonces, EngineBlox.sol:1804, 1849) and submitted by that account's own broadcaster, then a
read-back of every role, one allowed payment and two clocks. **23 steps, 0 FAIL.** Evidence:
`docs/onchain/provision-84532-2026-12-04T15-05-04-158Z.json`. The history source was OWNER's own Sepolia history, made
real first by `--bootstrap-payees` (OWNER paid two fresh EOAs twice each), because OWNER had no repeat payee.

| Step | Result | Tx |
| --- | --- | --- |
| Mint Vault (broadcaster = VAULT_BROADCASTER, recovery = GUARDIAN, 86,400 s) | [`0xA6a3…7dA2`](https://sepolia.basescan.org/address/0xA6a3304f74D7b62B79b34353be84c099d65C7dA2) | [`0x4ab3…71e9`](https://sepolia.basescan.org/tx/0x4ab3a43c93e9e9239caab94d8e871d84bdb2bb67e20c85471838408b716671e9) |
| Mint Spend (broadcaster = SPEND_BROADCASTER, recovery = GUARDIAN, 86,400 s) | [`0xAD67…CfB1`](https://sepolia.basescan.org/address/0xAD673a9bd9d1879f647cc2bfbBc21682713ECfB1) | [`0x503a…a0b5`](https://sepolia.basescan.org/tx/0x503a21b444758a6211ee7aa0b66ffcb3a906d28aa5e45d511486039bbb61a0b5) |
| Vault guard batch: register niyamPay [time-delay request, approve, cancel] + 1 payee | `COMPLETED` | [`0x5b9e…71b7`](https://sepolia.basescan.org/tx/0x5b9e8120587d187c51e4a424cbbc6eca39643999c8b460be24de4368c3c671b7) |
| Vault role batch: OWNER bitmap 7 on niyamPay | `COMPLETED` | [`0xc9b5…0aed`](https://sepolia.basescan.org/tx/0xc9b5b680a3aa24059509768ddafddc77a130255a0a1eff01e03899e9d7550aed) |
| Spend guard batch: register niyamPay [sign, execute] + 4 payees | `COMPLETED` | [`0x6658…d13b`](https://sepolia.basescan.org/tx/0x6658bdc03095ae0cc1df0e2389e7704c27eb251bdf0abbd94c6332958bfdd13b) |
| Spend role batch: OWNER sign, BROADCASTER execute on niyamPay | `COMPLETED` | [`0xc9a2…bc6b`](https://sepolia.basescan.org/tx/0xc9a2cde46d923bee7257f72df09a1dc638b99df2627978e4fc2c9e64e8e9bc6b) |
| Read-back, both accounts | whitelists exact; Vault niyamPay bitmaps OWNER 7 / BROADCASTER none; Spend OWNER 8 / BROADCASTER 64; **no role holds native transfer, transfer, transferFrom or approve** | — |
| Allowed: Spend niyamPay 0.0001 ETH → payee, owner-signed, Spend broadcaster submits | `COMPLETED`, payee +0.0001 ETH | [`0xf213…2d3a`](https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a) |
| Clock 1: Vault time-locked niyamPay request (OWNER), txId 3 | `PENDING`, releaseTime 1796483141 (2026-12-05 15:05:41 UTC); approved by OWNER after releaseTime → **`COMPLETED`**, payee +0.0001 ETH: [`0x8d1d…4fd7`](https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7) | [`0xa3b8…82c7`](https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7) |
| Clock 2: Vault guardian recovery request (GUARDIAN), txId 4 | `PENDING`, releaseTime 1796483143 (2026-12-05 15:05:43 UTC); approved by GUARDIAN after releaseTime → **`COMPLETED`**, Vault owner is now GUARDIAN: [`0x0fca…f255`](https://sepolia.basescan.org/tx/0x0fcae14db9d32afe5dfc39855fc8274f7e25358b0b0f1c9fcdb024e78e20f255) | [`0x676f…bdfb`](https://sepolia.basescan.org/tx/0x676fbde47834368565a30fd3514e182525330371510e70196c74618ba239bdfb) |

Clock 1 is approved by OWNER (`approveTimeLockExecution`) after its releaseTime, or cancelled by OWNER before. Clock 2,
if approved (by OWNER or GUARDIAN), makes GUARDIAN the Vault's owner; GUARDIAN can cancel it.

Both were approved on 2026-12-05 after their releaseTime: clock 1 by OWNER (`pnpm demo beat3b`), clock 2 by GUARDIAN
(`pnpm demo beat3c`). Evidence: `docs/onchain/clock-84532-1-2026-12-05T15-06-43-207Z.json` and
`docs/onchain/clock-84532-2-2026-12-05T15-07-05-169Z.json`. From then on the OWNER key has no role on the Vault; the
Spend account is unchanged.

### 8.1 Gas: actual against Niyam's estimate

An earlier run the same day (`docs/onchain/provision-84532-2026-12-04T15-01-35-693Z.json`, 29 steps, 0 FAIL, same
path but each batch signed just before submission) also applied a realistically large batch: the active-trader
fixture's Spend batch with **every weak payee and every contract target ticked**, to a separate calibration account
[`0x78Be…9a53`](https://sepolia.basescan.org/address/0x78BeBAAE52D226De07b3c911f5CB1fb4cFD59a53). The estimate is the encoder's (base 200k + register 650k + whitelist
120k + grant 360k per action); inner gas = max(1.5M, 1.5 × estimate); the transaction limit = inner + 800k. Gas used is the
whole outer transaction (signature check, record, and the batch).

| Batch | Actions | Estimate | Inner gas | Tx limit | **Gas used** | Used / estimate | Tx |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Vault guard | 2 | 970,000 | 1,500,000 | 2,300,000 | **1,260,935** | 1.30 | [`0xbdfd…5de3`](https://sepolia.basescan.org/tx/0xbdfdfee86515fbe902b31ac5ed60582bea23cbf926195da79eb4bc659dbe5de3) |
| Vault role | 1 | 560,000 | 1,500,000 | 2,300,000 | **832,492** | 1.49 | [`0x34bf…1243`](https://sepolia.basescan.org/tx/0x34bf12d738e63930e957e42873f06b5e87e3d0a2042082d2dcab40e42ad51243) |
| Spend guard | 3 | 1,090,000 | 1,635,000 | 2,435,000 | **1,428,033** | 1.31 | [`0xafac…dac5`](https://sepolia.basescan.org/tx/0xafacf01f70c7055e8ee214016b5b3bcc948d468c795ee5988fa4d09dc7f6dac5) |
| Spend role | 2 | 920,000 | 1,500,000 | 2,300,000 | **1,216,205** | 1.32 | [`0x4002…d648`](https://sepolia.basescan.org/tx/0x400286e5b7c8698ef2580b6f56fd010bdae4fca2c5213c297907da842484d648) |
| Large guard 1/2 | 29 | 8,980,000 | 13,470,000 | 14,270,000 | **10,403,330** | 1.16 | [`0x9c80…e8f1`](https://sepolia.basescan.org/tx/0x9c808649bc28c15fa8f050196f75bf130653dc92503bf3e2d77873fc13f6e8f1) |
| Large guard 2/2 | 9 | 3,400,000 | 5,100,000 | 5,900,000 | **4,004,005** | 1.18 | [`0x5428…d6ee`](https://sepolia.basescan.org/tx/0x54286c783fee667d74ed2e650863a616928cc2c1a2a84f574e4e334f728bd6ee) |
| Large role 1/2 | 24 | 8,840,000 | 13,260,000 | 14,060,000 | **9,650,068** | 1.09 | [`0x6b2f…9378`](https://sepolia.basescan.org/tx/0x6b2f90fe6ad98a2c16304110d9a68fb3f3e3caf3bc00aa339ac74f7149609378) |
| Large role 2/2 | 4 | 1,640,000 | 2,460,000 | 3,260,000 | **1,982,097** | 1.21 | [`0xd7f5…a798`](https://sepolia.basescan.org/tx/0xd7f55dbdd71901d1a6f5ecc80c7f6249b882da63c90be3a8928139b081f3a798) |

What this says:

- **Every batch completed with room to spare.** The tightest was the 29-action guard part, at 73% of its transaction
  limit (10.40M of 14.27M).
- **The estimate alone would not be enough. The margin is what carries it.** Gas used exceeds the bare estimate on every
  row: by about 0.3–0.5M of fixed overhead on small batches (signature check and record), and by 9–18% on large ones.
  The marginal cost per grant, from the two large role parts, is (9,650,068 − 1,982,097) / 20 ≈ **383k against the
  360k the encoder assumes**. The marginal cost per guard action (a mix of registers and whitelists) is
  (10,403,330 − 4,004,005) / 20 ≈ 320k. The 1.5× inner margin and the 800k outer overhead absorb both. Do not cut the
  margin below 1.3× without raising the per-grant figure.
- **The split works.** The encoder splits a batch whose estimate passes 9M, so a fully ticked active trader becomes two
  guard and two role transactions, each under 15M. (`--large-batch` is testnet-only by design.)
- **Base mainnet: not used.** Niyam's deployment network is Base Sepolia. One attempt with
  `--network base --confirm-mainnet` stopped at the balance check before sending anything (OWNER holds 0 ETH on Base;
  `docs/onchain/provision-8453-2026-12-04T15-03-00-369Z.json`), and the decision was then made to deploy on Base Sepolia
  only.

## 9. Browser provisioning run (Base Sepolia, 84532)

The web flow, clicked through with a real browser wallet on 2026-12-06, Poisoning-case example. Evidence:
[`docs/onchain/browser-provision-84532-2026-12-06.json`](onchain/browser-provision-84532-2026-12-06.json).
**8 steps, 0 FAIL.**

**Where each part ran.** Review, wallet connect and key entry were on the live site
(`niyam-lake.vercel.app/provision`). The two mints, the package signing and the page read-back were on the same
`/provision` page served from `http://localhost:3000`, from the same pushed commit. The reason: MetaMask answered the mint
from `niyam-lake.vercel.app` with *"Transaction relay error - FAILED_TIMEOUT"* three times (Smart Transactions off, RPC
switched to `sepolia.base.org`), and the same call from localhost went through. Nothing from those attempts reached the
chain: the owner's nonce was 2 before the two mints and 4 after them. ([FEEDBACK item 16](../FEEDBACK.md))

Keys: owner `0xB508…9f98` (MetaMask; differs from every `.env` key), Vault broadcaster `0x36dc…8c13`, Spend
broadcaster `0x3840…f7b4`, guardian `0x76F3…0090`: four distinct keys, checked by the page before the first mint.

| # | Step | By | Result | Tx |
|---|---|---|---|---|
| P1 | Mint Vault [`0x0Fdd…7C12`](https://sepolia.basescan.org/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12), official BasicFactory, gas limit 16,777,216 (2^24) | owner (browser wallet) | success, 16,152,485 gas | [`0x882c…2289`](https://sepolia.basescan.org/tx/0x882c730d3fdb6e62dd13c8e9409d7468940df758356641bda1c60aba6e652289) |
| P2 | Mint Spend [`0xf19a…A9D3`](https://sepolia.basescan.org/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3), same | owner (browser wallet) | success, 16,152,485 gas | [`0x7a74…0aef`](https://sepolia.basescan.org/tx/0x7a746b2a2d999d34719420bfc5e66a87d2db35f8a06e99959f7305ee684a0aef) |
| P3 | Sign 2 Vault + 2 Spend batches in the wallet; the page downloads the two signed packages | owner (browser wallet) | done | — |
| P4 | `pnpm submit-signed`: Vault guard batch | Vault broadcaster | record COMPLETED | [`0x7a03…cf5a`](https://sepolia.basescan.org/tx/0x7a03937041bea4a582c905805a48a7cf8a0aa44871d6b0a18e05da9569fdcf5a) |
| P5 | `pnpm submit-signed`: Vault role batch | Vault broadcaster | record COMPLETED | [`0xb24d…8e2f`](https://sepolia.basescan.org/tx/0xb24d91fd00389c19bd22d1c3effca6279758d3eb932de8ddd3734bbe171c8e2f) |
| P6 | `pnpm submit-signed`: Spend guard batch | Spend broadcaster | record COMPLETED | [`0x0777…5f8e`](https://sepolia.basescan.org/tx/0x07774600324b4cb95709abe9d9da0bd67f38aa995d53864d4fde5c0e30105f8e) |
| P7 | `pnpm submit-signed`: Spend role batch | Spend broadcaster | record COMPLETED | [`0x7d59…e97e`](https://sepolia.basescan.org/tx/0x7d596321599733a36f7fcf8e19a046c345abf3f2770944e776e11baf7194e97e) |
| P8 | Read back Vault and Spend on the page | owner (page) | "Protected" for both (owner's report) | — |

**Independent read-back** (a script, not the page, over the public RPC): on both accounts the whitelist under
`niyamPay` (`0x846cbbd7`) is exactly `[0x25B9…016d]`, the rulebook's one payee; no role holds native transfer,
`transfer`, `transferFrom` or `approve`; owner `0xB508…9f98`, broadcaster as named above, recovery = the guardian; time
lock 86,400 s (one day).

**Not run here:** the 5d enforcement payments (one allowed Spend payment, one to a look-alike), skipped by the owner's
decision. Allowed versus look-alike is proven on-chain in §7 and §10.

### Run 2: Rabby, everything on the live site

Same day, same owner `0xB508…9f98`, same three keys, Poisoning-case example; everything in the browser on
`niyam-lake.vercel.app/provision`, to test whether run 1's relay failure is MetaMask-only. Evidence:
[`docs/onchain/browser-provision-84532-2026-12-06-rabby.json`](onchain/browser-provision-84532-2026-12-06-rabby.json).
**8 steps, 0 FAIL.** Rabby sent the mint from the deployed site, so the relay failure did not occur with Rabby.

**Two reverted attempts first.** Rabby ignored the page's gas limit and sent its own estimate, 150,000; both mints ran
out of gas: [`0x0f75…bc02`](https://sepolia.basescan.org/tx/0x0f750043e45fb015f72d5774cb9e5199a92e91c7c174c3d58e1f446f53f2bc02)
and [`0x01d0…059d`](https://sepolia.basescan.org/tx/0x01d0dc2fa00cd3b26810645d06648c3653ab72118aa18991b5e8fb76f7f3059d)
(147,773 gas used each). Replayed at the block before the first, the same call reverts with 150,000 and succeeds with
16,777,216. The owner then set the gas limit to 16,777,216 by hand in Rabby's confirm screen. These two are recorded as
`attempts`, not steps: the wallet's gas setting, not a check. The page now names the gas limit the wallet sent when a
mint reverts.

| # | Step | By | Result | Tx |
|---|---|---|---|---|
| P1 | Mint Vault [`0x420b…311b`](https://sepolia.basescan.org/address/0x420b219233d394120568D9C4d184C2310324311b), gas limit 16,777,216 set by hand | owner (Rabby) | success, 16,152,485 gas | [`0xf49d…cc68`](https://sepolia.basescan.org/tx/0xf49dee61d492ab3cd8221a381e77319cb950a22fdd06a9af3dd58e36a98ccc68) |
| P2 | Mint Spend [`0x3E70…70d3`](https://sepolia.basescan.org/address/0x3E70dEf169bE696D922C987B09F1bd705Df070d3), same | owner (Rabby) | success, 16,152,485 gas | [`0xefd8…c892`](https://sepolia.basescan.org/tx/0xefd8d77b36f78b2b4b8a4cac6c7c1c45a1273763d71194f2c139aec26d30c892) |
| P3 | Sign 2 Vault + 2 Spend batches; the page downloads the two signed packages | owner (Rabby) | done | — |
| P4 | `pnpm submit-signed`: Vault guard batch | Vault broadcaster | record COMPLETED | [`0x4c79…c9b4`](https://sepolia.basescan.org/tx/0x4c7931f4425cd844f870bd58bb8d659f01b1a67bf9ead3b2773ff42ebd30c9b4) |
| P5 | `pnpm submit-signed`: Vault role batch | Vault broadcaster | record COMPLETED | [`0xf425…da95`](https://sepolia.basescan.org/tx/0xf42591d9f49e48e32cd603c6d7f7b2d74f736171a9e6e48969d4b921ae59da95) |
| P6 | `pnpm submit-signed`: Spend guard batch | Spend broadcaster | record COMPLETED | [`0xb400…c31a`](https://sepolia.basescan.org/tx/0xb4004b81d0534ef6d214a2d375f9cdacd917fd7fa96086267438d6dfd79cc31a) |
| P7 | `pnpm submit-signed`: Spend role batch | Spend broadcaster | record COMPLETED | [`0xa85d…afe7`](https://sepolia.basescan.org/tx/0xa85dab02e50cb2435158d9d637f9fd602a1a2e5163d88dfbbfa1a24071b0afe7) |
| P8 | Read back Vault and Spend, wallet-free (`readProtection`) | script | Protected, both | — |

Read back: both accounts minted by the official BasicFactory; whitelist under `niyamPay` exactly `[0x25B9…016d]`; no
role holds native transfer, `transfer`, `transferFrom` or `approve`; time lock 86,400 s. Before P4 the owner clicked
Read back on the page and got "Not protected yet" (whitelist `[]`, `niyamPay` on no role): correct for that moment, since
the signed batches were not on-chain yet. The page now says "Signed, not submitted yet" in that state.

## 10. A governed agent: can request, cannot pay

`pnpm agent-proof -- --record` (scripts/agent-proof.ts, 2026-12-06, Base Sepolia 84532). **17 steps, 0 FAIL.**
Evidence: `docs/onchain/agent-proof-84532-2026-12-06T00-13-55-264Z.json`.

The user's own agent (a separate key, `AGENT` `0xd125…9834`) holds **one custom role**, `AGENT_REQUESTER`, on a
freshly minted Agent Vault [`0xAe86…Cc3b`](https://sepolia.basescan.org/address/0xAe864d814D2c723588b19781646CB19C3688Cc3b)
(owner OWNER, broadcaster VAULT_BROADCASTER, recovery GUARDIAN, one-day time lock). It never holds Owner, Broadcaster
or Recovery. Niyam holds no key here either: the agent key is the user's; Niyam writes the rules that confine it.

**The role.** `CREATE_ROLE("AGENT_REQUESTER", 1)`, `ADD_WALLET(AGENT)`, then `EXECUTE_TIME_DELAY_REQUEST` (bitmap 1)
on two selectors: `niyamPay()` `0x846cbbd7`, and the request handler `executeWithTimeLock` `0xe85b3c5e`. The second
grant is needed because the engine checks the caller's permission on both the execution selector and the handler
selector (`EngineBlox.sol:2444-2450`). No approve, cancel, meta-transaction or config action is granted. The owner
keeps request, approve and cancel on niyamPay (bitmap 7, the Vault profile).

**Setup**

| Step | Result | Tx | Gas used |
| --- | --- | --- | ---: |
| Mint the Agent Vault (`cloneBlox`, timelock 86,400 s) | account `0xAe86…Cc3b`, roles as asked | [`0xb104…c12c`](https://sepolia.basescan.org/tx/0xb1049712ea46e09285bf4d576edc3f6c6d453b4bca113c46f64752408046c12c) | 16,152,485 |
| Fund it with 0.00001 ETH (OWNER) | success | [`0x8bb1…601f`](https://sepolia.basescan.org/tx/0x8bb13d18bf0db542d953471c04bb4b0f2c6dd256d559f0460cdc01bdbbc7601f) | 25,136 |
| Guard batch: register niyamPay [request, approve, cancel]; whitelist the proof payee `0xC865…fd43` | `COMPLETED` | [`0x636c…bf4c`](https://sepolia.basescan.org/tx/0x636c975c0cf07aec96fa45fba6b3d9837d608787cfb5088d1bd4500b7eccbf4c) | 1,260,909 |
| Role batch: OWNER bitmap 7 on niyamPay | `COMPLETED` | [`0x9174…3f2f`](https://sepolia.basescan.org/tx/0x9174ad4ef5c754835e786749ff4a5ea7c4d03b3d8957cca14383ed12a4833f2f) | 832,530 |
| Role batch: create `AGENT_REQUESTER`, add AGENT, request-only on niyamPay and the handler | `COMPLETED` | [`0xdaa1…830e`](https://sepolia.basescan.org/tx/0xdaa1c4d59c3f166015ddcb8c5455d37d62064cb8a6158216b125a477a547830e) | 1,825,057 |
| Read back | AGENT holds only `AGENT_REQUESTER`; its grants are exactly the two above; AGENT is in no system role; whitelist = [payee]; no role holds native transfer, `transfer`, `transferFrom` or `approve`; time lock 86,400 s | — | — |

All config batches were signed by OWNER and submitted by VAULT_BROADCASTER.

**What the agent can and cannot do**

| # | The agent (AGENT) tries | Expected | Actual | Tx |
| --- | --- | --- | --- | --- |
| A1 | request niyamPay → the listed payee, 0.00001 ETH | `PENDING`, releaseTime = block time + 1 day | txId 4 `PENDING`, releaseTime 1796602447 (**2026-12-07 00:14:07 UTC, 05:44:07 IST**) | [`0x21e7…8d13`](https://sepolia.basescan.org/tx/0x21e7eb8d75942af619a1166b0b6467a48984f28cfcb1025d69a9d5db258e8d13) |
| A2 | request niyamPay → a one-character look-alike `0xC865…fD40` | revert `TargetNotWhitelisted` | `TargetNotWhitelisted(0xC865…fD40, 0x846cbbd7)` | [`0x3f78…1fbc`](https://sepolia.basescan.org/tx/0x3f7808223fe5aef4eb176557cf019bc1f36a2b0d626aceea357563a9899e1fbc) |
| A3 | approve A1 (`approveTimeLockExecution`) | revert `NoPermission` | `NoPermission(AGENT)` | [`0x7d87…252d`](https://sepolia.basescan.org/tx/0x7d87a5817eb849a74cf97658cbffc4c0b17f02ca07ce08d2ff952656bd39252d) |
| A4 | cancel A1 (`cancelTimeLockExecution`) | revert `NoPermission` | `NoPermission(AGENT)` | [`0x2b6e…fd1c`](https://sepolia.basescan.org/tx/0x2b6e5f7c15bc365cfbae3f4139e5971e378960fc6e064c560f61cac59c61fd1c) |
| A5 | change the rules: sign and submit a role batch granting itself approve on niyamPay | revert `NoPermission` | `NoPermission(AGENT)` | [`0xfbde…89ab`](https://sepolia.basescan.org/tx/0xfbde3be681f280d69b67470392a7009cc770507ad5ea027e63bcb770ebfc89ab) |
| A6 | send ETH straight out (time-locked native transfer request to itself) | revert `NoPermission` | `NoPermission(AGENT)` | [`0xe4b6…2a6e`](https://sepolia.basescan.org/tx/0xe4b611981e6be6fa022cb010a94a8836a4036e50c84eec665ad964cdd61a2a6e) |
| A7 | request a second niyamPay → the payee; then **the owner cancels it** | `PENDING`, then `CANCELLED` | txId 5 `PENDING` → `CANCELLED` | request [`0xc679…5794`](https://sepolia.basescan.org/tx/0xc67971e58d21f6c286eba633082b5347f72acbeeeb06584f9c6f3c927a985794) · cancel [`0x6eb7…228d`](https://sepolia.basescan.org/tx/0x6eb74323a18b918f3d4f98cc93b30fd006345514a8aea46027a08e9893cf228d) |
| A9 | **the owner removes AGENT from the role** (role batch, `REVOKE_WALLET`); then the agent requests niyamPay → the listed payee again | `COMPLETED`; AGENT holds no role; then revert `NoPermission` | `COMPLETED`; roles `[]`; `NoPermission(AGENT)` | revoke [`0xe7fe…b557`](https://sepolia.basescan.org/tx/0xe7fe8494839a8e20c1cdba7fb0fd8c31d0da7839f0df4c03d7addb7263c6b557) · request [`0xe1a5…1161`](https://sepolia.basescan.org/tx/0xe1a51fa706e4f199ca925630a793ac70977c9dd054f02101b0ac2192c6361161) |
| A8 | *(after release)* the owner approves A1 | `COMPLETED`, payee +0.00001 ETH | not yet run: `pnpm agent-proof approve -- --record` after 2026-12-07 00:14:07 UTC | — |

A1 sits on the Agent Vault as a live clock; /proof reads its status from the chain. A2 reverts after the permission
check passes: the agent may request, but the whitelist check (`EngineBlox.sol:445`) refuses the look-alike. A3 and A4
revert on permission before any release-time check.

**Revoking the agent.** The handler grant on `executeWithTimeLock` cannot be removed from a role: its schema sets
`isGrantRevocable: false` (`GuardControllerDefinitions.sol:166`), and removing such a grant reverts
`GrantNotRevocable` (`EngineBlox.sol:1141`). Revocation still works by removing the wallet from the role
(`REVOKE_WALLET`, `RuntimeRBAC.sol:206`): A9 shows it, one action, 593,000 gas.

**Removing the agent does not withdraw its pending requests.** Approval (`txDelayedApproval`,
`EngineBlox.sol:477-489`) checks the approver's permission, that the record is `PENDING`, the target whitelist and the
release time; it does not check whether the requester still holds a role. A1 was requested before A9 removed the
agent, and after A9 it is still `PENDING` (read back on 2026-12-06: txId 4 status 1, agent roles `[]`) and approvable
by the owner after release. So when you remove an agent, cancel its waiting requests too. The owner's approval of A1
after 2026-12-07 00:14:07 UTC (`pnpm agent-proof approve -- --record`, A8) completes this evidence.

**Who submits.** Bloxchain's agent-assisted-requests guide has the agent sign a request and a person submit it. Here
the agent submits its own request under the same request-only permission (and pays its own gas). The approval, the
step that moves money, is still the owner's alone.
