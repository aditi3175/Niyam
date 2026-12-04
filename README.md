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
And a native-ETH payment from a Niyam account to an address outside your rulebook does not get a warning — it
reverts on-chain with `TargetNotWhitelisted`, even with a valid owner signature
([proven on Base Sepolia](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)). **Tokens are not
covered:** the Bloxchain guard does not enforce ERC-20 recipients — in the sponsor's words, recipient
allowlists are *"not part of the guard today"*. Other limits (no on-chain cap, rule changes take effect
immediately with two keys, EOA payees only) are under [Known limits](#architecture).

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

The table is for **Base (8453)**. A row is claimed only once it has a link.

**Base mainnet: not yet run.** `pnpm provision -- --network base --confirm-mainnet` stopped at its balance check on
2026-12-04 before sending anything. The OWNER (`0xeD0e…8D12`) holds 0 ETH on Base, and the run needs about 0.0018 ETH.
The OWNER's Base history also has no payee paid twice. A funded mainnet run therefore also needs
`--history <address with repeat payees>`, or two real payments to the same payee first. The full rehearsal below runs the
same script on Base Sepolia.

| # | Item | Base (8453) | Base Sepolia rehearsal (84532), 2026-12-04 | Expected result | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | **Vault** account (one-day time lock, guardian on `RECOVERY_ROLE`, own broadcaster) | _not run_ | [`0xA6a3…7dA2`](https://sepolia.basescan.org/address/0xA6a3304f74D7b62B79b34353be84c099d65C7dA2) · mint [`0x4ab3…71e9`](https://sepolia.basescan.org/tx/0x4ab3a43c93e9e9239caab94d8e871d84bdb2bb67e20c85471838408b716671e9) | minted by the owner's wallet via the official `BasicFactory` | ✅ Sepolia · ⏳ Base |
| 2 | **Spend** account (signed path, float, own broadcaster) | _not run_ | [`0xAD67…CfB1`](https://sepolia.basescan.org/address/0xAD673a9bd9d1879f647cc2bfbBc21682713ECfB1) · mint [`0x503a…a0b5`](https://sepolia.basescan.org/tx/0x503a21b444758a6211ee7aa0b66ffcb3a906d28aa5e45d511486039bbb61a0b5) | same | ✅ Sepolia · ⏳ Base |
| 3 | **Guard and role batches** (Vault: payees-only, owner request/approve/cancel; Spend: payees-only, owner signs, broadcaster submits) | _not run_ | Vault [`0x5b9e…71b7`](https://sepolia.basescan.org/tx/0x5b9e8120587d187c51e4a424cbbc6eca39643999c8b460be24de4368c3c671b7) [`0xc9b5…0aed`](https://sepolia.basescan.org/tx/0xc9b5b680a3aa24059509768ddafddc77a130255a0a1eff01e03899e9d7550aed) · Spend [`0x6658…d13b`](https://sepolia.basescan.org/tx/0x6658bdc03095ae0cc1df0e2389e7704c27eb251bdf0abbd94c6332958bfdd13b) [`0xc9a2…bc6b`](https://sepolia.basescan.org/tx/0xc9a2cde46d923bee7257f72df09a1dc638b99df2627978e4fc2c9e64e8e9bc6b) | `COMPLETED`; read-back: no role holds native transfer, transfer, transferFrom or approve | ✅ Sepolia · ⏳ Base |
| 4 | **Allowed**: Spend pays a known payee 0.0001 ETH | _not run_ | [`0xf213…2d3a`](https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a) | `COMPLETED`, balance moves | ✅ Sepolia · ⏳ Base |
| 5 | **Rejected**: Spend pays a one-character look-alike with a valid owner signature | _not run_ | proof below | reverts `TargetNotWhitelisted(lookalike, niyamPay)` | ✅ Sepolia (proof) · ⏳ Base |
| 6 | **Guardian rejected**: the guardian tries to spend from the Vault | _not run_ | proof below | reverts `NoPermission` | ✅ Sepolia (proof) · ⏳ Base |
| 7 | **Clock 1**: time-locked Vault payment request (owner), txId 3 | _not run_ | [`0xa3b8…82c7`](https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7) · **releaseTime 1796483141 = 2026-12-05 15:05:41 UTC** | `PENDING`, then the owner approves after releaseTime | ⏳ waiting |
| 8 | **Clock 2**: guardian recovery request on the Vault, txId 4 | _not run_ | [`0x676f…bdfb`](https://sepolia.basescan.org/tx/0x676fbde47834368565a30fd3514e182525330371510e70196c74618ba239bdfb) · **releaseTime 1796483143 = 2026-12-05 15:05:43 UTC** | `PENDING`, then approval after releaseTime makes the guardian the owner | ⏳ waiting |

Role keys (addresses only): OWNER `0xeD0e…8D12`, GUARDIAN `0x76F3…0090`, Vault broadcaster `0x36dc…8c13`, Spend
broadcaster `0x3840…f7b4`, all four distinct (checked before sending). Every step, and gas actual against estimate
(including a fully ticked active-trader batch), is in
[docs/ENFORCEMENT_FINDINGS.md §8](docs/ENFORCEMENT_FINDINGS.md#8-provisioning-rehearsal-base-sepolia-84532).

**Base Sepolia proof (2026-12-04)** — the same route on the official contracts, 37 steps, 0 failures, every
transaction in [docs/ENFORCEMENT_FINDINGS.md §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532):
account [`0x9bef…9F50`](https://sepolia.basescan.org/address/0x9bef4924F42B8C9FfD16200cBC89aDA675959F50) ·
guard-config batch [`0x5680…74da`](https://sepolia.basescan.org/tx/0x568087b3a315f454d4852ec1d1a60b00d17067d95daf44709387736df90f74da) ·
allowed [`0xda8e…0c21`](https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21) ·
look-alike reverted `TargetNotWhitelisted` [`0xc371…9513`](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513) ·
guardian reverted `NoPermission` [`0xd5e4…3dad`](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad).
The guardian recovery request is clock 2 above.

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
pnpm provision -- --bootstrap-payees               # Base Sepolia: mint Vault + Spend, apply batches, pay, start two clocks
pnpm provision -- --network base --confirm-mainnet # Base mainnet, small batches only; stops if OWNER is short of ETH
pnpm submit-signed -- --file niyam-vault-signed-….json  # a broadcaster submits a package the owner signed on the web page
```

Provisioning reads OWNER, GUARDIAN, VAULT_BROADCASTER and SPEND_BROADCASTER keys from `.env` (see `.env.example`) and
prints addresses only. The web page's provisioning flow is the same code with the owner's browser wallet as signer. It
was built and its pieces unit-tested, but not yet clicked through with a live wallet.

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
| `packages/chain` | shared Bloxchain plumbing: mint, sign a meta-transaction, submit a batch, read permissions back (proof, provision, web) | no |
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
