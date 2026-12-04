# Recording runbook — Sat 5 Dec 2026

Everything runs on **Base Sepolia (84532)** against the accounts from the provisioning run of 2026-12-04
(`docs/onchain/provision-84532-2026-12-04T15-05-04-158Z.json`): Vault `0xA6a3…7dA2`, Spend `0xAD67…CfB1`. The script
reads keys from `.env` and prints only truncated addresses and hashes. **Never open `.env` on screen.**

The fixed point of the day: **both clocks release at 20:35:41 / 20:35:43 IST** (15:05:41 / 15:05:43 UTC, by chain
time). `beat3b` and `beat3c` refuse to run before then. Submission closes **Sun 6 Dec, 22:30 IST**.

## Timing plan (IST)

| Time | Do | Notes |
| --- | --- | --- |
| 18:30 | `pnpm freshness` · `pnpm demo preflight` | Expect one NO-GO until funded: *Spend balance for beat 1*. |
| 18:35 | `pnpm demo fund` · `pnpm demo preflight` again | Must print **GO**. `fund` sends from OWNER: Spend gets 3 beats' worth (0.0003 ETH), the Spend broadcaster and guardian get gas. |
| 18:45 | `pnpm dev`; open the tabs (below); set zoom and terminal font | Dry-run the scan of `0x468B…9195` once so it is cached (second scan is instant). |
| 19:00 | Record segments 0:00–1:20 (cold open, scan, review, judge table) | Screen only, no transactions. Retakes are free. |
| 19:30 | Record Beat 1: `pnpm demo beat1` | One tx (~5 s). If you retake, each run pays 0.0001 ETH; `fund` covered 3. |
| 19:40 | Record Beat 2: `pnpm demo beat2` | One reverted tx, nothing moves. Retakes are free apart from gas. |
| 19:50 | Record Beat 3a: `pnpm demo beat3a` | One reverted tx. |
| 20:00 | Record the close (3:15–3:30) | Judge table + empty scan page. |
| 20:25 | `pnpm demo clocks --watch` on screen, recording | Countdown runs to **RELEASED** at ~20:35:43. Record the last 30 s. |
| 20:36 | `pnpm demo beat3b` | Clock 1 → **COMPLETED**. **Must run before beat3c.** |
| 20:38 | `pnpm demo beat3c` (read the warning) then `pnpm demo beat3c --yes` | Clock 2 → the guardian owns the Vault. **Irreversible**: after this the OWNER key cannot act on the Vault. |
| 20:45 | `pnpm demo preflight` | Expected now: Vault owner = guardian, both clocks COMPLETED (the Vault rows still pass). |
| 21:00 → | Edit to 3:30; update README rows 8–9 from "pending" to the approval tx links | Approval tx hashes are printed by beat3b/beat3c. |

If you miss 20:35, nothing expires: the requests stay `PENDING` and can be approved any time after release. Only the
"released now" line of the VO changes to "released this evening".

## Screen order and one line each

Matches [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md) (3:30 total).

| # | Time | On screen | Command | Say (one line) |
| --- | --- | --- | --- | --- |
| 1 | 0:00–0:20 | black, one line of text at a time | — | "They signed a perfectly valid transaction to the wrong address." |
| 2 | 0:20–0:55 | scan page → paste `0x468B…9195` → payees, planted look-alike, template note | — | "Every rule is counted from the chain, including a look-alike someone planted in this history." |
| 3 | 0:55–1:20 | review screen (both batches, full addresses, the not-granted line) → README judge table rows 1–4 → Vault on Basescan | — | "Every call is shown decoded before signing. Two governed accounts on Base Sepolia, minted from my own wallet." |
| 4 | 1:20–1:40 | terminal, then Basescan **Success** | `pnpm demo beat1` | "To someone I've paid before. One signature, no wait. Allowed." |
| 5 | 1:40–2:25 | terminal (highlighted character, **Signature VALID**), then Basescan **Fail** | `pnpm demo beat2` | "Same owner, valid signature, one character off. Reverted on-chain: TargetNotWhitelisted, naming the poisoned address." |
| 6 | 2:25–2:45 | terminal, then Basescan | `pnpm demo beat3a` | "The guardian can't spend: NoPermission. Shared control without a shared key." |
| 7 | 2:45–3:15 | countdown → RELEASED → approvals | `pnpm demo clocks --watch` · `pnpm demo beat3b` · `pnpm demo beat3c --yes` | "Vault payments wait a day. Requested yesterday, released now, approved. And the guardian's recovery, the same." |
| 8 | 3:15–3:30 | README judge table → empty scan page | — | "Niyam proposes the rules from your own history. The account enforces them. It can never move your money." |

## Tabs to open before recording

1. `http://localhost:3000` (the scan page).
2. The README judge table on GitHub (after push) or in the editor's Markdown preview.
3. Vault: https://sepolia.basescan.org/address/0xA6a3304f74D7b62B79b34353be84c099d65C7dA2
4. Spend: https://sepolia.basescan.org/address/0xAD673a9bd9d1879f647cc2bfbBc21682713ECfB1

## Fallback if a transaction is slow or the RPC fails

Each beat waits up to 180 s for its receipt. If a beat hangs, stop recording that take and cut to the recorded
transaction from 2026-12-04, already on Basescan. Keep these tabs open, unfocused:

| Beat | Earlier recorded tx (Base Sepolia) |
| --- | --- |
| 1 · allowed (Spend, provisioning run) | https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a |
| 1 · allowed (proof account) | https://sepolia.basescan.org/tx/0xda8eef32a22cc7e16a6e6f19e18b9d6e5ccc042f7ae36d114e33c1eca5490c21 |
| 2 · look-alike reverted `TargetNotWhitelisted` (proof account) | https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513 |
| 3a · guardian reverted `NoPermission` (proof account) | https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad |
| clock 1 request (Vault payment) | https://sepolia.basescan.org/tx/0xa3b8127e7c5e2fe609bc84e825fe48ce968216d983b0b3cc458cd8cbf54182c7 |
| clock 2 request (guardian recovery) | https://sepolia.basescan.org/tx/0x676fbde47834368565a30fd3514e182525330371510e70196c74618ba239bdfb |

If you use a fallback, say *"recorded yesterday on the same contracts"* in the VO and do not imply the footage is live.
If the public RPC is the problem, set `NIYAM_RPC_84532=<another Base Sepolia RPC>` and re-run `pnpm demo preflight`.

## Never on camera

`.env`, any private key, the terminal scrollback of `pnpm provision`, a full third-party address outside the review
screen.
