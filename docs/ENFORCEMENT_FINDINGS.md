# Enforcement findings: does a payment to a non-allowlisted recipient revert?

**Date:** 2026-12-04 · **Status:** answered from source, not yet run on-chain (see §6)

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
   grant no role the `NATIVE_TRANSFER_SELECTOR` or `transfer(address,uint256)` selectors. This is what the
   source says; it has not been tested on a chain yet.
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

### The route that does work: a Niyam-registered payee selector (from source, not yet tested)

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
   advisory (watcher-level) or be dropped. The Spend float is the only real ceiling.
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
