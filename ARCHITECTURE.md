# Niyam — Architecture

> **नियम** *niyam* — the rule. One word, two syllables, a real noun with a concrete
> institutional meaning: not a metaphor for the mechanism, the mechanism itself.

**Build:** ETHGlobal Agentic Markets, 3–6 December 2026. **Submission deadline: Sun 6 Dec 2026, 22:30 IST.**
**Deployment network:** Base Sepolia (84532) only ([§3.1](#31-the-official-catalog-and-the-code-is-really-there)). The scan page reads Base mainnet history, read-only.
**Target:** ParticleCS — *Best Governed Agentic App with Bloxchain Protocol*, $1,750
(1st $1,000 / 2nd $500 / 3rd $250).
**Entrant:** Aditi, solo. Madhav's entry (Fallow, Hedera) is independent of this one — no
shared code, contracts or thesis.
**Status of this file:** written 2026-12-04, before any code; **revised** to agree with
[docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md), a reading of the 2.0.0 source, its §7 on-chain proof and
§8 provisioning run on Base Sepolia, and with what was actually built ([§12](#12-what-was-built-and-what-was-cut)).
Sections marked **designed, not built (cut for time)** describe intent, not current function.
Every number carries its provenance. Measurements are dated because they decay. A fact marked
**proven on-chain** links the Base Sepolia transaction; anything else is from source or docs.

---

## §0 How to read this file

1. **§1–§2 are the argument.** If the argument is wrong, no amount of implementation
   saves it. Read them before writing code.
2. **§3 is the fact base.** Everything in it was read off the chain, the npm registry, the
   repository or the sponsor's own documentation on 2026-12-04, and each item says which.
   If a fact in §3 turns out to be false, the design above it is void — see
   [§3.0](#30-how-these-facts-were-obtained).
3. **§2.8 is the design ledger.** Eight candidate products died to get here, each killed by
   a measurement rather than by taste. A reader's first reaction to Niyam will be one of
   them. Read it before proposing one back.
4. **[§13](#13-open-items-and-known-limits) is the limits.** Nothing in this file is allowed to claim more than §13 permits.
5. **House rules this file obeys:** the judge-facing surface is built first, not last; the
   refusal is the product; Niyam never holds a key; a claim with no runnable proof is
   not a claim.

---

## §1 The problem

### 1.1 The control exists everywhere and is switched on almost nowhere

A recipient allowlist is not a new idea. Centralised exchanges have offered withdrawal
address whitelists for a decade. Safe is adding a recipient allowlist policy to its wallet
right now ([§2.7](#27-honest-prior-art)). Bloxchain ships allowlists, per-selector target
whitelists, time-locks and roles today. OpenZeppelin has a proposed `recipient_guard`.

And almost nobody uses any of it.

The reason is not ignorance and not price — most of these are free. The reason is that
**every implementation hands the user a blank policy screen.** To switch the control on you
must remember every address you legitimately pay, every contract you legitimately call,
every approval you have ever granted, decide which still deserve to exist, and then
transcribe all of that into rules by hand. That is an afternoon of archaeology against your
own transaction history, performed in a settings tab, with no feedback and no reward.

So the safety feature sits unused, and the losses land anyway.

### 1.2 The concrete failure this design is a response to

Reported by Scam Sniffer and carried widely in the trade press
(third-party figures, **not** ours — see [§3.7](#37-the-wound-third-party-numbers-to-be-re-verified-before-camera)):

- Between December 2025 and January 2026, **about $62M** was lost to **address poisoning**
  by **two** victims. One lost roughly **$50M**. The other lost **$12.25M** by **copying a
  look-alike address out of their own transaction history**.
- In **January 2026 alone**, signature and approval phishing took **$6.27M from 4,741
  victims**, up **207%** month over month.

The $12.25M case is the one that matters for this design, because it is not a case of a
weak key, a bad signature or a careless click. The victim signed a perfectly valid
transaction to an address that looked like one of their own. Every off-chain warning layer
in existence is a popup you can click through. A recipient allowlist enforced *inside the
account* is the only control that makes that specific transaction impossible rather than
discouraged.

This is the sponsor's own thesis, in their words:

> **"A valid signature isn't the whole decision."**
> *What a signature proves: can this key sign? What it doesn't decide: is this operation
> permitted?*

And the prize brief names the enemy itself: *"a single bot holding one key or **off-chain
checks that can be bypassed**."*

### 1.3 Why no interface fixes this for you

Three reasons, all structural:

1. **The policy is personal.** Only your own history knows who you actually pay. A wallet
   vendor cannot ship a default allowlist.
2. **The work is unrewarded.** Configuring a boundary produces no visible benefit on the
   day you do it. It produces benefit on the one day you are attacked.
3. **The existing products chose the other side of the trade-off.** Blockaid, Wallet Guard
   and Pocket Universe warn, off-chain, in the UI. Harpie intervenes — but to do so it
   **requires access to your funds** and then **wins a gas race** against the attacker
   ([§2.7](#27-honest-prior-art)).

### 1.4 What this is not, said at the start

- **Not a new primitive.** Allowlists, target whitelists and time-locks are Bloxchain's,
  and similar controls exist elsewhere. Niyam's contribution is **authorship** — filling
  the policy in from the user's own history — plus the two-account structure in
  [§2.3](#23-why-there-have-to-be-two-accounts).
- **Not a wallet.** It provisions and governs accounts; it does not replace your signer.
- **Not custody.** Niyam never holds a key, never holds the `BROADCASTER` role and never
  holds funds. The sponsor's parallel line: *"The Platform never holds a key and never
  custodies assets."*
- **Not a rescue service.** There is no gas race and no front-running. If a native-ETH
  payment is outside the rulebook it reverts; if it is inside, it executes. No third party
  competes for your money.
- **Not a token guard.** This build governs **native ETH only**. ERC-20 recipients are not
  enforced by the Bloxchain guard ([§2.9](#29-what-is-explicitly-not-claimed)).
- **Not income.** Niyam prevents loss. It does not earn. See
  [§14.2](#142-why-there-is-no-revenue-leg).

---

## §2 Why this mechanism is correct

### 2.1 The one invariant

> **Niyam can propose and it can refuse. It can never move value.**

Concretely: Niyam holds no key that the account honours for execution. It *authors* a
policy, which the owner reviews in full and signs; the account then enforces it. Every state
change is signed by a human-held role. "Refuse" means the **account** refuses: an on-chain
revert, not a judgment by Niyam.

This is not our invention — it is the sponsor's documented instruction, and most entries
will break it:

> *"A person broadcasts. **Do not design a flow in which an agent holds the Broadcaster
> role in order to skip the review step.**"*
> *"An agent cannot widen its own access."*

Niyam is designed so that even a fully compromised Niyam backend cannot take a user's
money. The worst it can do is propose a bad rulebook. The owner sees it in full before
signing, and it takes effect only when the user's own broadcaster also submits it
([§4.2](#42-the-separation-that-makes-an-authored-policy-safe)).

### 2.2 Niyam's job is authorship, because authorship is the unoccupied half

Split the problem in two:

| Half | State of the art |
| --- | --- |
| **Enforcement** — the account refuses what is outside the rules | Solved. Bloxchain, Safe guards, exchange whitelists. |
| **Authorship** — deciding what the rules should be | **Nobody does this.** Blank screen. |

Niyam takes the unoccupied half: **it reads your history and
proposes a rulebook; the account enforces it.** That has three consequences the design
depends on:

1. Authorship is where the work is. Reading a messy history and proposing a defensible rule
   set means classifying counterparties, counting repetition, spotting look-alike pairs and
   holding back anything doubtful. In this submission that is **deterministic**: computed
   evidence, fixed thresholds and look-alike detection ([§5](#5-the-author-policy-generation)).
   No model is used: every rationale on the page is template text built from the counts.
2. It keeps Niyam away from execution, satisfying [§2.1](#21-the-one-invariant).
3. It produces the product's dopamine at **setup** rather than after an afternoon of
   configuration: paste an address, get a rulebook and a set of numbers off your own chain,
   in seconds.

### 2.3 Why there have to be two accounts

Bloxchain bounds `timeLockPeriodSec` to **1 day minimum, 90 days maximum**
([§3.3](#33-the-mint-and-the-time-lock-bounds)). There is no sixty-second undo, and there
cannot be.

A single account therefore cannot serve both jobs: a day-long wait is correct for savings
and absurd for buying lunch. So Niyam provisions **two coordinated governed accounts**:

| | Vault | Spend |
| --- | --- | --- |
| Purpose | money you cannot afford to lose | day-to-day |
| Path | **Delayed release** (time lock ≥ 1 day) | **Signed approval** / **One signature** (no wait) |
| Recipients | payees whitelisted under `niyamPay()` only | payees whitelisted under `niyamPay()` only |
| Payment grants | owner: time-delay request/approve on `niyamPay` | owner signs, broadcaster submits, on `niyamPay` |
| Amount limit | none on-chain; an advisory size figure is shown at review, never enforced | none on-chain; **the balance is the only hard limit** |
| Rule changes | **immediate**: owner signature + broadcaster submission | same |
| Broadcaster | **a separate key, on a second device or held by a second person** | the user's own second key |
| Guardian | yes — a second person on `RECOVERY_ROLE` | no |
| Holds | the bulk | a float |

The sponsor discloses as a limitation that *"signed paths skip the time lock"*. In a
one-account design that is a hole you must apologise for. Here it is **the reason the
architecture has two accounts** — the fast path is deliberately the one with the small
balance. This is also, honestly, what satisfies their
**"coordinated Account fleets"** direction: two accounts with different policies and a
declared relationship between them, not one account with a label.

**What the time lock does not cover.** Only *payments* on the Vault wait. Rule changes
(whitelisting a payee, granting a role a selector) go through guard-config and role-config
batches. Their schemas have **no time-delay path** (`GuardControllerDefinitions.sol:128-130,
228-251`; `RuntimeRBACDefinitions.sol:53-54, 75-76`), so a batch takes effect in the
transaction that submits it. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): on an account with a one-day time lock, the guard batch
[2a](https://sepolia.basescan.org/tx/0x568087b3a315f454d4852ec1d1a60b00d17067d95daf44709387736df90f74da) and the role batch [2b](https://sepolia.basescan.org/tx/0xa4354dc646aa96dbcdd0f9d35dc07b6554e81c86034d006f48f08f36c70fabf3) each reached `COMPLETED` in a single
transaction. A rule change is bounded by needing **two keys**: the owner's signature and a
submission by the account's `BROADCASTER`. So the Vault's broadcaster must be a separate key,
on a second device or held by a second person ([§10](#10-threat-model)).

**There is no on-chain amount cap.** The guard has no value ceiling, and the sponsor writes
*"Do not describe a whitelist … as a spend limit."* Niyam's size figure is advisory: the review
screen shows it and marks it *not enforced on-chain*. The Spend account's balance is the only
hard limit on what a compromised Spend path can lose.

### 2.4 Why the refusal is enforceable rather than advisory

Four verified properties carry the weight ([§3.4](#34-how-enforcement-actually-works), [ENFORCEMENT_FINDINGS Q2](docs/ENFORCEMENT_FINDINGS.md#q2-how-is-a-plain-native-eth-transfer-keyed-and-can-its-recipient-be-whitelisted)):

1. **`functionTargetWhitelist[executionSelector]` is deny-by-default**, for every selector
   **except `NATIVE_TRANSFER_SELECTOR`**, whose destinations are open by design in 2.0.0
   (`EngineBlox.sol:1482-1485`). An empty whitelist permits *no* targets, with no fallback.
   Niyam therefore does not pay through the native-transfer selector. It registers its own
   selector, **`niyamPay()`** (`0x846cbbd7`), and whitelists each approved payee EOA as a
   target under it. The engine sends `payee.call{value}(0x846cbbd7)`. A payee not on the list
   fails the whitelist check before any record is created.
2. **No role holds a selector that would step around that list.** No role on either account
   is granted native transfer, ERC-20 `transfer`, `transferFrom` or `approve`, and
   provisioning reads every role's permissions back to check. This is what makes the list
   binding. Native-transfer destinations are open, and the guard never reads `transfer`'s
   recipient, so a single grant of either selector would let a signed payment reach any
   address without touching the list. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): a signed native transfer to the look-alike
   reverts `NoPermission` ([3c](https://sepolia.basescan.org/tx/0x602b9b4da0d51633dde6b25c786d7a06c5d05b315fac637ed21f59e3b94217b5)), and so does a signed call on the `transfer`
   selector ([3d-6](https://sepolia.basescan.org/tx/0xc265e7e74b9fe3fcac492bc3ca17bcf79eb4bcca37577297329c3e1ca6fc66eb)). All 17 bypass paths tried revert.
3. **Permission is checked for both the handler selector and the execution selector.** One
   role cannot both sign and execute the same logical operation unless explicitly granted
   both — the sponsor's "shared control without a shared key", enforced in `EngineBlox`.
4. **Protected roles cannot be emptied.** `OWNER`, `BROADCASTER` and `RECOVERY` cannot be
   removed or left with zero wallets, so there is no configuration that bricks the account
   into an unrecoverable state.

**What the batches contain (payees-only by default).** The **Vault's batches are always
payees-only**: `REGISTER_FUNCTION(niyamPay)` and one `ADD_TARGET_TO_WHITELIST(niyamPay, payee)`
per chosen payee, and no contract target, ever; the encoder refuses one and the review refuses
a Vault batch that contains one. On **Spend**, a contract target is never in a batch by default,
strong or weak: each one is an explicit tick, and the screen shows the router caveat beside
every ticked target (a call to an allowed contract can carry ETH from the account, and a router
can send swap output to any recipient named inside the call). The line *"Not granted to any role:
native ETH transfer, token transfer/transferFrom/approve. This is what makes the whitelist
unbypassable."* therefore holds **without that caveat for the Vault, and for Spend whenever no
target is ticked**. With a ticked target, it holds for the guard's own selectors, and the caveat
says what it does not cover.

**The grants, read from the 2.0.0 source.** Spend: `OWNER` gets `SIGN_META_REQUEST_AND_APPROVE`
and `BROADCASTER` gets `EXECUTE_META_REQUEST_AND_APPROVE` on `niyamPay`, and nothing else. Vault:
`niyamPay` is registered with `EXECUTE_TIME_DELAY_REQUEST | APPROVE | CANCEL`, and **`OWNER` alone**
gets those three bits on `niyamPay` (bitmap 7). `EngineBlox.txRequest`, `txDelayedApproval` and
`txCancellation` check the caller on both the handler and the execution selector. The default
definitions already give `OWNER`, and only `OWNER`, the matching bits on `executeWithTimeLock`,
`approveTimeLockExecution` and `cancelTimeLockExecution`
(`GuardControllerDefinitions.sol:376-405`), so the owner requests, approves after `releaseTime`,
and can cancel. The Vault gets no broadcaster grant, because a Vault payment never takes the
signed path. Guardian recovery needs no grant: `transferOwnershipRequest` checks
`msg.sender == recovery`, and `RECOVERY_ROLE` holds request, approve and cancel by default
(`SecureOwnableDefinitions.sol:740-760`). **Read back on-chain** (Base Sepolia, 2026-12-04,
[ENFORCEMENT_FINDINGS §8](docs/ENFORCEMENT_FINDINGS.md#8-provisioning-rehearsal-base-sepolia-84532)): Vault `OWNER` niyamPay bitmap 7,
`BROADCASTER` none; Spend `OWNER` 8, `BROADCASTER` 64.

### 2.5 The demo is a refusal, and the refusal has a name

The prize requires *"a 2–4 minute demo video showing both an allowed and a rejected action
enforced on-chain."* Niyam's rejected action reverts with a **named error from the
sponsor's own contract**: `TargetNotWhitelisted(lookalike, niyamPay)`, whose first argument
is the poisoned address. Not a UI message, not a simulation — an on-chain revert with an
explorer link. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): the [reverted look-alike payment](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513), next to the
[allowed payment](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21) to the real payee.

Three beats, in this order ([§7.5](#75-the-judge)):

1. Pay a known payee from Spend through `niyamPay()` → **allowed**, record `COMPLETED`, tx link.
2. Pay a one-character look-alike of an address drawn from the same history →
   **reverts `TargetNotWhitelisted(lookalike, niyamPay)`**, with a valid signature from the
   legitimate owner.
3. The guardian attempts to spend from the Vault → **rejected** with `NoPermission(guardian)`
   ([proven on Base Sepolia](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad)). Then the two clocks: a time-locked Vault payment and
   the guardian's recovery request, both requested on Base Sepolia on 2026-12-04
   ([ENFORCEMENT_FINDINGS §8](docs/ENFORCEMENT_FINDINGS.md#8-provisioning-rehearsal-base-sepolia-84532)), released at **2026-12-05 15:05 UTC (20:35 IST)** and
   were approved on 2026-12-05 (`pnpm demo beat3b`, `beat3c`; evidence in §8 of the findings).

All three beats use native ETH. The video must not imply that tokens are covered.
Every address on screen is shown truncated (`0x1234…abcd`), whether ours or a surveyed third party's. The
scan page already shortens every address, including those inside generated sentences; the survey files
committed under `docs/survey/` are truncated too.
The one exception is the **review screen**, where the owner checks what they are about to sign:
there every address is shown in full, and each character that differs from a look-alike in the
history is highlighted. Truncation stays the rule for the scan summary, the docs and the video.

### 2.6 Why Niyam reads your history instead of being a settings page

Because the policy is read off your history, not typed in. Niyam **reads** an address's
whole history, **decides what to propose** (which addresses are payees, which contracts are
targets, which approvals are stale, which pairs are look-alikes, which rules are too weak to
include without a tick) and **hands over** a complete, encoded proposal for the owner to sign.
It is a rulebook author: it acts on your behalf in the one place where acting cannot move
money, and it stops at the proposal. The account, not Niyam, does the refusing.

Two further jobs were designed and are **not built (cut for time)**: judging each pending
request (the watcher, [§6](#6-the-watcher-designed-not-built)) and maintenance (promoting a payee
you now pay often, proposing removal of a dormant approval). Both would also be proposals,
never executions.

### 2.7 Honest prior art

- **Bloxchain Protocol** (ParticleCS) provides the account, roles, allowlists, target
  whitelists, time-lock and meta-transaction machinery. Niyam implements none of that and
  extends no Account contract — the brief says *"Extending an Account contract is optional
  and not required to win."*
- **Safe** has open 2026 pull requests in `safe-global/safe-wallet-monorepo` adding a
  **recipient allowlist** policy, checked against spending limits. The control we rely on
  is being shipped by the largest smart-account vendor concurrently. We do not claim it as
  novel.
- **OpenZeppelin `stellar-contracts` issue #1003** proposes a `recipient_guard` policy with
  delayed additions and immediate removals. Marked not audited.
- **Zodiac (Gnosis Guild)** — the **Delay Modifier** plus **Roles Modifier**, and a
  documentation page titled *"Permission an AI agent"* that prescribes pointing an agent's
  Roles Modifier at a Delay Modifier so actions queue and owners can cancel in the
  cooldown. This is why the "agent acts, humans veto" design in
  [§2.8](#28-design-ledger--what-was-tried-and-killed) was killed: it is a documented,
  productised pattern.
- **Harpie** is the nearest consumer product and a different animal. To intervene it
  **requires access to your funds**, and it works by **outbidding the attacker's gas** to
  move assets into a Harpie vault first. Reviewers also report no simple way to revoke that
  access. Niyam requires no access and runs no race.
- **Blockaid, Wallet Guard, Pocket Universe** warn off-chain, in the wallet UI.
- **Exchange withdrawal whitelists** are the off-chain institution this is an instance of:
  a positive list of destinations plus a cooling-off period, which exchanges have had for
  years and self-custody never got.
- **Our own prior builds.** Niyam inherits the read-the-chain-then-hand-back-a-ready-action
  shape from **Fallow**, the policy-and-refusal thinking from **Curb** and **Argus**, the
  bounded-execution discipline from **Hallmark**, and the measure-before-believing rule
  from **Rialto** and **Stamp**. The authorship-as-the-product framing is new here.

### 2.8 Design ledger — what was tried and killed

Eight candidates for this hackathon, each killed by a measurement taken between
2026-12-03 and 2026-12-04, not by taste.

| Candidate | Killed by |
| --- | --- |
| **Remit** — pay any name in the asset its ENS record declares | **Yodl** already did it: token/chain preferences in ENS text records, auto-swap, funded by an **ENS DAO grant of 25,000 USDC + 500 ENS** (Aug 2025), since pivoted to a fiat QR SDK. **Daimo Pay** ships the function at production scale, non-custodial, audited, accepts ENS recipients. |
| **Roll call** — a live book of which ERC-8004 agents are alive and payable | Our own probe disproved the premise: 11,867 registrations on Base in 120 days, **428 endpoints probed, 0 hard-dead**, **56 returned a well-formed HTTP 402** at $0.0015–$0.004. The graveyard does not exist. |
| **CCA bidding agent** for Uniswap token auctions | **Beacon** (npm SDK + CLI + widget with a bidding agent across four chains), **cca-bid-planner** (non-custodial bid-ladder planner — our exact differentiator, argued better), **aztec-cca** (working bid bot). |
| **Evolutionary ENS agent fleet** | `jordanlyall/darwin`, created 2026-12-03: *"an evolving fleet of agents you hire by ENS name."* |
| **Uniswap v4 hook spend-guard for agents** | `georgeonweb3/capguard`, created 2026-12-03: *"the pool itself refuses."* |
| **Unclaimed value in completed CCA auctions** | Across the 10 completed mainnet auctions of the v1.1.0 factory: `TokensClaimed` **483** vs `BidExited` **183**. Bidders come back and claim. |
| **Liquidity-exit agent** — sell when the floor leaves | Measurement landed in the wrong venue: Uniswap **v3 on Base produced 111 pools in a 25-day window**; launch flow moved to v4's singleton. And an exit needs *speed*, so it would use a guardrail but never a review window. |
| **Kosh** — a group pot where the agent acts and members hold a brake | Two kills: **Zodiac documents the pattern** (*"Permission an AI agent"*), and **ParticleCS's own docs forbid it** — *"do not design a flow in which an agent holds the Broadcaster role in order to skip the review step."* |

### 2.9 What is explicitly not claimed

- **Not** that recipient allowlists, target whitelists or time-locks are novel. They are
  not ([§2.7](#27-honest-prior-art)).
- **Not** that a ticked contract target is covered by the whitelist's guarantee. The Vault never
  has one, and Spend has none unless the owner ticks it ([§2.4](#24-why-the-refusal-is-enforceable-rather-than-advisory)). The guard checks the
  contract and the function, not what the contract does next: a ticked router can carry ETH out
  and send swap output to any recipient named inside the call. The *unbypassable* claim is made
  without caveat only for the Vault and for a Spend account with no ticked target.
- **Not** that Niyam governs tokens. **ERC-20 recipient enforcement is not provided.** The
  guard checks `(target, selector)` and never decodes calldata, so `transfer(address,uint256)`
  whitelisted to a token allows any amount to any recipient. In the sponsor's words,
  destination allowlists that decode calldata *"are tracked as their own protocol work and
  are not part of the guard today"* (`five-things-the-revert-will-teach-you.md:225-258`).
  Accounts on v1.0.0 whitelisted native-transfer recipients; that was removed after v1.0.0
  (`guard-controller.md:434`). The protocol's one recipient allowlist, for attached payments,
  is switched off in `BasicAccount`. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): `executeWithPayment` reverts `NotSupported`
  ([3d-4](https://sepolia.basescan.org/tx/0x4bef5c0233e9394c9b45dac7692ac420810423b47781c6181937aab3c639c81e)), and an attached recipient reverts `InvalidPayment`
  ([3d-5](https://sepolia.basescan.org/tx/0x57c5c52fed757627804da85260e35c267c393b11a964778d7767d15e5ef289b2)). **Niyam governs native ETH only in this build.**
- **Not** that Niyam prevents all theft. It stops native ETH leaving to a destination that
  is not on the list, and it makes Vault *payments* wait. A signed payment to an address
  that *is* on the list executes. **Rule changes are not time-locked**: the owner key plus
  the account's broadcaster can whitelist a new payee immediately
  ([§2.3](#23-why-there-have-to-be-two-accounts)).
- **Not** that there is an on-chain spending cap. There is none. The size figure is advisory
  (shown at review), and the Spend balance is the only hard limit.
- **Not** that the authored policy is correct, or that any AI judges anything. The rulebook is
  computed from a heuristic (counts, fixed thresholds, look-alike detection), reviewed by the
  owner before it becomes policy, and wrong in both directions sometimes
  ([§9](#9-failure-modes)). No model is used in this submission.
- **Not** that a watcher reviews pending requests. It was designed and cut for time
  ([§6](#6-the-watcher-designed-not-built)).
- **Not** that the $62M and $6.27M figures are ours. They are Scam Sniffer's, relayed by
  the press, and must be re-verified against the primary source before they are said on
  camera ([§3.7](#37-the-wound-third-party-numbers-to-be-re-verified-before-camera)).
- **Not** that every execution path waits. The sponsor discloses, and we repeat, that
  **signed paths skip the time lock**. The Spend account depends on that.
- **Not** that Niyam earns anything ([§14.2](#142-why-there-is-no-revenue-leg)).

---

## §3 Verified facts

### 3.0 How these facts were obtained

All on **2026-12-04**, by direct query rather than from documentation where possible:

- **Bytecode presence** — `eth_getCode` against public RPCs
  (`base-rpc.publicnode.com`, `base-sepolia-rpc.publicnode.com`,
  `ethereum-rpc.publicnode.com`).
- **Package state** — the npm registry endpoints for `@bloxchain/sdk` and
  `@bloxchain/contracts`, plus `api.npmjs.org` download counts.
- **Repository state** — the GitHub API (`repos`, `contributors`, `commits`, `search`).
- **Addresses and networks** — `official-deployed-addresses.json` at the repository root,
  which is the file the prize links as authoritative.
- **Protocol mechanics** — `docs/getting-started.md` and `TECHNICAL_OVERVIEW.md` in the
  repository, which are the contracts' own documentation rather than marketing pages.
- **Sponsor doctrine and limitations** — `particlecs.com` and `docs.bloxchain.app`.

Anything taken from a blog, a press article or a third party is labelled as such.

### 3.1 The official catalog, and the code is really there

From `official-deployed-addresses.json`, catalog `createx-v1.1.0`, file `updated: 2026-12-02`.
Deployed through CreateX (`0xba5ed099633d3b313e4d5f7bdc1305d3c28ba5ed`) by deployer
`0xa8088ad31bcd1459d12ae6355119d3f4bf37d751`, so **the addresses are identical on every
supported network**:

| Contract | Kind | Address |
| --- | --- | --- |
| `EngineBlox` | library | `0x3500b5a7b73d691b32cec7bb7346dc16e78808a3` |
| `SecureOwnableDefinitions` | definition library | `0x45daf8a1ad56f9d6095df38e562dddcdbc2652e7` |
| `RuntimeRBACDefinitions` | definition library | `0xebf95ea80e5a5576f49b1458babbe5694e01c895` |
| `GuardControllerDefinitions` | definition library | `0xc3978841885f8c6f7b408b7264c63842d66d0b2c` |
| `BasicAccount` | template | `0xcd82b509a099b69e612ebc8c20bbe9f900b17402` |
| `BasicFactory` | factory | `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8` |

Verified by `eth_getCode` on **Base (8453)**, **Base Sepolia (84532)** and **mainnet (1)** —
identical non-empty bytecode on all three. `pnpm freshness` re-checks the Base and Base Sepolia
fingerprints on every run:

| Contract | Bytecode |
| --- | --- |
| `BasicFactory` | 1,919 bytes |
| `BasicAccount` | 21,053 bytes |
| `EngineBlox` | 24,516 bytes |

**Declared official networks** (16): mainnet 1, base 8453, arbitrum 42161, optimism 10,
polygon 137, bsc 56, avalanche 43114, monad 143, arc 5042, robinhood 4663; and testnets
sepolia 11155111, base-sepolia 84532, optimism-sepolia 11155420, arbitrum-sepolia 421614,
arc-testnet 5042002, robinhood-testnet 46630.

**Niyam is deployed on Base Sepolia (84532), and only there.** It is a network the official
`createx-v1.1.0` catalog lists, the catalog's contracts are at the same addresses, and the
freshness gate shows identical bytecode on Base and Base Sepolia, so the enforcement proven
there is the enforcement Base would run. Base mainnet was not used for accounts: the mint costs
~16.16M gas ([§3.3](#33-the-mint-and-the-time-lock-bounds)) and the demo keys hold no mainnet ETH.
**The scan page reads Base mainnet history** (read-only, nothing written), because that is where
real histories, and real poisoning, are. Do not confuse the two: history is read on Base; the
governed accounts live on Base Sepolia.

### 3.2 The protocol is current, small, and audited in part

| Fact | Value | Source |
| --- | --- | --- |
| `@bloxchain/sdk` latest | **2.0.2**, published **2026-12-02** | npm registry |
| `@bloxchain/contracts` latest | **2.0.0**, published **2026-12-02** | npm registry |
| Versions published | 30 and 28 respectively, first on 2026-01-28 | npm registry |
| Downloads, week to 2026-12-02 | 601 and 370 | api.npmjs.org |
| Repository | 11 stars, 1 fork, 0 open issues, Solidity | GitHub API |
| Authorship | **`JaCoderX` ("Jacob"): 1,076 of ~1,100 commits**; ElectroCoderX 25, KeyMasterCS 15, 5ELeeloo 12 | GitHub API |
| Audit | **Nethermind, NM_0828**, core framework scope only; SDK, examples and custom extensions out of scope | sponsor docs |
| Platform | **Beta**; sign-in needs early access; organizations are paid | sponsor docs |

Two consequences for the build:

1. **Build against `@bloxchain/sdk` and `@bloxchain/contracts` directly, never the hosted
   Platform.** A gated sign-in is exactly the dependency that disqualified another
   candidate lane this week.
2. **Pin the versions published 2026-12-02** and state them in the README, because the
   qualification requirement is *"the latest public"* packages and *"current official
   deployment addresses"*.

### 3.3 The mint, and the time-lock bounds

From `docs/getting-started.md`:

- The official mint is **`BasicFactory` → `BasicAccount`**; `BasicFactory.cloneBlox`
  creates an **EIP-1167 minimal proxy** of the single `BasicAccount` the factory points at.
- Parameters: `initialOwner`, `broadcaster`, `recovery`, `timeLockPeriodSec`.
- **`timeLockPeriodSec` is bounded to 1 day – 90 days.** This is the fact that forces
  [§2.3](#23-why-there-have-to-be-two-accounts).
- **Self-owner mint is mandatory:** both mints revert `RestrictedOwner(caller, owner)`
  unless `initialOwner == msg.sender`. The wallet that sends the mint becomes the owner;
  broadcaster and recovery may be other wallets. The SDK wrapper refuses a mismatched
  `options.from` before any RPC call, and the docs name the reason: a mint that gives a
  third party ownership while the minter keeps a helper role is a social-engineering shape.
- The SDK provides `basicFactorySendGasLimit(network)` and an `assertOwnedAccount` shape
  gate.
- **Owner-signed meta-transactions are ECDSA only** — on-chain verification is `ecrecover`.
  No ERC-1271, so the owner must be an EOA-style signer.
- **The mint is ~16.16M gas and fits the cap only as a direct EOA call** (the sponsor's own
  known limitation).

### 3.4 How enforcement actually works

From `TECHNICAL_OVERVIEW.md`:

- `lib/EngineBlox.sol` holds the state struct, transaction lifecycle, RBAC, EIP-712,
  payments, hooks, **target whitelist check** and all permission checks.
- `security/SecureOwnable.sol` holds owner/broadcaster/recovery and the timelock, with
  time-delay and meta-tx flows for each. At most **one** pending ownership-transfer or
  broadcaster-update request at a time.
- `execution/GuardController.sol` exposes `executeWithTimeLock`, `executeWithPayment`,
  `approveTimeLockExecution`, `cancelTimeLockExecution`, their meta-tx variants, and
  `guardConfigBatchRequestAndApprove` → `executeGuardConfigBatch`.
- **Target whitelist:** a call is permitted only if the target is in
  `functionTargetWhitelist[executionSelector]`. **"Empty whitelist means no targets allowed
  for that selector. No fallback."** *Correction from the 2.0.0 source:* the overview leaves
  out one exception. `NATIVE_TRANSFER_SELECTOR` returns early, so native-transfer destinations
  are open, and whitelisting under it reverts `NotSupported` (`EngineBlox.sol:1387-1400,
  1482-1485`; [ENFORCEMENT_FINDINGS Q2](docs/ENFORCEMENT_FINDINGS.md#q2-how-is-a-plain-native-eth-transfer-keyed-and-can-its-recipient-be-whitelisted); FEEDBACK item 5).
- **Guard config actions:** `ADD_TARGET_TO_WHITELIST`, `REMOVE_TARGET_FROM_WHITELIST`,
  `REGISTER_FUNCTION`, `UNREGISTER_FUNCTION`. **This batch, plus a role-config batch for the
  grants, is how Niyam's authored rulebook becomes on-chain policy.** Neither batch has a
  time-delay path ([§2.3](#23-why-there-have-to-be-two-accounts)).
- **Roles:** `OWNER_ROLE`, `BROADCASTER_ROLE`, `RECOVERY_ROLE` (keccak256 of those names),
  plus runtime RBAC roles. Protected roles cannot be removed or left with zero wallets.
- **Dual permission on meta-transactions:** `EngineBlox` verifies permission for **both**
  the `handlerSelector` and the `executionSelector` for the signer's action, so one role
  cannot both sign and execute the same logical operation unless explicitly granted both.
- **Time-delay lifecycle:** *request* (status `PENDING`, `releaseTime = block.timestamp +
  timeLockPeriodSec`) → *approve* after `releaseTime` (status `EXECUTING`, then the
  low-level call). Approving early reverts (`BeforeReleaseTime`).
- **Statuses:** `PENDING`, `EXECUTING`, `COMPLETED`, `FAILED`, `CANCELLED`. If the *inner* call
  fails, the record is `FAILED` but the transaction itself **succeeds**. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)):
  [3f-2](https://sepolia.basescan.org/tx/0x045d7724346a73b59420e41a6b4b8ce0635e819e07fd0813426854498015a205), a payment to a whitelisted contract payee with no fallback.
- **Errors Niyam will surface by name:** `TargetNotWhitelisted`, `NoPermission`,
  `NoPermissionForFunction`, `RestrictedOwner`, `BeforeReleaseTime`,
  `ConflictingMetaTxPermissions`, `RoleWalletLimitReached`.
- Internal executors such as `executeGuardConfigBatch` are guarded by
  `_validateExecuteBySelf()` — callable only by the account itself, from the approved path.

The sponsor's name for the whole shape is the **governed lifecycle**:
**Request → Wait → Review & approve → Execute → Record.** Niyam uses their words in the UI.

### 3.5 Their disclosed limitations, which we design around rather than hide

Verbatim headings from the sponsor's known-limitations page, with our response:

| Their limitation | Niyam's response |
| --- | --- |
| **"Signed paths skip the time lock"** | Deliberate: the Spend account uses that path, holds a float, and has a tight target whitelist ([§2.3](#23-why-there-have-to-be-two-accounts)). |
| Official accounts are **not upgradeable**; migration instead of upgrade | We mint fresh accounts; no upgrade path is assumed. |
| **Owner is the deploying wallet** | The user mints their own accounts from their own wallet. Niyam never mints on their behalf. |
| Deploy is **~16.16M gas, EOA-only** | Deployed on Base Sepolia only; the figure is in the README so a judge is not surprised. |
| **No global signature revocation** | Stated in the threat model ([§10](#10-threat-model)); a leaked meta-tx signature is a bearer instrument until it expires. |
| **Gates are permanent** once granted to a role | The authored policy never grants a gate it cannot justify; gates are listed separately in the review screen with a permanence warning. |

### 3.6 The field, and why this track

Measured 2026-12-04 from the GitHub API: **54 repositories** naming "agentic markets"
created since 2026-11-25 — the best available proxy for this event's field.

| Lane | Share of the visible field | Prize slots |
| --- | --- | --- |
| Hedera | ~18–20 of 54 (~35%) | 3 + 3 |
| ENS | ~6 | 4 |
| Uniswap | ~6 (~11%) | 3 |
| Tachi | 1 ETHGlobal-labelled, plus ~10 entrenched Tachi-native builders | 3 |
| **ParticleCS** | **0 observed** | **3** |

Supporting facts: a GitHub search for "bloxchain" returns **9 repositories in total**, one
of which is the protocol and **none of which is a hackathon entry**. ENS, by contrast, is
the most contested sponsor on the ETHGlobal circuit — ENS Labs' own report states **44% of
teams built on ENS at ETHGlobal New York**, and the obvious agent+ENS shapes have each
already won an ENS prize in the last three months (Herit, Batas, Verdict.eth, Capsule,
Aegis, AgentRankr).

The whole field reduces to five shapes — guarded/policy agents, agent payment rails, agent
marketplaces and job boards, DeFi decision agents, and track-record/notary tools — and
**every one of them is plumbing for agents. None is built for a person.** Niyam is.

### 3.7 The wound: third-party numbers, to be re-verified before camera

| Figure | Source | Status |
| --- | --- | --- |
| ~$62M lost to address poisoning by two victims, Dec 2025 – Jan 2026 | Scam Sniffer, via trade press | Checked 2026-12-06 against Decrypt (357450) and Cointelegraph. Scam Sniffer primary report not located. |
| $50M single victim (Dec), $12.25M single victim (Jan, copied a look-alike from their own history) | same | Checked 2026-12-06 against Decrypt (357450) and Cointelegraph. Scam Sniffer primary report not located. |
| $6.27M across 4,741 victims in Jan 2026, +207% MoM, signature/approval phishing | same | Checked 2026-12-06 against Decrypt (357450) and Cointelegraph. Scam Sniffer primary report not located. |

These are the only load-bearing numbers in the pitch that are **not** ours. They are attributed on screen as
"Scam Sniffer, via Decrypt / Cointelegraph". A newer month's figures would be better still.

### 3.8 Our own measurement: address poisoning on Base

`scripts/poisoning-survey.ts` sampled 40 active Base EOAs (seed `niyam-survey-1`, tip block 66020110; the 30
days before the tip; plain EOAs with nonce ≤ 2000 and a complete history of 20–2000 transfers). Full method, per-subject
table with truncated addresses: [`docs/survey/poisoning-2026-12-04.md`](docs/survey/poisoning-2026-12-04.md).

| | |
|---|---|
| Subjects | 40 |
| With ≥1 high-severity look-alike pair (prefix + suffix ≥ 7 hex characters shared) | 28 |
| …of which a pair is planted (never signed to) | 18 |
| Signed a payment to a look-alike | 1 (0 pattern-confirmed) |
| Payments to look-alikes / value | 10 / 0.035146 ETH |

Caveat, from the survey: senders in recent blocks over-represent active wallets and bots; the 20–2,000 transfer filter
removes the largest bots and the emptiest wallets. 40 subjects is a small sample: read the counts, not a population
rate.

---

## §4 System architecture

### 4.1 Components

| Component | Responsibility | Holds a key? |
| --- | --- | --- |
| `reader` | pulls the subject address's full history: transfers, token transfers, approvals, contract calls, counterparties | no |
| `author` | turns that history into a proposed rulebook, deterministically: ETH payees, targets, hazards, stale approvals, an advisory size figure. No model: rationales are template text | no |
| `encoder` | renders the rulebook as a **guard config batch** (`REGISTER_FUNCTION(niyamPay)`, one `ADD_TARGET_TO_WHITELIST` per payee) plus a **role config batch** (grants on `niyamPay` only), per account, using `@bloxchain/sdk` encoders | no |
| `chain` | shared plumbing for the proof, provisioning, the demo and the web flow: mint, sign a meta-transaction, submit a batch, read permissions back | no |
| `watcher` | **designed, not built (cut for time)**: a verdict and reason per pending request ([§6](#6-the-watcher-designed-not-built)) | — |
| `web` | the scan page (no wallet; reads Base history), the review screen (full decoded diff of both accounts' batches), the provisioning flow (mints on Base Sepolia) | no |
| user's wallet (owner) | mints both accounts, signs the rulebook and payments, cancels | **yes** |
| user's broadcaster | submits the owner's signed batches and payments; for the Vault, **a separate device or a separate person** | **yes** |
| guardian's wallet | `RECOVERY_ROLE` on the Vault | **yes** |

There is no Niyam key, no submitting service we operate and no `BROADCASTER` we control. If the
sponsor's "bring your own broadcaster" helper is used, it is the user's own second wallet,
and that is stated in the README.

### 4.2 The separation that makes an authored policy safe

The dangerous moment in this product is not execution — it is **authorship**. A malicious
rulebook could add the attacker as a payee.

Four things make that safe:

1. The rulebook lands as a **guard config batch** and a **role config batch**. The **owner
   signs** them and the account's **broadcaster submits** them. Niyam holds neither key and
   cannot submit either batch.
2. The review screen renders the batch **as a diff in plain language** — every address
   being added, every selector, every target, every gate — before the owner signs.
3. **A rule change needs two keys, and it is not time-locked.** Config batches take effect
   immediately ([§2.3](#23-why-there-have-to-be-two-accounts)), so there is no window in which
   to cancel one. In place of a window, neither key works alone. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)):
   - the owner submitting its own batch reverts `NoPermission(owner)` ([3g](https://sepolia.basescan.org/tx/0xbe664bb73b827a1af64c8f3f52eb5b89e829d6422a74a76ff1dfdabcc0b17347));
   - the broadcaster signing for itself reverts `SignerNotAuthorized` ([3h-1](https://sepolia.basescan.org/tx/0xcd43a838acd2ed59885a5edd23aafccac1ec64e46a97cbb2067d0255d18cb47d)),
     and forging or leaving out the owner's signature reverts `InvalidSignature` or
     `InvalidSignatureLength`;
   - the guardian reverts `NoPermission(guardian)` ([3i-1](https://sepolia.basescan.org/tx/0x393390529afb5171255cbc55429a4c8b42b3f219aaa7081da3cedbfd3b402fc1)).

   So the Vault's broadcaster must be a **separate key, on a second device or held by a
   second person**.
4. `executeGuardConfigBatch` and `executeRoleConfigBatch` are callable **only by the account
   itself** (`_validateExecuteBySelf`), from the approved path. A direct call reverts
   `OnlyCallableByContract` ([proven on-chain, 3d-14](https://sepolia.basescan.org/tx/0x4e64610c12aa2dada431e501f4dfd86de0b0e2d56ce55e6bc9dc3a07889b868f)).

### 4.3 Data flow — one scan (no wallet, free)

```
address ──▶ reader ──▶ author ──▶ rulebook (proposal)
                                   ├─ payees:   addresses paid ≥2 times, with counts and last-seen
                                   ├─ targets:  contracts actually called, per selector
                                   ├─ risks:    stale/unlimited approvals, dormant spenders
                                   ├─ hazards:  look-alike pairs already present in the history
                                   └─ shape:    suggested Vault/Spend split, time lock, advisory size flags
```

Nothing is written. The history is read from **Base mainnet**. This is the judge-runnable artefact and the public
landing surface.

### 4.4 Data flow — provisioning

```
owner wallet ──cloneBlox(initialOwner=self, broadcaster, recovery, 86400)──▶ Vault
owner wallet ──cloneBlox(initialOwner=self, broadcaster, recovery, 86400)──▶ Spend
owner signs ─▶ broadcaster ──guardConfigBatchRequestAndApprove──▶ REGISTER_FUNCTION(niyamPay)
                                                                   + ADD_TARGET_TO_WHITELIST(niyamPay, payee) …
owner signs ─▶ broadcaster ──roleConfigBatchRequestAndApprove──▶ grants on niyamPay only
read back ──getActiveRolePermissions──▶ no role holds native transfer / transfer / transferFrom / approve
```

Both mints are self-owner by necessity ([§3.3](#33-the-mint-and-the-time-lock-bounds)). The
Spend account's time lock exists but is unused on its fast path. Both batches take effect
immediately. The read-back is a hard gate: if any role holds a forbidden selector, the UI
does not show the account as protected.

### 4.5 Data flow — one refusal

```
owner signs a niyamPay payment (value attached) to a look-alike address; broadcaster submits
   └─▶ account checks functionTargetWhitelist[niyamPay]          (EngineBlox.sol:1471-1502)
         └─▶ target absent ──▶ revert TargetNotWhitelisted(lookalike, niyamPay)   ← the demo
```

No record is created, and the whole transaction reverts. **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): [3b](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513).

---

## §5 The author (policy generation)

The author is **deterministic** in this submission: every rule comes from computed evidence (counts,
dates, values), fixed thresholds and look-alike detection, and every rationale is template text built
from those numbers. No model is used, and the scan page says so in one line.

### 5.1 The `Rule` type

Every proposed rule carries its evidence, so the review screen can justify itself:

```ts
type Rule = {
  kind: 'payee' | 'target' | 'cap' | 'timelock' | 'role' | 'revoke';  // 'cap' is advisory: shown at review, never encoded
  subject: Address;            // recipient, contract, or role holder
  selector?: Hex;              // for target rules
  evidence: {
    occurrences: number;       // how many times seen in history
    firstSeen: number;         // unix
    lastSeen: number;
    totalValue?: string;       // integer, base units
    sampleTxs: Hex[];          // at most 3, for the UI to link
  };
  confidence: 'strong' | 'weak';
  rationale: string;           // one sentence, template text from the evidence (no model)
};
```

A `weak` rule is never auto-included; it is listed separately and requires an explicit tick.

### 5.2 The catalogue

| Rule | Trigger | Why it is defensible |
| --- | --- | --- |
| **Payee** | an EOA received ≥2 outbound ETH transfers | repetition is the only evidence of legitimacy available from the chain. Encoded as `ADD_TARGET_TO_WHITELIST(niyamPay, payee)`. **EOAs only**: a contract payee receives 4 bytes of calldata and may be recorded `FAILED` ([§9](#9-failure-modes)) |
| **Target** | a contract was called successfully ≥1 time, grouped per selector | the target whitelist is per `executionSelector` |
| **Hazard: look-alike** | two addresses in the history share a prefix/suffix of ≥4 hex characters and differ elsewhere; **high** severity when the shared leading + trailing characters total ≥7 | this is the address-poisoning pattern from [§1.2](#12-the-concrete-failure-this-design-is-a-response-to). A pair is never both proposed: the genuine payee stays, a planted look-alike is never proposed |
| **Revoke: stale approval** | an approval exists, unused for >180 days | the dormant-spender class; proposed for revocation, not silently removed |
| **Revoke: unlimited approval** | allowance is `type(uint256).max` | stated as exposure in dollars where a price is available |
| **Cap (advisory)** | the 90th percentile of historic outbound transfer size | **not enforced on-chain**, because the protocol has no amount cap. The review screen shows it as advisory, and the Spend balance is the hard limit. A flag set below normal behaviour is a flag the user learns to ignore |
| **Shape** | balance split between Vault and Spend | proposal only; the user moves their own funds |

### 5.3 What the author must never do

- Never include a `weak` rule silently.
- Never propose an advisory cap below the user's own 90th percentile outbound size, and never
  call it a limit to the user.
- Never grant any role `NATIVE_TRANSFER_SELECTOR`, `transfer`, `transferFrom` or `approve`.
  **Invariant, tested.**
- Never add a payee seen exactly once.
- Never propose a gate (gates are permanent — [§3.5](#35-their-disclosed-limitations-which-we-design-around-rather-than-hide)).
- Never propose itself, any Niyam-controlled address, or any address not present in the
  subject's own history, as payee, target, broadcaster or recovery. **Invariant, tested.**

---

## §6 The watcher (designed, not built)

> **Designed, not built (cut for time).** Nothing below runs in this submission. Review-before-settle
> is met instead by the Vault's time-lock path (every Vault payment waits one day and the owner can
> cancel it) plus the review screen's full decoded diff of every batch before signing.

The design: for each pending request on either account, the watcher would emit

```ts
type Verdict = {
  txId: string;
  decision: 'consistent' | 'unusual' | 'hazard';
  reasons: string[];           // plain sentences, e.g. "recipient differs from 0xabc…1234 by two characters"
  recommend: 'release' | 'cancel';
};
```

Rules of the design: a `hazard` always recommends `cancel`; the Vault's time lock is what makes the
recommendation actionable, and only for **payments**, since config batches are never pending; a
payment above the advisory size figure is `unusual` and never blocked; the verdict is advisory and
recorded next to the on-chain `TxRecord` id, never in place of it; the watcher cannot cancel.

---

## §7 User flows

### 7.1 The curious visitor (no wallet)

Paste any address → the rulebook it would write from its **Base mainnet** history, with counts,
dates and look-alike pairs. No connection, no signature, no deployment.

### 7.2 Provisioning

Connect → review the diff → mint Vault → mint Spend → sign the guard and role config
batches → the user's broadcaster submits them (for the Vault, from a second device or by a
second person) → read back the permissions → nominate a guardian for `RECOVERY_ROLE` → move
funds in (the user's own transfers).

### 7.3 Everyday payment

Pay ETH from Spend to a listed payee through `niyamPay()` on the signed path. There is no
wait. The payment is bounded by the target whitelist and by the Spend balance. There is no
on-chain cap: a payment above the advisory size figure still executes. (The watcher verdict on it
was designed, not built: cut for time.) **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): [3a](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21).

### 7.4 The attack

An owner signs a native-ETH payment through `niyamPay()` to a poisoned look-alike. The
account reverts `TargetNotWhitelisted(lookalike, niyamPay)`, naming the poisoned address.
Nothing is lost. The scan had already listed the pair as a hazard at setup, and the review screen
shows both addresses in full with the differing characters highlighted. (A watcher flag on the
pending request was designed, not built: cut for time.) **Proven on-chain** (Base Sepolia, 2026-12-04, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)): [3b](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513). A *token* transfer to a look-alike is **not**
stopped on-chain, because ERC-20 is outside this build.

### 7.5 The judge

1. Open the live link, paste any address — including their own — and read a rulebook built
   from real chain data, with no wallet and nothing deployed.
2. Open the README's judge table: the two account addresses on **Base Sepolia**, each with an
   explorer link, the batch txs, the allowed tx, the **reverted** txs and the two clocks.
3. Watch the 2–4 minute video: allowed → rejected (`TargetNotWhitelisted(lookalike, niyamPay)`)
   → guardian rejected, then guardian recovery.
4. Optionally run `pnpm proof`, which reproduces [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532) on a fresh account.
5. Read `FEEDBACK.md`, which contains findings from actually building on the stack
   ([§12.2](#122-feedbackmd-seeded-with-real-findings)).

---

## §8 Invariants

1. Niyam holds no key, no `BROADCASTER` role and no funds, on any network, at any time.
2. No proposed rule names an address absent from the subject's own history.
3. No rule is included in a batch without `evidence.occurrences ≥ 2`, unless the user ticks
   it explicitly.
4. The review screen renders 100% of the encoded batch. If the UI cannot explain a call, the
   batch is not offered.
5. Every number shown in dollars carries a price source and a timestamp.
6. Every claim in the README maps to a transaction hash or a file in the repo.
7. The Vault's `timeLockPeriodSec` is never below 86,400.
8. Niyam never proposes a gate.
9. No role on either account holds `NATIVE_TRANSFER_SELECTOR`, `transfer`, `transferFrom` or
   `approve`. This is checked by reading permissions back after every config batch.
10. The Vault's broadcaster is a different key from its owner, and the UI asks for it to be on
    a different device or with a different person.

---

## §9 Failure modes

| Failure | Consequence | Mitigation |
| --- | --- | --- |
| Author omits a legitimate payee | the user cannot pay someone | adding a payee is a two-key config batch (owner signs, broadcaster submits). It takes effect immediately and never costs the money. Said out loud in the UI and the README. |
| Author includes a poisoned address that is already in the history | the boundary admits an attacker's address | look-alike detection runs **before** payee inclusion; any address in a look-alike pair is downgraded to `weak` and must be ticked |
| A rationale reads more confident than the evidence | user approves a bad rule | evidence counts are computed and shown beside the sentence; the sentence is template text built from them (no model is used) |
| RPC returns a partial history | an under-complete rulebook | the reader records block ranges covered and the UI states coverage; a gap blocks batch generation rather than producing a silent partial policy |
| Owner key compromised | **with that key alone**, the attacker can neither change the rules nor move Vault funds: a config batch also needs the broadcaster's submission (single-key attempts revert, §4.2), and a Vault payment waits ≥1 day. **With the broadcaster key as well**, they can whitelist themselves immediately, because rule changes are not time-locked | the Vault's broadcaster is a separate key, on a second device or held by a second person. Vault payments still wait, so the owner or the guardian can cancel. The Spend balance is the deliberate loss ceiling on the fast path |
| Payment to a contract payee | the inner call fails, and the record is `FAILED` inside a transaction that **succeeds** (proven on-chain, findings §7 step 3f-2) | payees are EOAs in this build. The UI reads the record's status from the event, never from the receipt, and never presents `FAILED` as a refusal |
| Leaked meta-tx signature | bearer instrument until expiry — the sponsor's "no global signature revocation" | short deadlines; disclosed in the threat model |
| Guardian turns hostile | can request ownership transfer | ownership transfer is itself time-locked and the owner can cancel; the guardian can never spend |

---

## §10 Threat model

**What an attacker cannot do:**
- move native ETH to an address outside the `niyamPay` whitelist (17 bypass paths tried, all
  revert: [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532));
- call a contract outside the per-selector target whitelist;
- approve a Vault payment before `releaseTime`;
- change the rules with **one** key — the owner, the broadcaster or the guardian alone (§4.2);
- empty a protected role;
- have Niyam sign anything.

**What an attacker can do:**
- anything within the rulebook;
- **with the owner key and the broadcaster key together, change the rules immediately**:
  whitelist themselves and grant themselves the signed path, because config batches have no
  time-delay path (FEEDBACK item 7);
- send ERC-20 tokens anywhere, if a token selector were ever granted (Niyam grants none);
- replay a leaked meta-tx signature until its deadline;
- drain the Spend float.

**The defence against a compromised owner key is a second key, not a delay.** The Vault's
`BROADCASTER` is a separate key, on a second device or held by a second person, so changing
the rules needs two keys. This is Niyam's answer to the "Multi-actor Accounts" direction
([§14.3](#143-the-scorecard)). The two-key attack was not run on-chain; findings §7 lists it
as not run, by design.

**What is deliberately trusted:** the Bloxchain contracts (Nethermind NM_0828, core scope
only), the RPC endpoint for history reads, and the user's own review of the diff.

---

## §11 Test plan

1. **Author, over recorded fixtures** — three real mainnet/Base histories pinned as JSON:
   assert payee/target sets, look-alike detection, and that no rule names an out-of-history
   address.
2. **Adversarial fixtures** — a history containing a known poisoning pair; assert the
   look-alike is `weak` and excluded by default.
3. **Encoder round-trip** — encode a rulebook, decode the calldata, assert the decoded batch
   equals what the review screen rendered. This is invariant 4 and it is the test that keeps
   the UI honest.
4. **Live, on Base Sepolia**: `pnpm proof` (`scripts/onchain-proof.ts`). It:
   - mints an account, registers `niyamPay()`, whitelists one payee and grants only `niyamPay`;
   - asserts that no role holds native transfer, `transfer`, `transferFrom` or `approve`;
   - pays the payee, then **asserts that the look-alike reverts
     `TargetNotWhitelisted(lookalike, niyamPay)`**;
   - asserts that every bypass path reverts and that no single key can change the whitelist.

   **Done 2026-12-04: 37 steps, 0 failures** ([ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)). The Vault shape
   (time-delay grants, read back as bitmap 7) and the guardian recovery *request* are in the
   provisioning run (`pnpm provision`, §8 of the findings). Not run: an early approval that must
   revert `BeforeReleaseTime` (`pnpm demo beat3b` refuses before release rather than sending one).
5. **Page render** — `apps/web/test/scan-page.test.tsx` renders the scan result,
   review screen and provisioning flow from every fixture and asserts
   no `undefined`, `NaN`, `null` or empty field, template rationales, and the one honest note.
6. **Freshness gate** — a script that re-checks every §3 fact (bytecode present, package
   versions, factory address) and fails the build if any has drifted. Run it before the video.

---

## §12 What was built, and what was cut

Built from 2026-12-04; submission closes **Sun 6 Dec 2026, 22:30 IST**. The original six-day plan
did not fit the real deadline, so this section records what exists, not what was planned.

| Built | Evidence |
| --- | --- |
| `reader`: full history from an Alchemy free-tier key (paced, receipt-derived approvals, gap detection that blocks a partial rulebook) | `packages/reader`, tests |
| `author`: deterministic rulebook (payees, targets, risks, revokes, look-alike hazards with planted / paid-both / unclear verdicts, advisory size figure) | `packages/author`, four recorded fixtures |
| No-wallet scan page over Base mainnet history | `apps/web`, `/api/scan`, page-render test |
| `encoder` + review screen: per-account batches (Vault payees-only with time-delay grants; Spend with ticked targets only), 100% decoded diff, round-trip test | `packages/encoder`, `apps/web/test/review-roundtrip.test.tsx` |
| On-chain enforcement proof, 37 steps | `pnpm proof`, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532) |
| Provisioning: Vault + Spend minted from the owner's wallet, batches applied by their own broadcasters, read-back, allowed payment, two clocks started; gas measured on a fully ticked batch | `pnpm provision`, [ENFORCEMENT_FINDINGS §8](docs/ENFORCEMENT_FINDINGS.md#8-provisioning-rehearsal-base-sepolia-84532) |
| Web provisioning flow (browser wallet signs; broadcaster submits a signed package with `pnpm submit-signed`) | `apps/web/app/provision-flow.tsx`; clicked through with a MetaMask owner, [ENFORCEMENT_FINDINGS §9](docs/ENFORCEMENT_FINDINGS.md#9-browser-provisioning-run-base-sepolia-84532) |
| Camera beats and GO/NO-GO preflight | `pnpm demo`, [docs/RECORDING_RUNBOOK.md](docs/RECORDING_RUNBOOK.md) |
| Freshness gate | `pnpm freshness` |

**Cut for time:**

- the **watcher** and the pending queue with verdicts ([§6](#6-the-watcher-designed-not-built));
- **model phrasing** of rationales and counterparty labels (cut: rationales are template text, no model is used);
- any **Base mainnet** deployment (accounts live on Base Sepolia only);
- the two-account **dashboard** beyond the provisioning flow;
- maintenance proposals (promote a payee, retire a dormant approval);
- dollar pricing of exposure;
- a `BeforeReleaseTime` early-approval transaction on-chain.

### 12.1 The qualification checklist, lifted verbatim from the prize

- [x] Built with the **latest public** `@bloxchain/contracts` and `@bloxchain/sdk` using the
      **current official deployment addresses** → pin 2.0.0 / 2.0.2 and the catalog in §3.1.
- [x] Deployed on an officially supported network with **at least one governed Account** →
      two, on Base Sepolia (84532).
- [x] Public GitHub repo with **setup, architecture, and explorer/tx links** (push pending).
- [ ] **2–4 minute** demo video showing **both an allowed and a rejected action enforced
      on-chain**.
- [x] Root-level **`FEEDBACK.md`**.
- [ ] **Bloxchain Builder Feedback Form** completed with the repo URL and the link to that
      file — `https://forms.gle/DKkTisEkeEeh7nay7`.
- [ ] Form completion **noted in the submission write-up**.

### 12.2 `FEEDBACK.md`, seeded with real findings

Four items already exist from building the fact base in §3, and they are the kind of thing
only a team that actually used the stack would have:

1. **The 1–90 day time-lock bound is the single most design-forcing constraint** and it is
   not visible until you read `getting-started.md`. It belongs in the first paragraph of the
   docs, because it determines whether an application needs one account or two.
2. **"Signed paths skip the time lock" reads as a caveat but is actually a feature** — it is
   what makes a fast-path account possible. Framing it as an architecture pattern, with the
   two-account example, would convert a disclosed weakness into a recommended design.
3. **`functionTargetWhitelist` being deny-by-default with no fallback is the strongest
   security property in the protocol** and is buried in `TECHNICAL_OVERVIEW.md`. It deserves
   to be a headline, with its one exception, `NATIVE_TRANSFER_SELECTOR`, stated beside it.
4. **The ~16.16M gas, EOA-only mint** should be stated next to the networks table, since it
   effectively rules mainnet out for consumer onboarding and silently makes the choice of
   chain for the developer.

The live file now goes well beyond these four: ERC-20 and native recipients, config batches
with no delay, hooks, attached payments and the SDK `ROLES` bug. See
[`FEEDBACK.md`](FEEDBACK.md). Each item is dated with the day it was found.

---

## §13 Open items and known limits

1. **The §3.7 figures are third-party.** Checked 2026-12-06 against Decrypt (357450) and Cointelegraph. Scam Sniffer primary report not located. If a newer month exists, use it.
2. **Niyam's novelty is authorship, not the primitive.** Safe is shipping recipient
   allowlists concurrently. The README must say so in the top third, or a judge will find it
   and the omission will cost more than the fact.
3. **One judge.** The protocol is ~98% one author's work. Taste risk is concentrated and
   undiversifiable; the mitigation is to speak his vocabulary exactly and make the demo
   explorable.
4. **Adoption friction is unaddressed.** Funds must be moved into a new account. Framed as
   the sponsor frames it — a Vault for the money you cannot afford to lose — not as a wallet
   replacement.
5. **Owner must be an EOA-style ECDSA signer** (no ERC-1271 on the owner meta-tx path).
6. **No income.** [§14.2](#142-why-there-is-no-revenue-leg).
7. **Look-alike detection is a heuristic** with both error directions, tuned on four recorded
   fixtures. Its error rate has not been measured beyond them ([§3.8](#38-our-own-measurement-address-poisoning-on-base) measures how common
   the pattern is, not how often the detector is wrong).
8. **Not audited.** The Nethermind audit covers the sponsor's core framework, not Niyam's
   policy logic.
9. **Native ETH only. ERC-20 recipient enforcement is not provided.** The guard never reads
   calldata. The sponsor says recipient allowlists are *"not part of the guard today"*, and
   native-transfer recipient whitelisting was removed after v1.0.0
   ([§2.9](#29-what-is-explicitly-not-claimed)). The README says so in its top third.
10. **Rule changes are not time-locked.** Whitelist and role changes take effect immediately
    with the owner's signature and the broadcaster's submission. The defence is a separate
    broadcaster, not a delay ([§10](#10-threat-model)).
11. **No on-chain cap.** The size figure is advisory, shown at review; the Spend balance is the
    only hard limit.
12. **Payees are EOAs.** A contract payee, or an EIP-7702-delegated EOA, with no matching
    function or fallback produces a `FAILED` record in a transaction that succeeds
    ([proven on-chain](https://sepolia.basescan.org/tx/0x045d7724346a73b59420e41a6b4b8ce0635e819e07fd0813426854498015a205)).
13. **The payment route is a pattern, not a protocol feature.** `niyamPay()` is a
    pseudo-selector that re-imposes a destination list where the sponsor chose to leave native
    transfers open. It uses only documented features, and we present it as our own pattern.
14. **Deployed on Base Sepolia only.** The same official contracts and bytecode run on Base, but
    no Niyam account exists there. The scan reads Base mainnet history; the accounts are on
    Base Sepolia.
15. **No watcher, no model.** Both were cut for time ([§12](#12-what-was-built-and-what-was-cut)).

---

## §14 Positioning

### 14.1 The one-paragraph version

Every serious account control — a recipient allowlist, a cooling-off period, a second key —
already exists, free, in products people already use. Almost nobody switches them on, because
switching them on means reconstructing your own financial history by hand in a settings tab.
Niyam **reads your history and proposes a rulebook; the account
enforces it.** It computes the addresses you actually pay, the contracts you actually call, the
approvals you forgot and the look-alike pairs already sitting in your history, and hands it to
you as a reviewable diff. You mint two governed Bloxchain accounts, a time-locked Vault with a
guardian and a fast Spend account with a float. Niyam can propose; it can never move your money.
A native-ETH payment from a Niyam account to an address outside your rulebook does not get a
warning — it reverts on-chain with `TargetNotWhitelisted`, even with a valid owner signature.
Tokens are not covered: the Bloxchain guard does not enforce ERC-20 recipients.

### 14.2 Why there is no revenue leg

The prize's qualification requirements and all four of its listed directions mention
revenue, users and business model **nowhere**; every criterion is about authority structure
and the on-chain allowed/rejected demonstration. Manufacturing an income story would consume
days of a three-day build and score zero — and the cheapest way to fake one is to let Niyam
act with its own key, which is the single pattern the sponsor's documentation tells builders
not to design. Niyam prevents loss. The honest number at setup is exposure removed, in
dollars, from the user's own chain data.

### 14.3 The scorecard

**Who holds what.** Five actors, four keys. Proofs are the steps of
[ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532).

| Actor | Who | Holds | Cannot (proof) |
| --- | --- | --- | --- |
| **Owner** | human | `OWNER_ROLE`; signs | submit a rule change alone (3g) |
| **Vault broadcaster** | **human**, on a second device or a second person | `BROADCASTER_ROLE` on the Vault; submits Vault actions | sign for the owner (3h-1, 3h-2, 3h-3) |
| **Spend broadcaster** | an **automated broadcaster run by the user**, on their own machine with their own key (`scripts/demo.ts` is one) | `BROADCASTER_ROLE` on Spend; submits owner-signed routine payments | sign, or change rules (3h-1, 3h-2, 3h-3). Spend has no review step for it to skip |
| **Guardian** | human | `RECOVERY_ROLE` | spend (3e-1, 3e-2); change rules (3i-1, 3i-2) |
| **Niyam** (rulebook author) | software | **nothing**: no key, no role, no funds | anything on-chain; Niyam never runs a relayer or holds a broadcaster key (§8 invariant 1) |

The Vault broadcaster stays human, per the sponsor's guidance against an agent holding the Broadcaster role to skip
review (§2.1). Only Spend, which has no review step, is relayed automatically, and by the user's own process.

| Prize direction | How Niyam meets it | Evidence |
| --- | --- | --- |
| **Multi-actor Accounts** — split permissions so no single key holds unchecked control | Rule changes are not time-locked, so the protection against a compromised owner key is a **second key**: the Vault's `BROADCASTER` is on a separate device or with a separate person, and changing the rules needs both. The **guardian on `RECOVERY_ROLE`** cannot spend. `EngineBlox` dual-permission means one role cannot sign and execute the same operation (§3.4) | proofs 3g, 3h-1…3, 3i-1…2, 3e-1…2 (§4.2, [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)) |
| **Coordinated Account fleets** | **Two** governed accounts with one owner, different policies and a declared relationship, forced by the 1-day time-lock floor (§2.3) | README judge table rows 1–4 |
| **Review-before-settle flows** — *reviewed, approved, or cancelled* | **Reviewed:** the review screen's full decoded diff of every batch before it is signed (invariant 4), and every Vault payment waits one day. **Approved:** clock 1, by the owner after releaseTime (`pnpm demo beat3b`). **Cancelled:** a new Vault request cancelled by the owner before release (`pnpm demo cancel`; `cancelTimeLockExecution` needs `EXECUTE_TIME_DELAY_CANCEL` on both the handler and `niyamPay`, which the Vault's OWNER holds, read back on-chain). Rule changes do not wait; they need two keys instead | README rows 8 and 10, [ENFORCEMENT_FINDINGS §7.8](docs/ENFORCEMENT_FINDINGS.md#78-cancelled-a-time-locked-vault-request-provisioned-vault) |
| **Composable stacks** | **Not covered** beyond optional contract targets (Spend can whitelist contract calls per function from the user's history, only if ticked). No Account extension, module or hook is composed; we do not claim this direction | — |

| House rule | Where it is honoured |
| --- | --- |
| Pick the wound the judges already carry | §1.2, and the sponsor's own "a valid signature isn't the whole decision" |
| Build to the published criteria | §12.1, lifted verbatim |
| Provable beats impressive; runnable by the judge | §7.1 — a free, no-wallet scan of the judge's own address |
| The refusal is the product | §2.5 — a named on-chain revert, proven on Base Sepolia |
| State a limitation out loud | §1.4, §2.9, §13 |
| Surface before depth | §12: the scan page and the judge table came first |
| Name is the mechanism | नियम — the rule |
