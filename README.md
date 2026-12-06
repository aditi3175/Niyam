# Niyam

> **नियम** *niyam* — the rule. **Pay only who you've paid before.** Everything else is refused on-chain, even with your
> signature.

**[Live site](https://niyam-lake.vercel.app)** · **[On-chain proof](https://niyam-lake.vercel.app/proof)** ·
**[Provision / check an account](https://niyam-lake.vercel.app/provision)** ·
[Judge table](#judge-table--base-sepolia-84532) · [Enforcement findings](docs/ENFORCEMENT_FINDINGS.md) ·
[Builder feedback](FEEDBACK.md) · [Architecture](ARCHITECTURE.md)

<p align="center"><img src="docs/img/home.png" alt="Niyam home page: paste an address to scan; a kept payee and a refused look-alike; 70 steps on-chain, 0 failed, 30 attempts refused, 0 keys held by Niyam" width="900"></p>

**In one look**
- Niyam reads an address's payment history and proposes rules the account itself enforces: pay only who you've paid
  before.
- Niyam proposes; you decide; the contract enforces. Niyam reads your history and prepares the rule batches with no
  key and no role. You review every decoded call and sign as owner. A separate broadcaster key
  submits. The account itself refuses anything outside the rulebook — even with your signature
  ([proven on Base Sepolia](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513); [judge table](#judge-table--base-sepolia-84532)).
- Your agent can ask; only you can pay: an agent key holding one request-only role [requested a payment](https://sepolia.basescan.org/tx/0x21e7eb8d75942af619a1166b0b6467a48984f28cfcb1025d69a9d5db258e8d13)
  that waits a day for the owner, and was refused when it tried to [pay a look-alike](https://sepolia.basescan.org/tx/0x3f7808223fe5aef4eb176557cf019bc1f36a2b0d626aceea357563a9899e1fbc),
  [approve itself](https://sepolia.basescan.org/tx/0x7d87a5817eb849a74cf97658cbffc4c0b17f02ca07ce08d2ff952656bd39252d) or
  [change the rules](https://sepolia.basescan.org/tx/0xfbde3be681f280d69b67470392a7009cc770507ad5ea027e63bcb770ebfc89ab)
  ([§10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay)).
- In [our survey of 40 active Base EOAs](docs/survey/poisoning-2026-12-04.md), 28 had a high-severity look-alike pair in
  their history; in 18 of them a pair was planted (never signed to).

## At a glance

| On-chain steps | Failed | Attempts refused by the account | Runs (Base Sepolia) | Keys held by Niyam | Survey: Base EOAs with a high-severity look-alike pair |
| :-: | :-: | :-: | :-: | :-: | :-: |
| **70** | **0** | **30** | **4** | **0** | **28 of 40** |

Computed from `docs/onchain/*.json` by `pnpm proof-data` (the same numbers the live site shows; a test fails if this
row drifts) and from [the survey](docs/survey/poisoning-2026-12-04.md). The four runs: the proof run (2026-12-04), the
run with your agent (2026-12-06), and two browser-wallet runs (MetaMask, Rabby; 2026-12-06).

## Judge in three minutes, no wallet

1. **Scan.** Open the [live site](https://niyam-lake.vercel.app), click **Poisoning case**: a pre-scanned Base address
   whose history holds a planted look-alike. The rulebook lists who it pays and flags the look-alike, with the evidence
   counted.
2. **See the refusals.** Open [/proof](https://niyam-lake.vercel.app/proof): every step links its Basescan transaction,
   including the payment to a one-character look-alike that the account refused with a valid owner signature.
3. **Read back a real account.** Open [/provision](https://niyam-lake.vercel.app/provision), scroll to *Check an
   account already provisioned* and click **Read back**. It reads, from the public RPC, two accounts we minted from a
   browser wallet:

<p align="center"><img src="docs/img/provision-check.png" alt="Check an account already provisioned: Vault and Spend both Protected; minted by the official Bloxchain BasicFactory, no role holds native transfer, transfer, transferFrom or approve, pays ETH only to one payee, time lock 1 day" width="640"></p>

## How it works

```mermaid
flowchart LR
  A["Your address<br/>(Base mainnet history)"] --> R["reader<br/>transfers · approvals · calls"]
  R --> AU["author<br/>counted evidence, fixed thresholds,<br/>look-alike detection"]
  AU --> RB["Rulebook<br/>(a proposal)"]
  RB --> RV["Review screen<br/>every call decoded"]
  RV -- "you sign as owner<br/>(your wallet)" --> PK["Signed batches"]
  PK -- "Vault broadcaster submits" --> V["Vault<br/>1-day time lock · guardian"]
  PK -- "Spend broadcaster submits" --> S["Spend<br/>signed path · float"]
  subgraph N["Niyam: no key, no role, no funds"]
    R
    AU
    RB
    RV
  end
  subgraph C["Bloxchain accounts on Base Sepolia"]
    V
    S
  end
```

**Why a look-alike payment fails** (the proof run, [§7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)):

```mermaid
sequenceDiagram
  participant O as Owner (signs)
  participant B as Broadcaster (submits)
  participant A as Bloxchain account
  O->>B: signs niyamPay to the listed payee 0xC865…fd43
  B->>A: submits
  A-->>B: record COMPLETED, payee +0.0001 ETH
  O->>B: signs a valid niyamPay to the look-alike 0xC865…fD40
  B->>A: submits
  A--xB: reverts TargetNotWhitelisted(0xC865…fD40, niyamPay)
  Note over A: The whitelist is checked before any record is created.<br/>No role holds native transfer, transfer, transferFrom or approve.
```

[Allowed](https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a) ·
[refused](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513)

**Who can do what** (details and proofs: [Who holds what](#who-holds-what)):

```mermaid
flowchart TB
  OW["Owner<br/>(you)"] -- "signs payments and rule changes" --> VA["Vault"]
  OW -- "signs" --> SP["Spend"]
  VB["Vault broadcaster<br/>(a human, second device)"] -- "submits owner-signed actions" --> VA
  SB["Spend broadcaster<br/>(automated, run by you)"] -- "submits owner-signed payments" --> SP
  G["Guardian"] -- "recovery after a 1-day lock" --> VA
  AG["Your agent<br/>(optional, request-only role)"] -. "may request a Vault payment;<br/>waits a day for the owner" .-> VA
  NI["Niyam"] -. "proposes the rulebook only:<br/>no key, no role" .-> OW
```

## The problem

Every serious account control — a recipient allowlist, a cooling-off period, a second key — already exists, free,
in products people already use. Almost nobody switches them on, because switching them on means reconstructing your
own financial history by hand in a settings tab. Niyam **reads your history and proposes a
rulebook; the account enforces it.** Paste an address and Niyam computes the addresses you actually pay, the contracts
you actually call, the approvals you forgot and the look-alike pairs already sitting in your history, and hands it to
you as a reviewable diff. You mint two governed Bloxchain accounts from your own wallet: a time-locked **Vault** with a
guardian, and a fast **Spend** account with a float. Niyam can propose. It can never move your money. A native-ETH
payment from a Niyam account to an address outside your rulebook does not get a warning: it **reverts on-chain with
`TargetNotWhitelisted`, even with a valid owner signature** ([proven on Base Sepolia](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)).

**What it is not, said up front:**

- **Native ETH only. Token payments are not enforced.** The Bloxchain guard checks `(target, selector)` and never reads
  calldata, so it cannot enforce ERC-20 recipients; in the sponsor's words, recipient allowlists are *"not part of the
  guard today"*. Token transfers and approvals are shown as risks, not blocked.
- **Not new as a primitive.** **Safe** has open 2026 pull requests adding a recipient-allowlist policy, and **Zodiac**
  (Gnosis Guild) Delay + Roles modifiers document *"Permission an AI agent"* behind a cancellable delay. Niyam's
  contribution is **authorship** from your own history, not the control ([prior art](#honest-prior-art)).
- **Signed paths skip the time lock.** The Vault waits one day on every payment; the Spend account uses the signed
  path, which does not wait, and so holds only a float.
- **Rule changes are not time-locked. They need two keys**: the owner's signature and a submission by the account's own
  broadcaster (a separate key, on a second device for the Vault). One key alone cannot change the rules (proven).
- **No on-chain spending cap.** The Spend balance is the only hard limit.
- **Rules are computed, not generated.** Rulebook generation is deterministic: counted evidence, fixed thresholds,
  look-alike detection. No model is used: every rationale on the page is template text built from the counts.
- **Not audited.** Nethermind NM_0828 covers the sponsor's core framework, not Niyam's policy logic.

**Where it runs.** Niyam's governed accounts are deployed on **Base Sepolia (84532)**: the official `createx-v1.1.0`
catalog lists it, and `pnpm freshness` shows the same bytecode for `BasicFactory`, `BasicAccount` and `EngineBlox` on
Base and Base Sepolia. The **scan page reads Base mainnet history** (read-only, nothing is written); the accounts it
provisions are minted on Base Sepolia.

**Our own measurement.** [Address-poisoning survey of 40 active Base EOAs](docs/survey/poisoning-2026-12-04.md) (`scripts/poisoning-survey.ts`,
seed `niyam-survey-1`, tip block 66020110): **28 of 40** had at least one high-severity look-alike pair (two
counterparties sharing prefix + suffix ≥ 7 hex characters); in **18** of them a pair was planted (never signed to);
**1** signed payments to a look-alike (10 payments, 0.035146 ETH; 0 pattern-confirmed). Senders in recent blocks
over-represent active wallets and bots, and 40 subjects is a small sample: read the counts, not a population rate.
Details in [ARCHITECTURE §3.8](ARCHITECTURE.md#38-our-own-measurement-address-poisoning-on-base).

## Judge table — Base Sepolia (84532)

Every row links a transaction. Accounts and batches come from the provisioning run of 2026-12-04
([ENFORCEMENT_FINDINGS §8](docs/ENFORCEMENT_FINDINGS.md#8-provisioning-rehearsal-base-sepolia-84532)); the refusals come
from the on-chain proof of the same day on the same official contracts
([ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532), 37 steps, 0 failures).
Rows 11–17 come from the agent proof of 2026-12-06
([§10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay), 17 steps, 0 failures).
Rows 18–20 come from the two browser provisioning runs of 2026-12-06, MetaMask then Rabby, same owner
([§9](docs/ENFORCEMENT_FINDINGS.md#9-browser-provisioning-run-base-sepolia-84532), 8 steps each, 0 failures).

| # | Item | Address / tx | Result |
| --- | --- | --- | --- |
| 1 | **Vault** (one-day time lock, guardian on `RECOVERY_ROLE`, its own broadcaster) | [`0xA6a3…7dA2`](https://sepolia.basescan.org/address/0xA6a3304f74D7b62B79b34353be84c099d65C7dA2) · mint [`0x4ab3…71e9`](https://sepolia.basescan.org/tx/0x4ab3a43c93e9e9239caab94d8e871d84bdb2bb67e20c85471838408b716671e9) | minted by the owner's wallet via the official `BasicFactory` ✅ |
| 2 | **Spend** (signed path, float, its own broadcaster) | [`0xAD67…CfB1`](https://sepolia.basescan.org/address/0xAD673a9bd9d1879f647cc2bfbBc21682713ECfB1) · mint [`0x503a…a0b5`](https://sepolia.basescan.org/tx/0x503a21b444758a6211ee7aa0b66ffcb3a906d28aa5e45d511486039bbb61a0b5) | same ✅ |
| 3 | **Vault batches**: register `niyamPay()` (time-delay request/approve/cancel), whitelist 1 payee; owner-only grant | guard [`0x5b9e…71b7`](https://sepolia.basescan.org/tx/0x5b9e8120587d187c51e4a424cbbc6eca39643999c8b460be24de4368c3c671b7) · role [`0xc9b5…0aed`](https://sepolia.basescan.org/tx/0xc9b5b680a3aa24059509768ddafddc77a130255a0a1eff01e03899e9d7550aed) | `COMPLETED`; read-back: no role holds native transfer, transfer, transferFrom or approve ✅ |
| 4 | **Spend batches**: register `niyamPay()` (owner signs, broadcaster submits), whitelist 4 payees | guard [`0x6658…d13b`](https://sepolia.basescan.org/tx/0x6658bdc03095ae0cc1df0e2389e7704c27eb251bdf0abbd94c6332958bfdd13b) · role [`0xc9a2…bc6b`](https://sepolia.basescan.org/tx/0xc9a2cde46d923bee7257f72df09a1dc638b99df2627978e4fc2c9e64e8e9bc6b) | `COMPLETED`; same read-back ✅ |
| 5 | **Allowed**: Spend pays a listed payee 0.0001 ETH | [`0xf213…2d3a`](https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a) | `COMPLETED`, balance moves ✅ |
| 6 | **Rejected**: pay a one-character look-alike, valid owner signature (proof account [`0x9bef…9F50`](https://sepolia.basescan.org/address/0x9bef4924F42B8C9FfD16200cBC89aDA675959F50)) | [`0xc371…9513`](https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513) | reverts `TargetNotWhitelisted(lookalike, niyamPay)` ✅ |
| 7 | **Guardian rejected**: the guardian tries to spend (proof account) | [`0xd5e4…3dad`](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad) | reverts `NoPermission(guardian)` ✅ |
| 8 | **Clock 1**: time-locked Vault payment, requested by the owner, txId 3 | request [`0xa3b8…82c7`](https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7) · releaseTime **2026-12-05 15:05:41 UTC = 20:35:41 IST** | `PENDING` → **`COMPLETED`** ✅ — approved by the owner after releaseTime, 2026-12-05 20:36 IST: [`0x8d1d…4fd7`](https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7); payee +0.0001 ETH (`pnpm demo beat3b`) |
| 9 | **Clock 2**: guardian recovery request on the Vault, txId 4 | request [`0x676f…bdfb`](https://sepolia.basescan.org/tx/0x676fbde47834368565a30fd3514e182525330371510e70196c74618ba239bdfb) · releaseTime **2026-12-05 15:05:43 UTC = 20:35:43 IST** | `PENDING` → **`COMPLETED`** ✅ — approved by the guardian after releaseTime, 2026-12-05 20:37 IST: [`0x0fca…f255`](https://sepolia.basescan.org/tx/0x0fcae14db9d32afe5dfc39855fc8274f7e25358b0b0f1c9fcdb024e78e20f255); the guardian is now the Vault's owner (`pnpm demo beat3c`) |
| 10 | **Cancelled**: the owner requests a new time-locked Vault payment (txId 5) to the listed payee, then cancels it before release; clocks 1 and 2 untouched | request [`0x4bb6…c942`](https://sepolia.basescan.org/tx/0x4bb6d2864e4cc8f874d238ed353da1a6bbd9a7d72835a2df16b068633d3fc942) · cancel [`0x536f…69db`](https://sepolia.basescan.org/tx/0x536f94226bb3ffdabd09e1e73ad1f466df036487456b8a9b6187c208bd7869db) | `PENDING` → **`CANCELLED`**, nothing moved ✅ (`pnpm demo cancel`) |
| 11 | **Agent Vault**: a fresh Vault whose agent holds one custom role, `AGENT_REQUESTER`, request-only ([§10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay)) | [`0xAe86…Cc3b`](https://sepolia.basescan.org/address/0xAe864d814D2c723588b19781646CB19C3688Cc3b) · mint [`0xb104…c12c`](https://sepolia.basescan.org/tx/0xb1049712ea46e09285bf4d576edc3f6c6d453b4bca113c46f64752408046c12c) · guard [`0x636c…bf4c`](https://sepolia.basescan.org/tx/0x636c975c0cf07aec96fa45fba6b3d9837d608787cfb5088d1bd4500b7eccbf4c) · owner grant [`0x9174…3f2f`](https://sepolia.basescan.org/tx/0x9174ad4ef5c754835e786749ff4a5ea7c4d03b3d8957cca14383ed12a4833f2f) · agent role [`0xdaa1…830e`](https://sepolia.basescan.org/tx/0xdaa1c4d59c3f166015ddcb8c5455d37d62064cb8a6158216b125a477a547830e) | `COMPLETED`; read back: the agent holds only that role ✅ |
| 12 | **Agent requests** niyamPay to the listed payee (A1) | [`0x21e7…8d13`](https://sepolia.basescan.org/tx/0x21e7eb8d75942af619a1166b0b6467a48984f28cfcb1025d69a9d5db258e8d13) | `PENDING`, releases 2026-12-07 00:14:07 UTC (05:44:07 IST); only the owner can approve ✅ |
| 13 | **Agent → look-alike** (A2) | [`0x3f78…1fbc`](https://sepolia.basescan.org/tx/0x3f7808223fe5aef4eb176557cf019bc1f36a2b0d626aceea357563a9899e1fbc) | reverts `TargetNotWhitelisted` ✅ |
| 14 | **Agent approves / cancels its request** (A3, A4) | [`0x7d87…252d`](https://sepolia.basescan.org/tx/0x7d87a5817eb849a74cf97658cbffc4c0b17f02ca07ce08d2ff952656bd39252d) · [`0x2b6e…fd1c`](https://sepolia.basescan.org/tx/0x2b6e5f7c15bc365cfbae3f4139e5971e378960fc6e064c560f61cac59c61fd1c) | both revert `NoPermission(agent)` ✅ |
| 15 | **Agent changes the rules / sends ETH out** (A5, A6) | [`0xfbde…89ab`](https://sepolia.basescan.org/tx/0xfbde3be681f280d69b67470392a7009cc770507ad5ea027e63bcb770ebfc89ab) · [`0xe4b6…2a6e`](https://sepolia.basescan.org/tx/0xe4b611981e6be6fa022cb010a94a8836a4036e50c84eec665ad964cdd61a2a6e) | both revert `NoPermission(agent)` ✅ |
| 16 | **Agent asks again; the owner cancels** (A7) | request [`0xc679…5794`](https://sepolia.basescan.org/tx/0xc67971e58d21f6c286eba633082b5347f72acbeeeb06584f9c6f3c927a985794) · cancel [`0x6eb7…228d`](https://sepolia.basescan.org/tx/0x6eb74323a18b918f3d4f98cc93b30fd006345514a8aea46027a08e9893cf228d) | `PENDING` → `CANCELLED` ✅ |
| 17 | **The owner removes the agent; it asks again** (A9) | revoke [`0xe7fe…b557`](https://sepolia.basescan.org/tx/0xe7fe8494839a8e20c1cdba7fb0fd8c31d0da7839f0df4c03d7addb7263c6b557) · request [`0xe1a5…1161`](https://sepolia.basescan.org/tx/0xe1a51fa706e4f199ca925630a793ac70977c9dd054f02101b0ac2192c6361161) | `COMPLETED`; then reverts `NoPermission(agent)` ✅ |
| 18 | **Browser-wallet mints**: Vault and Spend minted from a MetaMask owner on the `/provision` page, official BasicFactory, gas limit 2^24 ([§9](docs/ENFORCEMENT_FINDINGS.md#9-browser-provisioning-run-base-sepolia-84532); sent from the page on localhost, see there) | Vault [`0x0Fdd…7C12`](https://sepolia.basescan.org/address/0x0Fdda69C04BF1f86B941164eCC7cb610FCD77C12) mint [`0x882c…2289`](https://sepolia.basescan.org/tx/0x882c730d3fdb6e62dd13c8e9409d7468940df758356641bda1c60aba6e652289) · Spend [`0xf19a…A9D3`](https://sepolia.basescan.org/address/0xf19a39771f310FBe27A04DDf678935f62507A9D3) mint [`0x7a74…0aef`](https://sepolia.basescan.org/tx/0x7a746b2a2d999d34719420bfc5e66a87d2db35f8a06e99959f7305ee684a0aef) | success, owner `0xB508…9f98` ✅ |
| 19 | **Owner-signed packages submitted** with `pnpm submit-signed` by each account's broadcaster, then read back: one payee under `niyamPay`, no role holds transfer, time lock one day | Vault guard [`0x7a03…cf5a`](https://sepolia.basescan.org/tx/0x7a03937041bea4a582c905805a48a7cf8a0aa44871d6b0a18e05da9569fdcf5a) · role [`0xb24d…8e2f`](https://sepolia.basescan.org/tx/0xb24d91fd00389c19bd22d1c3effca6279758d3eb932de8ddd3734bbe171c8e2f) · Spend guard [`0x0777…5f8e`](https://sepolia.basescan.org/tx/0x07774600324b4cb95709abe9d9da0bd67f38aa995d53864d4fde5c0e30105f8e) · role [`0x7d59…e97e`](https://sepolia.basescan.org/tx/0x7d596321599733a36f7fcf8e19a046c345abf3f2770944e776e11baf7194e97e) | record COMPLETED ×4 ✅ |
| 20 | **Run 2, Rabby, all on the live site**: Vault and Spend minted from Rabby on `niyam-lake.vercel.app` (gas limit set by hand after two reverted attempts at Rabby's own 150,000, [§9](docs/ENFORCEMENT_FINDINGS.md#run-2-rabby-everything-on-the-live-site)), four owner-signed batches submitted, read back wallet-free | Vault [`0x420b…311b`](https://sepolia.basescan.org/address/0x420b219233d394120568D9C4d184C2310324311b) mint [`0xf49d…cc68`](https://sepolia.basescan.org/tx/0xf49dee61d492ab3cd8221a381e77319cb950a22fdd06a9af3dd58e36a98ccc68) · Spend [`0x3E70…70d3`](https://sepolia.basescan.org/address/0x3E70dEf169bE696D922C987B09F1bd705Df070d3) mint [`0xefd8…c892`](https://sepolia.basescan.org/tx/0xefd8d77b36f78b2b4b8a4cac6c7c1c45a1273763d71194f2c139aec26d30c892) | success; record COMPLETED ×4; Protected ✅ |

Role keys (addresses only): OWNER `0xeD0e…8D12`, GUARDIAN `0x76F3…0090`, Vault broadcaster `0x36dc…8c13`, Spend
broadcaster `0x3840…f7b4`, four distinct keys, checked before anything is sent. The proof also shows that no single key
can change the whitelist (owner alone, broadcaster alone, forged or missing signature, guardian), and that 17 other ways
of moving ETH out of the account all revert.

## Who holds what

Five actors, four keys. Proofs a–i are the steps of [ENFORCEMENT_FINDINGS §7](docs/ENFORCEMENT_FINDINGS.md#7-on-chain-proof-base-sepolia-84532)
(run on the proof account, same contracts and the same role layout as the Vault and Spend accounts).

| Actor | Who | Holds | Does | Cannot (proof) |
| --- | --- | --- | --- | --- |
| **Owner** | a human | `OWNER_ROLE` key on both accounts | signs payments, rule batches, Vault requests, approvals and cancels | submit a rule change alone: [3g](https://sepolia.basescan.org/tx/0xbe664bb73b827a1af64c8f3f52eb5b89e829d6422a74a76ff1dfdabcc0b17347) `NoPermission(OWNER)` |
| **Vault broadcaster** | a **human** on a second device, or a second person | `BROADCASTER_ROLE` on the Vault only | submits owner-signed Vault actions | sign for the owner: [3h-1](https://sepolia.basescan.org/tx/0xcd43a838acd2ed59885a5edd23aafccac1ec64e46a97cbb2067d0255d18cb47d) `SignerNotAuthorized`, [3h-2](https://sepolia.basescan.org/tx/0x9ceb3d10bd7d25352e76e6101640cc9917d57e891f2b5964529b9dd38544f481) no signature, [3h-3](https://sepolia.basescan.org/tx/0xc011c5a8e682265b8c5f731a271cb947c3b0b4c86ae90e3db30a7c2f005415de) forged `InvalidSignature` |
| **Spend broadcaster** | **automated, run by the user**, on their own machine with their own key (as `scripts/demo.ts` does) | `BROADCASTER_ROLE` on Spend only | submits owner-signed routine payments | sign, or change rules: [3h-1](https://sepolia.basescan.org/tx/0xcd43a838acd2ed59885a5edd23aafccac1ec64e46a97cbb2067d0255d18cb47d), [3h-2](https://sepolia.basescan.org/tx/0x9ceb3d10bd7d25352e76e6101640cc9917d57e891f2b5964529b9dd38544f481), [3h-3](https://sepolia.basescan.org/tx/0xc011c5a8e682265b8c5f731a271cb947c3b0b4c86ae90e3db30a7c2f005415de). Spend has no review step for it to skip |
| **Guardian** | a human | `RECOVERY_ROLE` on both | starts recovery; after the one-day lock, takes over the Vault | spend: [3e-1](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad), [3e-2](https://sepolia.basescan.org/tx/0x66de4d480ec384b50352d89962a65294a28881b5672576bca45346b96240b72b) `NoPermission(GUARDIAN)`; change rules: [3i-1](https://sepolia.basescan.org/tx/0x393390529afb5171255cbc55429a4c8b42b3f219aaa7081da3cedbfd3b402fc1), [3i-2](https://sepolia.basescan.org/tx/0xfafa1610c1e4132b39a5c9d19f6fd2f10f0d66918a91aabeab6bcd50043f659d) |
| **Niyam** (rulebook author) | software | **no key, no role, no funds** | reads history, proposes the rulebook, renders the review | anything on-chain. Niyam never runs a broadcaster or holds a broadcaster key (ARCHITECTURE §8 invariant 1) |

The **Vault broadcaster stays human.** Only the Spend broadcaster is automated, and it is the user's own process, not
Niyam's. This follows the sponsor's guidance against an agent holding the Broadcaster role to skip review: the Vault
is where review happens, and no agent holds the Broadcaster role there; an agent may at most request a payment
([ENFORCEMENT_FINDINGS §10](docs/ENFORCEMENT_FINDINGS.md#10-a-governed-agent-can-request-cannot-pay)).

## Prize directions → evidence

| Direction | Evidence (Base Sepolia) |
| --- | --- |
| **Multi-actor Accounts** | Four distinct keys (table above, checked before minting). One key alone cannot change rules: [3g](https://sepolia.basescan.org/tx/0xbe664bb73b827a1af64c8f3f52eb5b89e829d6422a74a76ff1dfdabcc0b17347), [3h-1](https://sepolia.basescan.org/tx/0xcd43a838acd2ed59885a5edd23aafccac1ec64e46a97cbb2067d0255d18cb47d), [3h-2](https://sepolia.basescan.org/tx/0x9ceb3d10bd7d25352e76e6101640cc9917d57e891f2b5964529b9dd38544f481), [3h-3](https://sepolia.basescan.org/tx/0xc011c5a8e682265b8c5f731a271cb947c3b0b4c86ae90e3db30a7c2f005415de), [3i-1](https://sepolia.basescan.org/tx/0x393390529afb5171255cbc55429a4c8b42b3f219aaa7081da3cedbfd3b402fc1), [3i-2](https://sepolia.basescan.org/tx/0xfafa1610c1e4132b39a5c9d19f6fd2f10f0d66918a91aabeab6bcd50043f659d). Guardian cannot spend: [3e-1](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad), [3e-2](https://sepolia.basescan.org/tx/0x66de4d480ec384b50352d89962a65294a28881b5672576bca45346b96240b72b) |
| **Coordinated Account fleets** | Two accounts, one owner, different policies: Vault [`0xA6a3…7dA2`](https://sepolia.basescan.org/address/0xA6a3304f74D7b62B79b34353be84c099d65C7dA2) (time lock, 1 payee) and Spend [`0xAD67…CfB1`](https://sepolia.basescan.org/address/0xAD673a9bd9d1879f647cc2bfbBc21682713ECfB1) (signed path, 4 payees), each with its own broadcaster; rows 1–4 |
| **Review-before-settle** — *reviewed* | the review screen shows every decoded call of both batches before signing (ARCHITECTURE §8 invariant 4); Vault payments wait one day: clock 1 [`0xa3b8…82c7`](https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7) |
| — *approved* | clock 1 approved by the owner after releaseTime: [`0x8d1d…4fd7`](https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7) (`pnpm demo beat3b`, 2026-12-05 20:36 IST), record `COMPLETED`, payee +0.0001 ETH |
| — *cancelled* | row 10: request [`0x4bb6…c942`](https://sepolia.basescan.org/tx/0x4bb6d2864e4cc8f874d238ed353da1a6bbd9a7d72835a2df16b068633d3fc942) → cancel [`0x536f…69db`](https://sepolia.basescan.org/tx/0x536f94226bb3ffdabd09e1e73ad1f466df036487456b8a9b6187c208bd7869db), `CANCELLED` |
| **Composable stacks** | **Not covered** beyond optional contract targets: the Spend rulebook can whitelist contract calls per function from the user's history, only if the user ticks them (none are ticked on the deployed accounts). No Account extension, module or hook is composed. We do not claim this direction |

## Honest prior art

- **Safe**: open 2026 pull requests in `safe-global/safe-wallet-monorepo` adding a **recipient allowlist** policy. The
  control Niyam relies on is being shipped concurrently by the largest smart-account vendor.
- **Zodiac (Gnosis Guild)**: the Delay Modifier plus Roles Modifier, with a documentation page titled *"Permission an AI
  agent"* that queues an agent's actions behind a cancellable delay. That is why Niyam never acts.
- **Bloxchain Protocol** (ParticleCS) provides the account, roles, target whitelists, time lock and meta-transaction
  machinery. Niyam implements none of it and extends no Account contract.
- Also: OpenZeppelin `stellar-contracts` issue #1003 (`recipient_guard`); Harpie (requires access to your funds and wins
  a gas race; Niyam needs neither); Blockaid, Wallet Guard, Pocket Universe (off-chain warnings); exchange withdrawal
  whitelists.

Full list: [ARCHITECTURE.md §2.7](ARCHITECTURE.md#27-honest-prior-art).

## Architecture

Full design: [ARCHITECTURE.md](ARCHITECTURE.md). Enforcement analysis from the 2.0.0 source:
[docs/ENFORCEMENT_FINDINGS.md](docs/ENFORCEMENT_FINDINGS.md).

**The invariant.** Niyam can propose and the account can refuse. Niyam can never move value: it holds no key, no
`BROADCASTER` role and no funds.

The pipeline is drawn in [How it works](#how-it-works).

| Package | Job | Holds a key? |
| --- | --- | --- |
| `packages/reader` | pull the address's history: transfers, approvals, calls, counterparties | no |
| `packages/author` | turn history into a rulebook with computed evidence, fixed thresholds and look-alike detection | no |
| `packages/encoder` | render the rulebook as Bloxchain guard-config and role batches, per account | no |
| `packages/chain` | shared Bloxchain plumbing: mint, sign a meta-transaction, submit a batch, read permissions back | no |
| `packages/config` | the single network/address/pin config | — |
| `apps/web` | the no-wallet scan page, the review screen (full diff), the provisioning flow | no |
| your wallet | mints both accounts, signs the batches and payments | **yes, the only one** |

**Two accounts, because the protocol forces it.** `timeLockPeriodSec` is bounded to 1–90 days, so one account cannot
be both savings and lunch money. The **Vault** pays only through the delayed path; the **Spend** account uses the signed
path, which skips the time lock, and so holds only a float.

**How the refusal works.** Bloxchain's target whitelist is deny-by-default per execution selector, except
`NATIVE_TRANSFER_SELECTOR`, whose destinations are open by design in 2.0.0. So Niyam registers its own `niyamPay()`
selector, whitelists each approved payee EOA as a target under it, and grants **no role** the native-transfer,
`transfer`, `transferFrom` or `approve` selectors. A payment to a look-alike fails the whitelist check before any record
is created and reverts with the sponsor's own error, naming the poisoned address.

**Review before settle.** The Vault's time-lock path makes every Vault payment wait one day, cancellable by the owner,
and the review screen shows 100% of every batch, decoded, before the owner signs. A watcher that would attach verdicts
to pending requests was designed and cut for time ([ARCHITECTURE §6](ARCHITECTURE.md#6-the-watcher-designed-not-built)).

**Known limits:** ETH only; payees must be EOAs (a contract payee may end in a `FAILED` record rather than a revert); no
on-chain cap; config changes are immediate with two keys; look-alike detection is a heuristic; not audited. See
[ARCHITECTURE.md §13](ARCHITECTURE.md#13-open-items-and-known-limits).

## Run it yourself

<details>
<summary><b>Setup and scripts</b></summary>

Requires Node ≥ 22 and Corepack (ships with Node).

```sh
corepack enable            # uses the pnpm version pinned in package.json (10.34.9)
pnpm install
pnpm freshness             # verifies addresses, bytecode and package pins; exits 1 on any drift
pnpm test                  # unit, encoder round-trip and page-render tests
pnpm dev                   # web app on http://localhost:3000 (needs ALCHEMY_API_KEY for the live scan)
pnpm proof                 # Base Sepolia: the 37-step enforcement proof on a fresh account
pnpm provision -- --bootstrap-payees   # Base Sepolia: mint Vault + Spend, apply batches, pay, start two clocks
pnpm submit-signed -- --file niyam-vault-signed-….json  # a broadcaster submits a package the owner signed on the page
pnpm demo preflight        # the recorded demo's beats: see docs/RECORDING_RUNBOOK.md
```

Scripts read OWNER, GUARDIAN, VAULT_BROADCASTER and SPEND_BROADCASTER keys from `.env` (see `.env.example`) and print
addresses only. The web page's provisioning flow is the same code with the owner's browser wallet as signer. It was
clicked through twice on 2026-12-06: with MetaMask (mints sent from the page on localhost, because MetaMask's relay
failed on the deployed site) and with Rabby entirely on the live site (gas limit set by hand to 16,777,216): two mints,
four batches, read back each time
([ENFORCEMENT_FINDINGS §9](docs/ENFORCEMENT_FINDINGS.md#9-browser-provisioning-run-base-sepolia-84532)).

Optional: override a public RPC with `NIYAM_RPC_8453=…` or `NIYAM_RPC_84532=…`.

</details>

<details>
<summary><b>Pinned stack</b></summary>

| Thing | Value |
| --- | --- |
| `@bloxchain/sdk` | **2.0.2** (npm `latest`, published 2026-12-02) |
| `@bloxchain/contracts` | **2.0.0** (npm `latest`, published 2026-12-02) |
| Catalog | `createx-v1.1.0`, same address on every network |
| `BasicFactory` | `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8` |
| `BasicAccount` | `0xcd82b509a099b69e612ebc8c20bbe9f900b17402` |
| `EngineBlox` | `0x3500b5a7b73d691b32cec7bb7346dc16e78808a3` |
| Networks | **Base Sepolia 84532: deployment** (accounts, batches, payments). Base 8453: read-only, for scan history. |
| Mint cost | ~16.2M gas, EOA-only (catalog records 16,269,478 observed) |

All addresses live in one file: [`packages/config/src/index.ts`](packages/config/src/index.ts).
`pnpm freshness` re-checks every one of these facts against both chains and the npm registry.

</details>

<details>
<summary><b>Deploy (Vercel)</b></summary>

The web app needs exactly one secret, **server-side only**: `ALCHEMY_API_KEY`, read by `/api/scan` through
`@niyam/config/server-env` (never a `NEXT_PUBLIC_` variable, never sent to the browser). Without it the page loads and
the scan returns a clear 503. No other environment variable is required in production; `NIYAM_RPC_8453` and
`NIYAM_RPC_84532` are optional RPC overrides. No model key is used.

1. Import the GitHub repo in Vercel. **Root Directory:** `apps/web`. Framework preset: Next.js. Enable "Include files
   outside the root directory in the Build Step" (the app imports the workspace packages).
2. **Install command:** `corepack enable && pnpm install --frozen-lockfile` (Vercel detects pnpm from the lockfile).
3. **Build command:** `pnpm build` (runs `next build` in `apps/web`). Output: Next.js default.
4. **Environment variables:** `ALCHEMY_API_KEY` = your Alchemy key, scope Production (and Preview if wanted). Mark it
   sensitive.
5. Node.js version: 22.x.

**Function duration.** `/api/scan` sets `export const maxDuration = 300`, the **Hobby** maximum with Fluid compute
(Vercel docs, Functions → Duration, updated 2026-08-24): large histories need minutes on the provider's free tier. The
route answers with a plain JSON timeout at 280 s, before the platform's own 504 (which the page also handles), and
refuses up front a history estimated to need more provider calls than fit in that time. With
`Accept: application/x-ndjson` it streams each real phase of the scan as it starts, and the page shows them while
waiting. Results are cached by a history fingerprint (nonce and the block of the latest transfer each way): the same
fingerprint serves the stored rulebook, from this instance's memory or Next's data cache. A history too large or too
slow gets a message pointing to the **Try an example** buttons: three pre-scanned results committed in
`apps/web/app/examples.json` (`pnpm examples` regenerates them from the recorded fixtures; a test fails if they
drift). They load with no API call and no Alchemy quota, and each is labelled "pre-scanned on <date>, Base block <N>".

The **/proof** page and the home page's "Proven on-chain" strip read `apps/web/app/proof-data.json`, generated from
`docs/onchain/*.json` and the README's *Who holds what* table by `pnpm proof-data` (a test fails if it drifts). After a
new on-chain run with `--record`, regenerate it and commit.

</details>

## Submission

- Live site: https://niyam-lake.vercel.app (deployed from `main` on Vercel; see [Deploy](#run-it-yourself)).
- [`FEEDBACK.md`](FEEDBACK.md): findings from building on Bloxchain.
- Bloxchain Builder Feedback Form: **not yet submitted**.
- Demo video: script in [docs/VIDEO_SCRIPT.md](docs/VIDEO_SCRIPT.md), runbook in
  [docs/RECORDING_RUNBOOK.md](docs/RECORDING_RUNBOOK.md); recording on 2026-12-05.
