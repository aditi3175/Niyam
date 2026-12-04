# Feedback on Bloxchain Protocol

From building **Niyam** on `@bloxchain/contracts@2.0.0` and `@bloxchain/sdk@2.0.2`, using the official
`createx-v1.1.0` catalog on Base and Base Sepolia. Each item says where it came from. Items are added as the
build goes, with the date they were found.

**Builder Feedback Form:** not yet submitted.

Sources: [ARCHITECTURE.md §12.2](ARCHITECTURE.md#122-feedbackmd-seeded-with-real-findings) (items 1–4) and
[docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md) (items 5–11), which cites file and line for
every claim. Items 5–11 come from reading the 2.0.0 source; they have **not yet been confirmed on-chain**.
The on-chain spike in ENFORCEMENT_FINDINGS §6 will confirm or correct them, and this file will say which.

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

### 4. State the ~16.2M-gas, EOA-only mint next to the networks table · 2026-12-04

The mint rules out mainnet for consumer onboarding, so in effect it picks the chain for the developer. That
should be visible where the developer picks a network. (The catalog records 16,269,478 gas observed.)

### 5. `TECHNICAL_OVERVIEW.md` §4.3 is wrong for native transfers · 2026-12-04

It states the whitelist rule with no exception. In 2.0.0, `_validateTargetWhitelist` returns early for
`NATIVE_TRANSFER_SELECTOR` (`EngineBlox.sol:1482-1485`), and `addTargetToWhitelist` under that selector
reverts `NotSupported` (`:1387-1400`), which fails the whole guard batch. `guard-controller.md:434` notes that
1.0.0 accounts *did* use a destination whitelist for native transfers. That is a breaking behaviour change, and
the overview does not mention it. We designed against the overview and had to redesign.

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

### 7. Guard-config and role-config batches have no time-delay path · 2026-12-04

The batch schemas support only `SIGN_META_REQUEST_AND_APPROVE` and `EXECUTE_META_REQUEST_AND_APPROVE`
(`GuardControllerDefinitions.sol:128-130, 228-251`; `RuntimeRBACDefinitions.sol:53-54, 75-76`). So on an
account with a one-day time lock, *payments* wait but *rule changes* take effect at once. An owner key plus a
broadcaster can whitelist an attacker with one batch and, with a role batch that is just as immediate, grant
the signed path on the Vault and pay them. Nothing in that sequence waits for the time lock. This is the most surprising property we
found, and it is not on the known-limitations page. **Request:** an optional time-delay path for config
batches, or at least a known-limitations entry that says this.

### 8. Hooks are stored but never invoked · 2026-12-04

`functionTargetHooks` can be set, cleared and read (`EngineBlox.sol:1559-1617`), but nothing in the execution
path reads them. `GuardController` also exposes no batch action to set one. An API surface that looks live but
is inert invites false security claims. Mark it as reserved, or remove it.

### 9. A failed inner call is a successful transaction · 2026-12-04

If the target rejects the call, or the account lacks `value`, the outer transaction succeeds and the record
ends `FAILED` (`EngineBlox.sol:687-694, 2262-2266`). This is reasonable, but UIs and explorers show it as a
green transaction. It belongs next to the error list, so builders do not present a `FAILED` record as a
refusal.

### 10. No on-chain amount cap · 2026-12-04

You already document it: *"Do not describe a whitelist … as a spend limit."* We record it here as a feature
request. A per-selector value ceiling on the native path would let a Spend account bound its own float rather
than rely on the balance.

### 11. Version labels: Engine `1.1.0` inside package `2.0.0` · 2026-12-04

The catalog's notes say "Engine VERSION 1.1.0", and the catalog id is `createx-v1.1.0`, but it ships in
`@bloxchain/contracts@2.0.0`. Together with item 5's "1.0.0 accounts" wording, it is hard to tell which
behaviour a given deployed account has. A short table in the docs would help: package version, engine
version, catalog id, and the behaviour changes between them.
