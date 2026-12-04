# Demo video script

**Target length:** 3:30, inside the prize's 2–4 minute window. Hard ceiling 4:00.
**Structure:** the three beats of [ARCHITECTURE §2.5](../ARCHITECTURE.md#25-the-demo-is-a-refusal-and-the-refusal-has-a-name),
with a short setup before them and a close after.
**Network:** every on-chain beat runs on **Base Sepolia (84532)**, Niyam's deployment network, and ends on a
`sepolia.basescan.org` page: that page is the evidence. The scan page reads **Base mainnet** history (read-only); say
which is which whenever both are on screen.
**Commands and timing:** [RECORDING_RUNBOOK.md](RECORDING_RUNBOOK.md). Recording day: **Sat 5 Dec 2026**, built around
the two clocks that release at **20:35 IST** (15:05 UTC).

## Before recording

- [ ] `pnpm freshness` passes on the day. Paste the output into the recording notes.
- [ ] `pnpm demo preflight` prints **GO**.
- [ ] The §3.7 figures are re-checked against Scam Sniffer's own report, not the press. If they cannot be verified,
      cut the line. Attribute them on screen as **"Source: Scam Sniffer"**.
- [ ] Every row of the README judge table opens on Basescan.
- [ ] The look-alike in Beat 2 is one we generated from our own payee (last character changed). **Never use a
      stranger's poisoned address.** Say so.
- [ ] Every address on screen is truncated (`0x1234…abcd`), except on the review screen and the Beat 2 side-by-side,
      where the full address with the differing character highlighted *is* the point.
- [ ] Browser zoom 125%, terminal font ≥ 20 pt, notifications off, no other tabs, no `.env` or key on screen.

---

## 0:00–0:20 · Cold open: the wound

**On screen:** black. One line of text at a time.

> One victim lost twelve and a quarter million dollars by copying a look-alike address out of their own transaction
> history. *(Source: Scam Sniffer, January 2026.)*

**VO:**
> They didn't have a weak key. They didn't click a bad link. They signed a perfectly valid transaction to the wrong
> address. Bloxchain says it best: *a valid signature isn't the whole decision.*

## 0:20–0:55 · Authorship: the agent proposes the rulebook

**On screen:** the Niyam page. The line *"The scan reads Base mainnet history… accounts are deployed on Base
Sepolia"* is visible. Paste `0x468B…9195` (a real Base address) and press **Read the rulebook**.

**VO:**
> Recipient allowlists already exist. Safe is shipping one, and Zodiac and Bloxchain have the pieces. Almost nobody
> turns them on, because you'd have to rebuild your own history by hand. Niyam reads it for you.

**On screen:** the rulebook fills in. Point at, in order:
1. **Payees**: the payee with its count and last-seen date.
2. **Hazards**: the planted look-alike pair, differing characters marked, tagged *poison* — never paid.
3. The small note: *"Rationales are template text; model phrasing is off in this build."*

**VO:**
> Every rule is counted from the chain: who you paid twice or more, what you called, and a look-alike someone planted
> in this history. Niyam proposes. It never holds a key.

## 0:55–1:20 · Review, then two accounts

**On screen:** scroll to the review screen: the Vault and Spend batches, full addresses, the verbatim line *"Not
granted to any role: native ETH transfer, token transfer/transferFrom/approve."* Then cut to the README judge table,
rows 1–4, and click the Vault address on Basescan.

**VO:**
> Before anything is signed, every call in every batch is shown, decoded. Two governed Bloxchain accounts on Base
> Sepolia, minted from my own wallet with the official factory: a Vault with a one-day time lock and a guardian, and a
> Spend account for everyday money. No role can move ETH except to the list.

**Caption:** `BasicFactory 0xd0b7…8da8 · @bloxchain/contracts 2.0.0 · Base Sepolia 84532`

## 1:20–1:40 · Beat 1: allowed

**On screen:** terminal, `pnpm demo beat1`. The green **ALLOWED · record COMPLETED** line, then the Basescan link
opened: **Success**.

**VO:**
> From Spend, to someone I've paid before. One owner signature, no wait. Allowed.

## 1:40–2:25 · Beat 2: rejected (the product)

**On screen:** `pnpm demo beat2`. Hold on the two full addresses with the one differing character highlighted, and the
line **Signature VALID — recovers to the legitimate OWNER**.

**VO:**
> Now the attack. Same owner, same key, a valid signature, to an address that differs by one character.

**On screen:** the red **REVERTED ON-CHAIN · TargetNotWhitelisted(0x976F…f520 (the look-alike), niyamPay)**. Open the
Basescan link: **Fail**. Hold three seconds.

**VO:**
> It reverts on-chain, with Bloxchain's own error, and the error names the poisoned address. This isn't a warning you
> can click through. The account refused it. Nothing moved.

## 2:25–2:45 · Beat 3a: the guardian cannot spend

**On screen:** `pnpm demo beat3a` → **REVERTED ON-CHAIN · NoPermission(… (the guardian))**, Basescan link.

**VO:**
> The guardian is a second person, on the Vault's recovery role. They try to spend from the Vault: `NoPermission`.
> Shared control, without a shared key.

## 2:45–3:15 · Beat 3b/3c: review before settle, then recovery

**On screen:** `pnpm demo clocks` — both requests **PENDING**, requested yesterday, releaseTime 20:35 IST, the
countdown reaching **RELEASED**. Then `pnpm demo beat3b` → **COMPLETED · waited one day**. Then
`pnpm demo beat3c --yes` → **RECOVERED · Vault owner is now the guardian**.

**VO:**
> Vault payments wait a day, so there is always time to look and cancel. This one was requested yesterday; it
> releases now, and I approve it. And the guardian's recovery, also requested yesterday, also waited its day. Approved:
> the guardian now owns the Vault.

## 3:15–3:30 · Close

**On screen:** the README judge table, every row linked. Then the scan page with an empty input.

**VO:**
> Niyam proposes the rules from your own history. The account enforces them. Niyam can never move your money. Paste
> your own address: no wallet needed.

---

## Honesty constraints for the edit

- Do **not** say "every token" or "any payment". The refusal covers **native ETH to EOA payees**. If a caption is
  needed: *"ETH payments; ERC-20 recipients are not enforced by the guard."*
- Do **not** say "caps" or "spending limit". There is no on-chain cap.
- Do **not** say rule changes wait a day. They don't; they need two keys.
- Do **not** say an AI or a model judges or writes rules. The rulebook is computed; model phrasing is off.
- Do **not** mention a watcher or verdicts. It was cut.
- Do **not** say "Base" for the accounts without "Sepolia". The scan reads Base mainnet; the accounts are on Base Sepolia.
- Do **not** show a `FAILED` record as a refusal. A refusal is a reverted transaction.
- If a clock beat is filmed late, do not cut the footage to imply it executed sooner than its releaseTime.
