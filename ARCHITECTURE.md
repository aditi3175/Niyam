# Niyam — Architecture

> **नियम** *niyam* — the rule. One word, two syllables, a real noun with a concrete
> institutional meaning: not a metaphor for the mechanism, the mechanism itself.

**Build:** ETHGlobal Agentic Markets, 3–10 December 2026.
**Target:** ParticleCS — *Best Governed Agentic App with Bloxchain Protocol*, $1,750
(1st $1,000 / 2nd $500 / 3rd $250).
**Entrant:** Aditi, solo. Madhav's entry (Fallow, Hedera) is independent of this one — no
shared code, contracts or thesis.
**Status of this file:** written 2026-12-04, before any code. Every number carries its
provenance. Measurements are dated because they decay.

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
   refusal is the product; the agent never holds a key; a claim with no runnable proof is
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
  [§2.3](#23-why-there-have-to-be-two-accounts) and the agent that stands watch.
- **Not a wallet.** It provisions and governs accounts; it does not replace your signer.
- **Not custody.** Niyam never holds a key, never holds the `BROADCASTER` role and never
  holds funds. The sponsor's parallel line: *"The Platform never holds a key and never
  custodies assets."*
- **Not a rescue service.** There is no gas race and no front-running. If a transaction is
  outside the rulebook it reverts; if it is inside, it executes. No third party competes
  for your money.
- **Not income.** Niyam prevents loss. It does not earn. See
  [§14.2](#142-why-there-is-no-revenue-leg).

---

## §2 Why this mechanism is correct

### 2.1 The one invariant

> **Niyam can propose and it can refuse. It can never move value.**

Concretely: the agent holds no key that the account honours for execution. It may *author*
a policy (which the owner approves), and it may *judge* a pending request (which the owner
or the guardian acts on). Every state change is signed by a human-held role.

This is not our invention — it is the sponsor's documented instruction, and most entries
will break it:

> *"A person broadcasts. **Do not design a flow in which an agent holds the Broadcaster
> role in order to skip the review step.**"*
> *"An agent cannot widen its own access."*

Niyam is designed so that even a fully compromised Niyam backend cannot take a user's
money. The worst it can do is propose a bad rulebook, which the owner sees in full before
approving, and which lands through the governed path anyway.

### 2.2 The agent's job is authorship, because authorship is the unoccupied half

Split the problem in two:

| Half | State of the art |
| --- | --- |
| **Enforcement** — the account refuses what is outside the rules | Solved. Bloxchain, Safe guards, exchange whitelists. |
| **Authorship** — deciding what the rules should be | **Nobody does this.** Blank screen. |

Niyam puts the agent on the unoccupied half. That has three consequences the design
depends on:

1. It is the only half where an LLM is genuinely load-bearing — reading a messy history
   and proposing a defensible rule set is a judgment task, not an arithmetic one.
2. It keeps the agent away from execution, satisfying [§2.1](#21-the-one-invariant).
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
| Recipients | allowlist only | allowlist only |
| Targets | narrow per-selector whitelist | wider whitelist, small caps |
| Guardian | yes — a second person on `RECOVERY_ROLE` | no |
| Holds | the bulk | a float |

The sponsor discloses as a limitation that *"signed paths skip the time lock"*. In a
one-account design that is a hole you must apologise for. Here it is **the reason the
architecture has two accounts** — the fast path is deliberately the one with the small
balance and the tight target whitelist. This is also, honestly, what satisfies their
**"coordinated Account fleets"** direction: two accounts with different policies and a
declared relationship between them, not one account with a label.

### 2.4 Why the refusal is enforceable rather than advisory

Three verified properties of the protocol carry the weight
([§3.4](#34-how-enforcement-actually-works)):

1. **`functionTargetWhitelist[executionSelector]` is deny-by-default.** An empty whitelist
   permits *no* targets, with no fallback. The boundary is a positive list, not a blocklist
   that an attacker can step around.
2. **Permission is checked for both the handler selector and the execution selector.** One
   role cannot both sign and execute the same logical operation unless explicitly granted
   both — the sponsor's "shared control without a shared key", enforced in `EngineBlox`.
3. **Protected roles cannot be emptied.** `OWNER`, `BROADCASTER` and `RECOVERY` cannot be
   removed or left with zero wallets, so there is no configuration that bricks the account
   into an unrecoverable state.

### 2.5 The demo is a refusal, and the refusal has a name

The prize requires *"a 2–4 minute demo video showing both an allowed and a rejected action
enforced on-chain."* Niyam's rejected action reverts with a **named error from the
sponsor's own contract**: `TargetNotWhitelisted`. Not a UI message, not a simulation — an
on-chain revert with an explorer link.

Three beats, in this order ([§7.5](#75-the-judge)):

1. Pay a known payee from Spend → **allowed**, tx link.
2. Pay a one-character look-alike of an address drawn from the same history →
   **reverts `TargetNotWhitelisted`**, with a valid signature from the legitimate owner.
3. The guardian attempts to spend from Vault → **rejected** (`NoPermission`); the guardian
   then performs a recovery → **allowed**, time-locked.

### 2.6 Why Niyam is an agent and not a settings page

Because the policy is not a one-time artefact. Three jobs recur:

- **Authorship** on day one, from history.
- **Judgment** on each outgoing request: is this recipient new? is it a near-duplicate of
  something in your history? is this contract one you have used? is the size out of line?
  The verdict is attached to the pending record so the owner reads a reason, not a hash.
- **Maintenance**: a payee you now use twice a week should be promoted; an approval that
  has been dormant for a year should be proposed for removal.

All three are proposals. None is an execution.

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
- **Not** that Niyam prevents all theft. It prevents value leaving to a destination that is
  not on the list, and it imposes a wait on the Vault path. A signed transaction to an
  address that *is* on the list executes. A compromised owner key can, over a day, change
  the rules.
- **Not** that the authored policy is correct. It is a proposal from a heuristic plus a
  model, reviewed by the owner before it becomes policy, and wrong in both directions
  sometimes ([§9](#9-failure-modes)).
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
identical non-empty bytecode on all three:

| Contract | Bytecode |
| --- | --- |
| `BasicFactory` | 1,919 bytes |
| `BasicAccount` | 21,053 bytes |
| `EngineBlox` | 24,516 bytes |

**Declared official networks** (16): mainnet 1, base 8453, arbitrum 42161, optimism 10,
polygon 137, bsc 56, avalanche 43114, monad 143, arc 5042, robinhood 4663; and testnets
sepolia 11155111, base-sepolia 84532, optimism-sepolia 11155420, arbitrum-sepolia 421614,
arc-testnet 5042002, robinhood-testnet 46630.

**Niyam deploys on Base Sepolia for the build and Base for the demo.** Reason in
[§3.3](#33-the-mint-and-the-time-lock-bounds): the mint costs ~16.16M gas, so mainnet is
indefensible for a demo, and Base is both official and cheap.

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
  for that selector. No fallback."**
- **Guard config actions:** `ADD_TARGET_TO_WHITELIST`, `REMOVE_TARGET_FROM_WHITELIST`,
  `REGISTER_FUNCTION`, `UNREGISTER_FUNCTION`. **This batch is how Niyam's authored rulebook
  becomes on-chain policy.**
- **Roles:** `OWNER_ROLE`, `BROADCASTER_ROLE`, `RECOVERY_ROLE` (keccak256 of those names),
  plus runtime RBAC roles. Protected roles cannot be removed or left with zero wallets.
- **Dual permission on meta-transactions:** `EngineBlox` verifies permission for **both**
  the `handlerSelector` and the `executionSelector` for the signer's action, so one role
  cannot both sign and execute the same logical operation unless explicitly granted both.
- **Time-delay lifecycle:** *request* (status `PENDING`, `releaseTime = block.timestamp +
  timeLockPeriodSec`) → *approve* after `releaseTime` (status `EXECUTING`, then the
  low-level call). Approving early reverts (`BeforeReleaseTime`).
- **Statuses:** `PENDING`, `EXECUTING`, `COMPLETED`, `FAILED`, `CANCELLED`.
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
| Deploy is **~16.16M gas, EOA-only** | Base / Base Sepolia only; the figure goes in the README so a judge is not surprised. |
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
| ~$62M lost to address poisoning by two victims, Dec 2025 – Jan 2026 | Scam Sniffer, via trade press | **Re-verify against Scam Sniffer's own report** |
| $50M single victim (Dec), $12.25M single victim (Jan, copied a look-alike from their own history) | same | same |
| $6.27M across 4,741 victims in Jan 2026, +207% MoM, signature/approval phishing | same | same |

These are the only load-bearing numbers in the pitch that are **not** ours. They must be
checked against the primary source before the video is recorded, and attributed on screen.
A newer month's figures would be better still.

---

## §4 System architecture

### 4.1 Components

| Component | Responsibility | Holds a key? |
| --- | --- | --- |
| `reader` | pulls the subject address's full history: transfers, token transfers, approvals, contract calls, counterparties | no |
| `author` | turns that history into a proposed rulebook: payees, targets, caps, time-lock, guardian slot | no |
| `encoder` | renders the rulebook as a **guard config batch** plus role config, using `@bloxchain/sdk` encoders | no |
| `watcher` | for each pending/outgoing request, produces a verdict and a reason; flags look-alikes, new recipients, unused targets, size outliers | no |
| `web` | the scan page (no wallet), the review screen, the two-account dashboard, the pending queue with verdicts | no |
| user's wallet | mints both accounts, approves the rulebook, broadcasts, cancels | **yes — the only one** |
| guardian's wallet | `RECOVERY_ROLE` on the Vault | **yes** |

There is no Niyam key, no relayer we operate and no `BROADCASTER` we control. If the
sponsor's "bring your own broadcaster" helper is used, it is the user's own second wallet,
and that is stated in the README.

### 4.2 The separation that makes an authored policy safe

The dangerous moment in this product is not execution — it is **authorship**. A malicious
rulebook could add the attacker as a payee.

Four things make that safe, and all four are the protocol's, not ours:

1. The rulebook lands as a **guard config batch** that the **owner** requests and approves.
   Niyam cannot submit it.
2. The review screen renders the batch **as a diff in plain language** — every address
   being added, every selector, every target, every gate — before the owner signs.
3. Config changes on the Vault go through the **governed path**, so a rulebook change is
   visible and cancellable for the duration of the time lock.
4. `executeGuardConfigBatch` is callable **only by the account itself**
   (`_validateExecuteBySelf`), from the approved path.

### 4.3 Data flow — one scan (no wallet, free)

```
address ──▶ reader ──▶ author ──▶ rulebook (proposal)
                                   ├─ payees:   addresses paid ≥2 times, with counts and last-seen
                                   ├─ targets:  contracts actually called, per selector
                                   ├─ risks:    stale/unlimited approvals, dormant spenders
                                   ├─ hazards:  look-alike pairs already present in the history
                                   └─ shape:    suggested Vault/Spend split, time lock, caps
```

Nothing is written. This is the judge-runnable artefact and the public landing surface.

### 4.4 Data flow — provisioning

```
owner wallet ──cloneBlox(initialOwner=self, broadcaster, recovery, 86400)──▶ Vault
owner wallet ──cloneBlox(initialOwner=self, broadcaster, recovery, 86400)──▶ Spend
owner wallet ──guardConfigBatchRequestAndApprove(rulebook)──▶ executeGuardConfigBatch
```

Both mints are self-owner by necessity ([§3.3](#33-the-mint-and-the-time-lock-bounds)). The
Spend account's time lock exists but is unused on its fast path.

### 4.5 Data flow — one refusal

```
owner signs a transfer to a look-alike address
   └─▶ account checks functionTargetWhitelist[executionSelector]
         └─▶ target absent ──▶ revert TargetNotWhitelisted   ← the demo
```

---

## §5 The author (policy generation)

### 5.1 The `Rule` type

Every proposed rule carries its evidence, so the review screen can justify itself:

```ts
type Rule = {
  kind: 'payee' | 'target' | 'cap' | 'timelock' | 'role' | 'revoke';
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
  rationale: string;           // one sentence, shown verbatim in the review screen
};
```

A `weak` rule is never auto-included; it is listed separately and requires an explicit tick.

### 5.2 The catalogue

| Rule | Trigger | Why it is defensible |
| --- | --- | --- |
| **Payee** | an address received ≥2 outbound transfers | repetition is the only evidence of legitimacy available from the chain |
| **Target** | a contract was called successfully ≥1 time, grouped per selector | the target whitelist is per `executionSelector` |
| **Hazard: look-alike** | two addresses in the history share a prefix/suffix of ≥4 hex characters and differ elsewhere | this is the address-poisoning pattern from [§1.2](#12-the-concrete-failure-this-design-is-a-response-to) |
| **Revoke: stale approval** | an approval exists, unused for >180 days | the dormant-spender class; proposed for revocation, not silently removed |
| **Revoke: unlimited approval** | allowance is `type(uint256).max` | stated as exposure in dollars where a price is available |
| **Cap** | the 90th percentile of historic outbound transfer size | a cap below normal behaviour is a cap the user will disable |
| **Shape** | balance split between Vault and Spend | proposal only; the user moves their own funds |

### 5.3 What the author must never do

- Never include a `weak` rule silently.
- Never propose a cap below the user's own 90th percentile outbound size.
- Never add a payee seen exactly once.
- Never propose a gate (gates are permanent — [§3.5](#35-their-disclosed-limitations-which-we-design-around-rather-than-hide)).
- Never propose itself, any Niyam-controlled address, or any address not present in the
  subject's own history, as payee, target, broadcaster or recovery. **Invariant, tested.**

---

## §6 The watcher (judgment)

For each pending request on either account, the watcher emits:

```ts
type Verdict = {
  txId: string;
  decision: 'consistent' | 'unusual' | 'hazard';
  reasons: string[];           // plain sentences, e.g. "recipient differs from 0xabc…1234 by two characters"
  recommend: 'release' | 'cancel';
};
```

Rules: a `hazard` always recommends `cancel`; the Vault's time lock is what makes the
recommendation actionable; the verdict is advisory and is recorded next to the on-chain
`TxRecord` id, never in place of it. The watcher cannot cancel — only the owner or, within
its permissions, the guardian can.

---

## §7 User flows

### 7.1 The curious visitor (no wallet)

Paste any address → the rulebook it would write, with counts, dates and dollar exposure
where a price is available. No connection, no signature, no deployment.

### 7.2 Provisioning

Connect → review the diff → mint Vault → mint Spend → approve the guard config batch →
nominate a guardian for `RECOVERY_ROLE` → move funds in (the user's own transfers).

### 7.3 Everyday payment

Pay from Spend to a listed payee on the signed path: no wait, bounded by the target
whitelist and the cap.

### 7.4 The attack

An owner signs a transfer to a poisoned look-alike. The account reverts
`TargetNotWhitelisted`. Nothing is lost. The watcher had already flagged the pair at setup
as a hazard, and the UI shows both.

### 7.5 The judge

1. Open the live link, paste any address — including their own — and read a rulebook built
   from real chain data, with no wallet and nothing deployed.
2. Open the README's judge table: the two account addresses on Base, each with an explorer
   link, the guard config batch tx, the allowed tx, and the **reverted** tx.
3. Watch the 2–4 minute video: allowed → rejected (`TargetNotWhitelisted`) → guardian
   rejected, then guardian recovery.
4. Read `FEEDBACK.md`, which contains findings from actually building on the stack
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

---

## §9 Failure modes

| Failure | Consequence | Mitigation |
| --- | --- | --- |
| Author omits a legitimate payee | the user cannot pay someone | adding a payee is a governed request: costs a wait, never the money. Said out loud in the UI and the README. |
| Author includes a poisoned address that is already in the history | the boundary admits an attacker's address | look-alike detection runs **before** payee inclusion; any address in a look-alike pair is downgraded to `weak` and must be ticked |
| Model produces a confident wrong rationale | user approves a bad rule | evidence counts are computed, not generated; the rationale is prose beside the numbers, never instead of them |
| RPC returns a partial history | an under-complete rulebook | the reader records block ranges covered and the UI states coverage; a gap blocks batch generation rather than producing a silent partial policy |
| Owner key compromised | attacker can, over ≥1 day on the Vault, rewrite rules | the guardian sees pending config changes and can act within the window; the Spend float is the deliberate loss ceiling |
| Leaked meta-tx signature | bearer instrument until expiry — the sponsor's "no global signature revocation" | short deadlines; disclosed in the threat model |
| Guardian turns hostile | can request ownership transfer | ownership transfer is itself time-locked and the owner can cancel; the guardian can never spend |

---

## §10 Threat model

**What an attacker cannot do:** move value to an address outside the allowlist; call a
contract outside the per-selector target whitelist; approve a Vault request before
`releaseTime`; empty a protected role; have Niyam sign anything.

**What an attacker can do:** anything within the rulebook; anything with the owner key after
the time lock elapses; replay a leaked meta-tx signature until its deadline; drain the Spend
float.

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
4. **Live, on Base Sepolia** — mint both accounts, apply a batch, execute an allowed
   transfer, attempt a non-whitelisted transfer and **assert the revert is
   `TargetNotWhitelisted`**, attempt early approval and assert `BeforeReleaseTime`, attempt a
   guardian spend and assert `NoPermission`.
5. **Freshness gate** — a script that re-checks every §3 fact (bytecode present, package
   versions, factory address) and fails the build if any has drifted. Run it before the video.

---

## §12 Build order — six days, surface first

Day 0 is 2026-12-04; submission closes 2026-12-10.

| Day | Deliverable | Rule it serves |
| --- | --- | --- |
| **0** | repo public; README with the judge table **as stubs**; `FEEDBACK.md` skeleton; video script written; live URL serving a placeholder scan | the surface is built first, not last |
| **1** | `reader` + `author` over one real history; the no-wallet scan page works end to end | the judge-runnable proof exists on day 1 |
| **2** | `encoder`; the review screen renders a full batch diff; round-trip test green | invariant 4 |
| **3** | mint both accounts on Base Sepolia; apply a batch; allowed transfer lands | first on-chain evidence |
| **4** | the three refusals green and recorded: `TargetNotWhitelisted`, `BeforeReleaseTime`, `NoPermission`; guardian recovery | the demo is the refusal |
| **5** | `watcher` + pending queue with verdicts; redeploy on **Base**; freeze the engine | no new engine work after this point |
| **6** | record the 2–4 minute video; finish `FEEDBACK.md`; submit the Bloxchain Builder Feedback Form and note it in the write-up; final freshness gate | the form is a qualification requirement, not a bonus |

### 12.1 The qualification checklist, lifted verbatim from the prize

- [ ] Built with the **latest public** `@bloxchain/contracts` and `@bloxchain/sdk` using the
      **current official deployment addresses** → pin 2.0.0 / 2.0.2 and the catalog in §3.1.
- [ ] Deployed on an officially supported network with **at least one governed Account** →
      two, on Base.
- [ ] Public GitHub repo with **setup, architecture, and explorer/tx links**.
- [ ] **2–4 minute** demo video showing **both an allowed and a rejected action enforced
      on-chain**.
- [ ] Root-level **`FEEDBACK.md`**.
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
   to be a headline.
4. **The ~16.16M gas, EOA-only mint** should be stated next to the networks table, since it
   effectively rules mainnet out for consumer onboarding and silently makes the choice of
   chain for the developer.

Add to these honestly as the build goes; a feedback file written on day 6 from memory reads
like one written on day 6 from memory.

---

## §13 Open items and known limits

1. **The §3.7 figures are third-party.** Re-verify against Scam Sniffer's primary reports
   before the video. If a newer month exists, use it.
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
7. **Look-alike detection is a heuristic** with both error directions; tuned on fixtures, and
   its false-positive rate is reported in the README rather than hidden.
8. **Not audited.** The Nethermind audit covers the sponsor's core framework, not Niyam's
   policy logic.

---

## §14 Positioning

### 14.1 The one-paragraph version

Every serious account control — a recipient allowlist, a spending cap, a cooling-off period
— already exists, free, in products people already use. Almost nobody switches them on,
because switching them on means reconstructing your own financial history by hand in a
settings tab. Niyam does that work for you: paste an address and an agent reads the whole
history and writes the rulebook — the addresses you actually pay, the contracts you actually
call, the approvals you forgot, the look-alike pairs already sitting in your history — then
hands it to you as a reviewable diff. You mint two governed Bloxchain accounts, a time-locked
Vault with a guardian and a fast Spend account with a float, and from then on the agent
stands watch and judges every outgoing request. It can propose and it can refuse. It can
never move your money. And a payment to an address outside your own rulebook does not get a
warning — it reverts, on-chain, with a valid signature, every time.

### 14.2 Why there is no revenue leg

The prize's qualification requirements and all four of its listed directions mention
revenue, users and business model **nowhere**; every criterion is about authority structure
and the on-chain allowed/rejected demonstration. Manufacturing an income story would consume
days of a six-day build and score zero — and the cheapest way to fake one is to let the agent
act with its own key, which is the single pattern the sponsor's documentation tells builders
not to design. Niyam prevents loss. The honest number at setup is exposure removed, in
dollars, from the user's own chain data.

### 14.3 The scorecard

| Prize direction | How Niyam meets it |
| --- | --- |
| **Multi-actor Accounts** — split permissions so no single key holds unchecked control | Owner, Broadcaster and a **guardian on `RECOVERY_ROLE`**; `EngineBlox` dual-permission means one role cannot sign and execute the same operation (§3.4) |
| **Coordinated Account fleets** | **Two** governed accounts with different policies and a declared relationship, forced by the 1-day time-lock floor (§2.3) |
| **Review-before-settle flows** | The Vault's delayed path, with the watcher's verdict attached to each pending record (§6) |
| **Composable stacks** | Guardrails + an authoring agent + the user's own signer; no extension of the Account contract, which the brief says is optional |

| House rule | Where it is honoured |
| --- | --- |
| Pick the wound the judges already carry | §1.2, and the sponsor's own "a valid signature isn't the whole decision" |
| Build to the published criteria | §12.1, lifted verbatim |
| Provable beats impressive; runnable by the judge | §7.1 — a free, no-wallet scan of the judge's own address |
| The refusal is the product | §2.5 — a named on-chain revert |
| State a limitation out loud | §1.4, §2.9, §13 |
| Surface before depth | §12, day 0 |
| Name is the mechanism | नियम — the rule |
