# Niyam

> **नियम** *niyam* — the rule.

Every serious account control — a recipient allowlist, a spending cap, a cooling-off period — already
exists, free, in products people already use. Almost nobody switches them on, because switching them on
means reconstructing your own financial history by hand in a settings tab. Niyam does that work for you:
paste an address and an agent reads the whole history and writes the rulebook — the addresses you actually
pay, the contracts you actually call, the approvals you forgot, the look-alike pairs already sitting in your
history — then hands it to you as a reviewable diff. You mint two governed Bloxchain accounts, a
time-locked Vault with a guardian and a fast Spend account with a float, and from then on the agent stands
watch and judges every outgoing request. It can propose and it can refuse. It can never move your money.
And a payment to an address outside your own rulebook does not get a warning — it reverts, on-chain, with a
valid signature, every time.

**Scope, stated up front** ([docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md)): the on-chain
recipient refusal covers **native ETH to EOA payees**, paid through a selector Niyam registers on the account
(`niyamPay()`), with each payee whitelisted as a target under it. **ERC-20 recipients are not enforced** by
the Bloxchain guard — in the sponsor's words, *"`transfer(address,uint256)` whitelisted to a token means any
amount of that token, to any recipient the call names."* There is **no on-chain amount cap**: the Spend
float is the ceiling. **Rulebook changes are not time-locked** on either account; they need the owner's
signature *and* a broadcaster submission, so the broadcaster must be a separate key or device.

## Honest prior art

Niyam's contribution is **authorship** — filling the policy in from your own history — not the primitive.

- **Safe** has open 2026 pull requests in `safe-global/safe-wallet-monorepo` adding a **recipient allowlist**
  policy. The control Niyam relies on is being shipped concurrently by the largest smart-account vendor. We
  do not claim it as novel.
- **Zodiac (Gnosis Guild)** — the Delay Modifier plus Roles Modifier, with a documentation page titled
  *"Permission an AI agent"* that prescribes queueing an agent's actions behind a cancellable delay. That is
  why Niyam's agent never acts: "agent acts, humans veto" is already a documented, productised pattern.
- **Bloxchain Protocol** (ParticleCS) provides the account, roles, target whitelists, time-lock and
  meta-transaction machinery. Niyam implements none of it and extends no Account contract.
- Also: OpenZeppelin `stellar-contracts` issue #1003 (`recipient_guard`); Harpie (requires access to your
  funds and wins a gas race; Niyam needs neither); Blockaid, Wallet Guard, Pocket Universe (off-chain
  warnings); exchange withdrawal whitelists (the off-chain institution this is an instance of).

Full list: [ARCHITECTURE.md §2.7](ARCHITECTURE.md#27-honest-prior-art).

## Judge table

All on **Base (8453)**. Filled in as each transaction lands; nothing here is claimed until it has a link.

| # | Item | Address / tx | Expected result | Status |
| --- | --- | --- | --- | --- |
| 1 | **Vault** account (time lock ≥ 1 day, guardian on `RECOVERY_ROLE`) | _pending_ | minted via official `BasicFactory` | ⏳ Day 5 |
| 2 | **Spend** account (signed path, float) | _pending_ | minted via official `BasicFactory` | ⏳ Day 5 |
| 3 | **Guard-config batch** (registers `niyamPay()`, whitelists payees) | _pending_ | `COMPLETED` | ⏳ Day 5 |
| 4 | **Allowed** — Spend pays a known payee | _pending_ | `COMPLETED`, balance moves | ⏳ Day 5 |
| 5 | **Rejected** — Spend pays a one-character look-alike, valid owner signature | _pending_ | reverts `TargetNotWhitelisted(lookalike, niyamPay)` | ⏳ Day 5 |
| 6 | **Guardian rejected** — guardian tries to spend from Vault | _pending_ | reverts `NoPermission` | ⏳ Day 5 |
| 7 | **Recovery** — guardian performs recovery on Vault | _pending_ | time-locked request, then approval after `releaseTime` | ⏳ Day 5 |

**Base Sepolia proof (2026-12-04)** — the same route on the official contracts, 37 steps, 0 failures, every
transaction in [docs/ENFORCEMENT_FINDINGS.md §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532):
account [`0x9bef…9F50`](https://sepolia.basescan.org/address/0x9bef4924F42B8C9FfD16200cBC89aDA675959F50) ·
guard-config batch [`0x5680…74da`](https://sepolia.basescan.org/tx/0x568087b3a315f454d4852ec1d1a60b00d17067d95daf44709387736df90f74da) ·
allowed [`0xda8e…0c21`](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21) ·
look-alike reverted `TargetNotWhitelisted` [`0xc371…9513`](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513) ·
guardian reverted `NoPermission` [`0xd5e4…3dad`](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad).
The Base rows above stay pending until the script is re-run with `--network base`. The guardian *recovery* row was
not part of this proof.

## Pinned stack

| Thing | Value |
| --- | --- |
| `@bloxchain/sdk` | **2.0.2** (npm `latest`, published 2026-12-02) |
| `@bloxchain/contracts` | **2.0.0** (npm `latest`, published 2026-12-02) |
| Catalog | `createx-v1.1.0`, same address on every network |
| `BasicFactory` | `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8` |
| `BasicAccount` | `0xcd82b509a099b69e612ebc8c20bbe9f900b17402` |
| `EngineBlox` | `0x3500b5a7b73d691b32cec7bb7346dc16e78808a3` |
| Networks | Base 8453 (demo), Base Sepolia 84532 (build) |
| Mint cost | ~16.2M gas, EOA-only (catalog records 16,269,478 observed) — the reason Niyam is not on mainnet |

All addresses live in one file: [`packages/config/src/index.ts`](packages/config/src/index.ts).
`pnpm freshness` re-checks every one of these facts against the chain and the npm registry.

## Setup

Requires Node ≥ 22 and Corepack (ships with Node).

```sh
corepack enable            # uses the pnpm version pinned in package.json (10.34.9)
pnpm install
pnpm freshness             # verifies addresses, bytecode and package pins; exits 1 on any drift
pnpm dev                   # web app on http://localhost:3000
pnpm typecheck
```

Optional: override a public RPC with `NIYAM_RPC_8453=…` or `NIYAM_RPC_84532=…`.

## Architecture

Full design: [ARCHITECTURE.md](ARCHITECTURE.md). Enforcement analysis from the 2.0.0 source:
[docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md).

**The invariant.** Niyam can propose and it can refuse. It can never move value. It holds no key, no
`BROADCASTER` role and no funds.

```
address ──▶ reader ──▶ author ──▶ rulebook (proposal) ──▶ encoder ──▶ guard-config + role batches
                                                                         │ owner signs, own broadcaster submits
                                                                         ▼
                                     Vault (time-locked, guardian)    Spend (signed path, float)
                                                                         ▲
                                     watcher ── verdict + reasons on each pending request (advisory)
```

| Package | Job | Holds a key? |
| --- | --- | --- |
| `packages/reader` | pull the address's history: transfers, approvals, calls, counterparties | no |
| `packages/author` | turn history into a rulebook; every rule carries its evidence | no |
| `packages/encoder` | render the rulebook as Bloxchain guard-config and role batches | no |
| `packages/watcher` | attach a verdict and plain reasons to each pending request | no |
| `packages/config` | the single network/address/pin config | — |
| `apps/web` | the no-wallet scan page, review screen, two-account dashboard | no |
| your wallet | mints both accounts, approves the rulebook, broadcasts | **yes, the only one** |

**Two accounts, because the protocol forces it.** `timeLockPeriodSec` is bounded to 1–90 days, so one
account cannot be both savings and lunch money. The **Vault** pays only through the delayed path; the
**Spend** account uses the signed path, which skips the time lock, and so holds only a float.

**How the refusal works.** Bloxchain's target whitelist is deny-by-default per execution selector — except
`NATIVE_TRANSFER_SELECTOR`, whose destinations are open by design in 2.0.0. So Niyam registers its own
`niyamPay()` selector, whitelists each approved payee EOA as a target under it, and grants **no role** the
native-transfer, `transfer` or `approve` selectors. A payment to a look-alike fails the whitelist check
before any record is created and reverts with the sponsor's own error, naming the poisoned address.

**Known limits:** ETH only; payees must be EOAs (a contract payee receives 4 bytes of calldata and may fail
the inner call, giving status `FAILED` rather than a revert); no on-chain cap; config changes are immediate;
look-alike detection is a heuristic; Niyam's policy logic is not audited (Nethermind NM_0828 covers the
sponsor's core only). See [ARCHITECTURE.md §13](ARCHITECTURE.md#13-open-items-and-known-limits).

## Submission

- [`FEEDBACK.md`](FEEDBACK.md) — findings from building on Bloxchain.
- Bloxchain Builder Feedback Form: **not yet submitted**.
- Demo video: script in [docs/VIDEO_SCRIPT.md](docs/VIDEO_SCRIPT.md); recording pending.
