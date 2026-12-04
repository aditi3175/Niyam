# Demo video script

**Target length:** 3:30, which is inside the prize's 2–4 minute window. The hard ceiling is 4:00.
**Structure:** the three beats of [ARCHITECTURE §2.5](../ARCHITECTURE.md#25-the-demo-is-a-refusal-and-the-refusal-has-a-name),
in that order, with a short setup before them and a close after.
**Network:** Base (8453). Every on-chain beat ends on a Basescan page, and that page is the evidence.

## Before recording

- [ ] `pnpm freshness` passes on the day of recording. Paste the output into the recording notes.
- [ ] The §3.7 figures are re-checked against Scam Sniffer's own report, not the press. If they cannot be
      verified, cut the line. Attribute them on screen as **"Source: Scam Sniffer"**.
- [ ] Every row of the README judge table is filled in, and every explorer link opens.
- [ ] The on-chain spike (ENFORCEMENT_FINDINGS §6) has passed. In particular, step 4 must revert
      `TargetNotWhitelisted(lookalike, niyamPay)`.
- [ ] The guardian's recovery **request** was sent at least one day before recording, so the approval can
      be shown on camera (see Beat 3).
- [ ] The look-alike address comes from a real history used in the demo and differs by one character.
      **Never use a stranger's poisoned address.** Use a pair we generated, and say so.
- [ ] Browser zoom is 125%, notifications are off, no other tabs are open, and the wallet holds only demo
      funds.

---

## 0:00–0:25 · Cold open: the wound

**On screen:** black. One line of text at a time.

> One victim lost twelve and a quarter million dollars by copying a look-alike address out of their own
> transaction history. *(Source: Scam Sniffer, January 2026.)*

**VO:**
> They didn't have a weak key. They didn't click a bad link. They signed a perfectly valid transaction to
> the wrong address. Bloxchain says it best: *a valid signature isn't the whole decision.*

## 0:25–1:00 · Authorship: the agent writes the rulebook

**On screen:** the Niyam landing page. Paste a real address and press **Read the rulebook**.

**VO:**
> Recipient allowlists already exist. Safe is shipping one, and Zodiac and Bloxchain have the pieces. Almost
> nobody turns them on, because you'd have to rebuild your own history by hand. Niyam does it for you.

**On screen:** the rulebook fills in. Point at, in order:
1. **Payees**: *"paid 14 times, last seen 3 days ago."*
2. **Hazards**: a look-alike pair highlighted, with the differing character marked.

**VO:**
> Payees you've actually paid, contracts you've actually called, and a look-alike already in this history.
> The agent proposes. It never holds a key.

## 1:00–1:25 · Provisioning, in brief

**On screen:** the review diff. Quick cuts: mint Vault, mint Spend, sign the guard-config batch. End on the
batch transaction on Basescan.

**VO:**
> Two governed Bloxchain accounts, minted from my own wallet with the official factory: a Vault with a one-day
> time lock and a guardian, and a Spend account for everyday money. I approve the rulebook as one guard-config
> batch. Every payee on it came from my own history.

**Caption:** `BasicFactory 0xd0b7…8da8 · @bloxchain/contracts 2.0.0`

## 1:25–1:55 · Beat 1: allowed

**On screen:** from Spend, pay a known payee 0.001 ETH. Sign in the wallet. Cut to Basescan showing
**Success**, then to the account record showing status `COMPLETED`.

**VO:**
> Paying someone I pay every week, from Spend. One signature, no wait. Allowed.

**Caption:** README judge table, row 4.

## 1:55–2:45 · Beat 2: rejected (the product)

**On screen:** the same flow. Paste the look-alike: one character different from a real payee. Show both
addresses stacked with the differing character highlighted. Sign with the **legitimate owner key**.

**VO:**
> Now the attack. Same owner, same key, a valid signature, to an address that differs by one character.

**On screen:** the wallet confirms. Cut to Basescan: **Fail**, with the revert decoded as
`TargetNotWhitelisted(0x…lookalike, niyamPay)`. Hold this frame for three seconds.

**VO:**
> It reverts on-chain, with Bloxchain's own error, and the error names the poisoned address. This isn't a
> warning you can click through. The account refused it. And the watcher had already flagged this pair as a
> hazard when we wrote the rulebook.

**Caption:** README judge table, row 5.

## 2:45–3:20 · Beat 3: guardian rejected, then guardian recovery

**On screen:** switch the wallet to the **guardian**. Try to spend from the Vault. Basescan: reverts
`NoPermission`.

**VO:**
> The guardian is a second person, on the Vault's recovery role. They can't spend: `NoPermission`. Shared
> control without a shared key.

**On screen:** cut to the guardian's recovery request (sent ≥ 1 day earlier), status `PENDING` with its
`releaseTime`. Then approve it on camera. The record goes to `COMPLETED`.

**VO:**
> What they *can* do is recover the account. That's time-locked too: requested yesterday, released today.
> Allowed.

**Caption:** README judge table, rows 6 and 7.

## 3:20–3:35 · Close

**On screen:** the README judge table, all seven rows linked. Then the landing page with an empty input.

**VO:**
> Niyam can propose, and it can refuse. It can never move your money. Paste your own address. No wallet
> needed.

---

## Honesty constraints for the edit

- Do **not** say "every token" or "any payment". The refusal covers **native ETH to EOA payees**. If a
  caption is needed: *"ETH payments; ERC-20 recipients are not enforced by the guard."*
- Do **not** say "caps" or "spending limit". There is no on-chain cap.
- Do **not** say rule changes wait a day. They don't (FEEDBACK item 7).
- Do **not** show a `FAILED` record as a refusal. A refusal is a reverted transaction.
- If Beat 3's recovery cannot be pre-requested, show the `PENDING` request and say *"released after one
  day"*. Do not cut the footage to imply it executed sooner.
