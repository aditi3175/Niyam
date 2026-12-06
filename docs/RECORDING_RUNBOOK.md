# Recording runbook

How to prepare and record the demo. What is on screen and what is said: [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md), clips 1–10.
Everything on-chain is **Base Sepolia (84532)**.

## Never on camera

`.env`, any private key or seed phrase, a wallet's export or "show private key" screen, the terminal scrollback of
`pnpm provision`. The demo scripts print truncated addresses and hashes only.

## Today's preflight: which clips run live

`pnpm demo preflight` (read-only; it sends nothing), 2026-12-06 08:29 UTC:

| Check | Result | Means |
| --- | --- | --- |
| Spend account, Spend broadcaster, OWNER | funded; Spend owner = OWNER; 4 payees; beat 1 payee listed, beat 2 look-alike not listed | **Clips 4 and 5 run live** (`beat1`, `beat2`). Neither needs a GO. |
| Clocks 1 and 2 | both `COMPLETED` on 2026-12-05 | The one-day wait is shown from **recorded links** (clip 6). |
| Vault owner | `0x76F3…0090`, the guardian (clock 2 was the guardian's recovery) | `beat3a` (guardian tries to spend) and `cancel` would no longer show what the script says. **Don't run them.** Clip 6 uses recorded links. |
| GUARDIAN balance | 0.000498598 ETH, under the 0.0005 target | The only NO-GO. Only `beat3a`/`beat3c` use it, and they aren't run. |

Run `pnpm demo preflight` once more before recording. The Spend rows must pass. Then send nothing except
`pnpm demo beat1` and `pnpm demo beat2`.

## Tabs to open, in clip order

| Clip | Tab |
| :-: | --- |
| 2, 10 | https://niyam-lake.vercel.app |
| 3, 10 | the README judge table: https://github.com/aditi3175/Niyam#judge-table--base-sepolia-84532 |
| 4–5 | a terminal in the repo, font ≥ 20 pt; Basescan opens from the links it prints |
| 6 | guardian refused: https://sepolia.basescan.org/tx/0xd5e458f9aeae9e75491e9d5999b73b6d074c76618df36efb8fa2ccfd6dfe3dad |
| 6 | Vault request: https://sepolia.basescan.org/tx/0x4bb6d2864e4cc8f874d238ed353da1a6bbd9a7d72835a2df16b068633d3fc942 |
| 6 | cancelled: https://sepolia.basescan.org/tx/0x536f94226bb3ffdabd09e1e73ad1f466df036487456b8a9b6187c208bd7869db |
| 6 | clock 1 approved after the wait: https://sepolia.basescan.org/tx/0x8d1d5f3b1b432f3ff6c3fd18d03d94785aa16fb1712e9e8445e1b4d9fdcb4fd7 |
| 7 | https://niyam-lake.vercel.app/proof#agent |
| 7 | A3 approve refused: https://sepolia.basescan.org/tx/0x7d87a5817eb849a74cf97658cbffc4c0b17f02ca07ce08d2ff952656bd39252d |
| 8 | your recording of run 2; Vault guard batch: https://sepolia.basescan.org/tx/0x4c7931f4425cd844f870bd58bb8d659f01b1a67bf9ead3b2773ff42ebd30c9b4 · Spend guard batch: https://sepolia.basescan.org/tx/0xb4004b81d0534ef6d214a2d375f9cdacd917fd7fa96086267438d6dfd79cc31a |
| 9 | https://niyam-lake.vercel.app/provision (scroll to the bottom) |

**If beat 1 or 2 hangs** (each waits up to 180 s for its receipt), stop that take and use the recorded transaction
instead. Say *"recorded on 4 December, same contracts"* and don't imply it's live:
allowed https://sepolia.basescan.org/tx/0xf2136bdeb712fc3c7d3f48d6aa3960d0840ba2090c48651be538ccad79682d3a ·
look-alike refused https://sepolia.basescan.org/tx/0xc3713cc8846e8d1189d3f870652ae05b123ead8177cac25ebdc769bd1d899513.
If the public RPC is the problem, set `NIYAM_RPC_84532=<another Base Sepolia RPC>` and run preflight again.

## Screen and recorder settings

- Windows **Focus** on (no notifications). Close other apps and tabs. Browser zoom 125%, one window.
- **OBS Studio:** Settings → Video: base and output 1920×1080, 30 fps. Output: recording format **MP4**, quality "High".
  Sources: **Display Capture** plus a mic. Use a headset mic if you have one. Check the level meter peaks in the
  yellow, not the red.
- **Or Clipchamp** (built into Windows 11): Record & create → Screen and camera → screen only.
- **Edit in Clipchamp:** add the clips in order, cut the pauses, add the captions from the script, check the total is
  **≤ 4:00**, then Export → **1080p**.

## Record one clip at a time

1. Practise the clip once out loud with a timer.
2. Start recording, wait 1 s, do the clip, wait 1 s, stop. Name the file `01-opening.mp4`, `02-scan.mp4`, …
3. Watch it back. Redo only that clip if needed. Screen-only clips are free to redo. A redo of clip 4 pays the Spend
   account 0.0001 ETH again (it holds 0.001 ETH); a redo of clip 5 costs only gas.
4. Recording order can differ from the final order: clips 4 and 5 (live) first, while the RPC is quiet, then the rest.

## After the upload

1. Upload to YouTube as **Unlisted**. Open the link in a private window to check it plays.
2. Put the link in the submission form.
3. In README → *Submission*, replace the line "Demo video: … recording on 2026-12-05" with the YouTube link, commit,
   and push.
