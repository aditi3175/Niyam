# Demo video script

**Length:** 3:50, hard limit 4:00. **What is on screen and what is said, clip by clip.** How to prepare, which tabs to
open and how to record: [RECORDING_RUNBOOK.md](RECORDING_RUNBOOK.md).

Every account in this video is on **Base Sepolia (84532)**. The scan reads **Base mainnet** history, read-only.

## Clip table: the final read-aloud script

Read the **Say** column word for word. It reuses the lines already recorded from the earlier script wherever they are
still true; only clips 8 and 9 are new. About 375 words, roughly 2:30 of speech, so the holds on screen fit in 3:50.

| # | Time | On screen | Say |
| :-: | --- | --- | --- |
| 1 | 0:00–0:20 | Black, one line at a time. Caption: **Source: Scam Sniffer, via Decrypt / Cointelegraph** | "One victim lost twelve and a quarter million dollars by copying a look-alike address out of their own history. They didn't have a weak key. They didn't click a bad link. They signed a perfectly valid transaction to the wrong address." |
| 2 | 0:20–0:45 | Home → **Poisoning case** → the payees, then the planted look-alike | "Niyam reads your history and proposes rules. Every rule is counted from the chain: who you paid twice or more, what you called, and a look-alike someone planted in this history. No AI model decides. Niyam proposes. It never holds a key." |
| 3 | 0:45–1:05 | The review screen → README judge table, rows 1–4 | "Before anything is signed, every call in every batch is shown, decoded. Two Bloxchain accounts on Base Sepolia, minted from my own wallet with the official factory: a Vault that waits a day, with a guardian, and a Spend account for everyday money." |
| 4 | 1:05–1:20 | Terminal `pnpm demo beat1` (live) → Basescan **Success** | "From Spend, to someone I've paid before. My signature, my own Spend broadcaster submits. Allowed." |
| 5 | 1:20–1:55 | Terminal `pnpm demo beat2` (live): hold on the one-character difference and **Signature VALID** → Basescan **Fail**, `TargetNotWhitelisted` | "Now the attack. Same owner, same key, a valid signature, to an address that differs by one character. It reverts on-chain, and the error names the poisoned address. Not a warning you can click through: the account refused it. Nothing moved." |
| 6 | 1:55–2:25 | Recorded Basescan pages: guardian refused → Vault request → cancelled → clock 1 approved after the one-day wait | "The guardian, a second person on the recovery role, tries to spend: NoPermission. Every Vault payment waits a day. That day is for this: I change my mind, and cancel it. Nothing moved. This one I kept: requested on the fourth, released on the fifth, and I approved it. The guardian's recovery also waited its day: the guardian now owns the Vault." |
| 7 | 2:25–2:55 | `/proof`, the agent section: A1 **PENDING** with its release time → A3 refused on Basescan → A7 cancelled → A9 refused | "My own agent holds one key with one permission: it can ask to pay someone I've paid before. That request waits a day for me. It can't pay a look-alike, approve itself, cancel, change the rules or send ETH out. And once I remove it, it can't even ask. Your agent can ask. Only you can pay." |
| 8 | 2:55–3:20 | My recorded Rabby run on the live site: mint (gas limit 16,777,216) → sign → submitted by the broadcaster → **Protected**. Caption: **Live site, Rabby wallet, Base Sepolia** | "On the live site, from a Rabby wallet: I mint both accounts, sign the rules, and a separate broadcaster submits them. Read back: Protected." |
| 9 | 3:20–3:35 | `/provision` → **Check an account already provisioned** → **Read back** → **Protected** | "Anyone can check our accounts. No wallet needed: Protected." |
| 10 | 3:35–3:50 | README judge table → the empty scan box | "Niyam proposes the rules from your own history. The Bloxchain account enforces them. Niyam holds no key and can never move your money. Paste your own address: no wallet needed." |

## Clip notes

**1 · Opening.** Text only, white on black. Keep the source caption on screen for the whole clip.

**2 · Scan.** The Poisoning case is pre-scanned. Its label says so; do not call it live. Point at a payee with its
count, then at the planted look-alike, with the differing characters marked.

**3 · Review.** Scroll the review screen past both batches and the line *"Not granted to any role: native ETH transfer,
token transfer/transferFrom/approve."* Then show judge table rows 1–4. Caption:
`BasicFactory 0xd0b7…8da8 · @bloxchain/contracts 2.0.0 · Base Sepolia 84532`.

**4 · Beat 1, live.** Spend pays its listed payee `0x976F…F523`. Owner signs, the Spend broadcaster submits. End on the
Basescan page showing **Success**.

**5 · Beat 2, live.** The same owner signs a payment to `0x976F…f520`, one character away from the payee. Hold 2 s on
the two addresses and on **Signature VALID**. Then the red `TargetNotWhitelisted` line, then Basescan **Fail**. Hold
2 s.

**6 · Guardian, wait, cancel (recorded links only).** Caption: **Recorded on Base Sepolia, 4–5 Dec**.
- The guardian tries to spend (proof account, same contracts and roles): `NoPermission`
  [`0xd5e4…3dad`](https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad).
- A Vault payment is requested and then cancelled before release, so nothing moves:
  [`0x4bb6…c942`](https://sepolia.basescan.org/tx/0x4bb6d2864e4cc8f874d238ed353da1a6bbd9a7d72835a2df16b068633d3fc942) →
  [`0x536f…69db`](https://sepolia.basescan.org/tx/0x536f94226bb3ffdabd09e1e73ad1f466df036487456b8a9b6187c208bd7869db).
- Clock 1: requested
  [`0xa3b8…82c7`](https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7),
  released 2026-12-05 15:05:41 UTC (20:35:41 IST), approved by the owner at 15:06:43 UTC (20:36 IST)
  [`0x8d1d…4fd7`](https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7).

**7 · Your agent.** Caption: **Custom role `AGENT_REQUESTER` · permission: request only
(`EXECUTE_TIME_DELAY_REQUEST`)**. Your agent holds no Owner, Broadcaster or Recovery role.
- A1, its request to the listed payee: **PENDING**, release 2026-12-07 00:14:07 UTC (05:44:07 IST)
  [`0x21e7…8d13`](https://sepolia.basescan.org/tx/0x21e7eb8d75942af619a1166b0b6467a48984f28cfcb1025d69a9d5db258e8d13).
- A3, it tries to approve its own request: `NoPermission`
  [`0x7d87…252d`](https://sepolia.basescan.org/tx/0x7d87a5817eb849a74cf97658cbffc4c0b17f02ca07ce08d2ff952656bd39252d).
- A7, it asks again and the owner cancels: request
  [`0xc679…5794`](https://sepolia.basescan.org/tx/0xc67971e58d21f6c286eba633082b5347f72acbeeeb06584f9c6f3c927a985794) →
  cancel [`0x6eb7…228d`](https://sepolia.basescan.org/tx/0x6eb74323a18b918f3d4f98cc93b30fd006345514a8aea46027a08e9893cf228d).
- A9, the owner removes it
  [`0xe7fe…b557`](https://sepolia.basescan.org/tx/0xe7fe8494839a8e20c1cdba7fb0fd8c31d0da7839f0df4c03d7addb7263c6b557)
  and its next request is refused, `NoPermission`
  [`0xe1a5…1161`](https://sepolia.basescan.org/tx/0xe1a51fa706e4f199ca925630a793ac70977c9dd054f02101b0ac2192c6361161).

If you record after A1's release time, say "it waited its day", not "it is waiting".

**8 · Provision, Rabby, live site.** This is your own recording of run 2 (ENFORCEMENT_FINDINGS §9). Show the gas limit
**16,777,216** in Rabby's confirm screen, then the signing, then the submitted batches on Basescan: Vault guard
[`0x4c79…c9b4`](https://sepolia.basescan.org/tx/0x4c7931f4425cd844f870bd58bb8d659f01b1a67bf9ead3b2773ff42ebd30c9b4)
and Spend guard
[`0xb400…c31a`](https://sepolia.basescan.org/tx/0xb4004b81d0534ef6d214a2d375f9cdacd917fd7fa96086267438d6dfd79cc31a),
both `COMPLETED`. End on **Protected**. A page read-back clicked before submission says "Not protected yet"
(correct then, since the batches were not on-chain yet), so don't end on it. If your recording has only that one, end
on the wallet-free check with run 2's Vault `0x420b…311b` and Spend `0x3E70…70d3`.

**9 · Anyone can check.** The box is prefilled with run 1's Vault `0x0Fdd…7C12` and Spend `0xf19a…A9D3`. Click
**Read back**; both say **Protected**. No wallet is connected.

**10 · Close.** The judge table scrolled once, then the empty scan box. Last frame: the scan box with the cursor in
it.

## Facts this script relies on

| Fact | Value | Source |
| --- | --- | --- |
| Totals the site shows | 70 steps on-chain, 0 failed, 30 refused, 4 runs | `apps/web/app/proof-data.json` (`pnpm proof-data`) |
| The runs | proof run 2026-12-04 · run with your agent 2026-12-06 · browser-wallet runs, MetaMask and Rabby, 2026-12-06 | the same |
| A1's release | 2026-12-07 00:14:07 UTC = 05:44:07 IST | `docs/onchain/agent-proof-84532-2026-12-06T00-13-55-264Z.json` |
| Clock 1 | released 2026-12-05 15:05:41 UTC, approved 15:06:43 UTC | `docs/onchain/clock-84532-1-2026-12-05T15-06-43-207Z.json` |
| Browser run 1 | MetaMask; mints sent from the page on localhost because MetaMask's relay failed on the live site | `docs/onchain/browser-provision-84532-2026-12-06.json` |
| Browser run 2 | Rabby, all on the live site; 2 reverted attempts at Rabby's own gas limit 150,000, then 16,777,216 set by hand | `docs/onchain/browser-provision-84532-2026-12-06-rabby.json` |
| FEEDBACK 14 | a request-only role needs a handler grant that can never be removed | [FEEDBACK.md](../FEEDBACK.md) |
| FEEDBACK 15 | removing your agent stops new requests; its pending ones stay approvable until you cancel them | the same |
| FEEDBACK 16 | the mint needs the whole 16,777,216 per-transaction gas cap; MetaMask's relay could not send it from the live site, and Rabby needed it set by hand | the same |

## Never say

- **"every token" or "any payment".** Say **"ETH payments"**. Token recipients are not enforced by the guard.
- **"spending limit" or "cap".** There is no on-chain cap.
- **"rule changes wait a day".** They don't wait; they need **two keys**.
- **"AI decides"** or "a model writes the rules". The rules are computed.
- **"Base" alone for the accounts.** Say **Base Sepolia**. Only the scan reads Base mainnet.
- **"Agent" only ever means *your* agent**, never Niyam and never a broadcaster. Never use "relayer". Never pair "payment" with
  "agent".
- Don't show a `FAILED` record as a refusal; a refusal is a reverted transaction. Don't cut recorded footage so it
  looks live or sooner than its release time.
