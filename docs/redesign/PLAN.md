# Niyam web redesign: plan

Status: **for approval. No code has been changed.**
Written 2026-12-05 from a read of every page and component in `apps/web/app`, `proof-data.json`,
`examples.json`, the reader, and three timed live scans (below).

Every number on the site keeps coming from a data file, never typed into a page:

| Shown as | Source |
|---|---|
| 37 steps, 0 failed | `proof-data.json` → `run.steps`, `run.failed` |
| 24 refused | `REFUSED_ATTEMPTS` (1 look-alike + 15 bypass + 6 one-key + 2 guardian rows, all `reverted`) |
| 6 of 6 one-key attempts | `proof-data.json` → `groups[rules]`, rows 3g, 3h-1..3, 3i-1..2 |
| 0 keys held by Niyam | `who.rows[Authoring agent]` → "no key, no role, no funds" |
| payee / look-alike pair (proof) | `proofAccount.payee`, `proofAccount.lookalike` |
| real Base look-alike pair | `examples.json` → `base-real-lookalike` hazard (120 payments vs 0) |
| every scan number | the live scan, or the example's recorded scan |

---

## 1. Page map

| Route | What it is for, in one line |
|---|---|
| `/` | Understand Niyam in 5 seconds, then scan an address. |
| `/scan/[network]/[address]` | What Niyam found in one address's history (live scan, or a labelled example). |
| `/scan/[network]/[address]/setup` | Review what you would sign, then mint your Vault and Spend accounts. |
| `/proof` | Every on-chain proof step, with its Basescan link. |

**Redirects** (permanent, so old links and the README keep working):

| Old | New |
|---|---|
| `/?address=X&network=N` | `/scan/N/X` |
| `/?example=base-real-lookalike` (and the other 2 ids) | `/scan/base/<that example's address>` |
| `/provision` | `/` |
| `/provision?address=X&network=N` | `/scan/N/X/setup` |
| `/provision?example=<id>` | `/scan/base/<that example's address>/setup` |

**Examples on the scan route.** The three examples are real Base addresses. Opening
`/scan/base/<example address>` shows the recorded result at once, with an "Example" badge and a
**Scan it live** button. That button opens the same URL with `?live=1`, which runs a real scan.
Typing an example address into the form also goes to `?live=1`, because typing means you want a
live result. Both URLs are shareable and survive a reload.

**Nav:** `Niyam` (home) · `Proof` · `GitHub`. "Provision" and "Scan" are removed. The home page is
the scan.

---

## 2. Headline: pick one

All three are true for this build: payments in ETH, enforced by the account on Base Sepolia, with
the look-alike refused despite a valid owner signature (step 3b).

1. **"Pay only who you pay. Everything else is refused."**
   Matches the proof card the site already has ("Pay only who you pay."). "Refused" is the word
   the proof uses.
2. **"Your payees only. Even your signature can't send elsewhere."**
   This says the strongest claim (3b, 3d-1..14) in one line.
3. **"Pay the people you pay. A look-alike is refused on-chain."**
   This is the most concrete: it names the threat.

**Recommended: 1.** Its supporting line carries the scope:
*"ETH payments, enforced by the account itself on Base Sepolia."*

The kicker stays as it is: **niyam (Sanskrit): rule, discipline, a rule kept**.

---

## 3. Copy deck

Every visible heading, line and label. `[data]` means the value is read from a data file or the
scan. Nothing else is on the page.

### 3.1 Site-wide

- **Nav:** Niyam · Proof · GitHub
- **Footer:** ETH payments only · Niyam can propose, never move money · Enforced by a
  [Bloxchain](https://bloxchain.app/) account on Base Sepolia
- **Browser title:** Niyam: pay only who you pay
- **Social card title:** Niyam: pay only who you pay. Everything else is refused.
- **Social card description:** Paste an address. Niyam turns its history into rules your account
  enforces.

### 3.2 Home `/`

**① Hero**
- Kicker: niyam (Sanskrit): rule, discipline, a rule kept
- Wordmark: नियम (large)
- H1: **Pay only who you pay. Everything else is refused.** (or the option you pick)
- Line: ETH payments, enforced by the account itself on Base Sepolia.
- Input placeholder: Paste a Base address (0x…)
- Network select: Base · Base Sepolia
- Button: **Scan**
- Chips label: Or open an example:
- Chips: **Poisoning case** `0x468B…9195` · **Active trader** `0x2B9e…CCde` · **Quiet wallet** `0xf8a3…25a8`
- Chip tooltip (hover only): the example's existing one-line blurb

There is no diagram in the hero. The current animated guard diagram is replaced by sections ② and ④.

**② The problem**
- H2: **The look-alike trap**
- Line: A scammer plants an address that looks like your payee.
- Diagram A (see §4).
- Diagram caption: A real pair, from a real Base wallet's history.

**③ The fix**
- H2: **Niyam writes your rules**
- Line: The account enforces them. Niyam holds no key.
- Diagram B, a 3-step strip:
  1. **Reads your history**
  2. **Lists who you pay**
  3. **Refuses everything else**: even with your signature

**④ The proof**
- H2: **Proven on Base Sepolia**
- Line: Real transactions. Open any one on Basescan.
- Diagram C: **[24] tried. [24] refused.** Small link: See every attempt →
- Diagram D: **One key can't change the rules.** Small links: see the transaction ↗ (one per key)
- Diagram E: **The look-alike payment: refused.** Small links: allowed ↗ · refused ↗
- Below the diagrams: **[37] steps · [0] failed** · Full proof →

**⑤ Closing call to action**
- H2: **Check your own address**
- Line: Read-only. No wallet needed.
- Button: **Scan an address** (scrolls up to the input and focuses it)

### 3.3 Scan result `/scan/[network]/[address]`

- Back link: ← New scan
- H1: **What Niyam found**
- Sub line: `[0x468B…9195]` on [Base] · full history to block [66,014,750]
- Example badge (examples only): **Example** · recorded [2026-12-04], block [66,014,750] · button **Scan it live**
- Progress during a live scan. These are real steps streamed from the server (§6), each ticked as it finishes:
  - Reading payments…
  - Finding missed transactions…
  - Checking who you paid…
  - Checking apps and approvals…
  - Writing your rules…
  - plus a running timer: [12] s
- **Answer:** 4 number tiles, all from the scan:
  - **[1]** payees allowed
  - **[2]** apps need your tick
  - **[1]** look-alikes refused
  - **[0]** token risks
- H2: **Where your money can go**: Diagram F (the existing rulebook lanes, simplified)
- H2: **Who you paid**: Diagram G (the existing payments bar chart)
- Look-alike card (only if one was found):
  - H2: **Planted look-alike found**
  - Line: Same start, same end. Never paid. Never proposed.
  - The pair, with the differing characters highlighted
- Primary button: **Set up these rules →**
- Secondary button: **Copy link**
- Folded **Full rulebook**: payees, apps, other look-alikes, risks (the content of today's rulebook view)
- Folded **What was read**: coverage and notes (as today)
- Errors: plain one-liners, as today, each with the example chips under it. One new case:
  - **This history is too large to scan here.** [N] transactions would take about [M] minutes on the free tier.

### 3.4 Setup `/scan/[network]/[address]/setup`

- Back link: ← Back to results
- H1: **Set up your two accounts**
- Line: On Base Sepolia, from your own wallet. Niyam never holds a key.
- Note: Not needed to judge Niyam: the deployed accounts are on [Proof](/proof).
- Diagram H: two accounts
  - **Vault**: savings · every payment waits one day · [1] payees
  - **Spend**: everyday · no wait · [4] payees
- H2: **1 · Check what you'll sign**: the existing review screen, unchanged inside, folded except its summary line
- H2: **2 · Mint and sign**: the existing provisioning flow with its 6 tracked steps, renamed:
  1. Connect your wallet
  2. Name your other keys
  3. Mint the Vault
  4. Mint Spend
  5. Sign both rule sets
  6. Check on-chain

  The flow's logic, saved state and wallet reconnect stay as they are.

### 3.5 Proof `/proof`

- H1: **[37] steps. [0] failed.**
- Line: [24] attempts refused by the account. Each links to Basescan.
- Small facts line: Run [2026-12-04 13:06] UTC · Proof account `[0x9bef…9F50]` ↗ · Vault ↗ · Spend ↗

Sections. Each has a 2–5-word heading, one line, then a visual. Every row keeps its Basescan link.

1. **What got through**: A listed payee, signed by the owner, is paid.
   Table: Step · What · Result · tx ↗ (rows: spend-pay, 3a)
2. **What was refused**: Every other way out, tried and refused.
   Diagram C (large), then one table per group: Step · What was tried · Refused with · tx ↗
   - The look-alike (1)
   - Other routes out (15)
   - One key alone (6), plus the read-back row and the "not run, by design" row, shown grey and unlinked as today
   - The guardian (2)
3. **Who holds which key**: No key alone can change the rules.
   Diagram D, then a table: Who · Holds · Can · Cannot (with tx ↗)
4. **Time-locked payments**: Nothing moves until the lock ends and the owner approves.
   Timeline (as today) plus a table: Request · Releases (UTC · IST) · Status, read live · tx ↗
5. **Setup steps**: Mint, fund, rule sets and read-backs.
   Table (the "other" group, 10 rows, including the contract-payee finding)

Technical words (`TargetNotWhitelisted`, `niyamPay`, selectors, `BROADCASTER`) stay, but only
inside table cells and `<code>`, never in a heading or a section's line.

---

## 4. Diagrams

All are inline SVG or HTML/CSS, static, with at most a fade-in. Each is drawn as a narrow version
for under 30rem, so its text stays at least 12px on a 320px phone.

**Colours:** amber (`--accent`) for brand and emphasis, green for allowed, red for refused. Nothing
else. Every state also carries a mark (✓ / ✕) and a word, never colour alone.

**A · The look-alike trap** (home ②). Data: `examples.json` → `base-real-lookalike` hazard.
```
  You paid           0x25B9d1…a016d   ✓  120 payments
                     ^^^      ^^^^^
  Then this appeared 0x25B5fF…a016d   ✕  never paid
                     same start · same end
  Copy the wrong one → sign → the money is gone
```
The shared characters are amber-underlined, and the differing ones are dimmed. The last row is
the generic risk, worded as "if you copy…", not as something that happened.

**B · How Niyam works** (home ③). No data.
```
 [ ◷ history ] ──→ [ ☰ your payees ] ──→ [ ▮ wall ✕ ]
  Reads your        Lists who            Refuses everything else
  history           you pay              even with your signature
```
It is horizontal from 768px and stacks vertically on phones.

**C · 24 tried, 24 refused** (home ④, and large on /proof). Data: `REFUSED_ATTEMPTS` and the
refused rows.
```
 24 tried   ■■■■■■■■■■■■■■■■■■■■■■■■   → 24 refused ✕
            look-alike ▏other routes ▏one key ▏guardian
                 1          15           6        2
```
One square per transaction. Each square links to its Basescan transaction and is labelled with
its step id. Group labels sit under the squares.

**D · Keys** (home ④, and /proof). Data: the `rules` group and the `allowed` and `other` group
rows 2a/2b.
```
  🔑 owner alone        ──✕ refused      (3g ↗)
  🔑 broadcaster alone  ──✕ refused ×3   (3h ↗)
  🔑 guardian           ──✕ refused ×2   (3i ↗)
  🔑+🔑 owner signs, broadcaster submits ──✓ rules set (2a ↗)
```
"Two keys → allowed" is linked to step 2a, which is real. The two-key look-alike step was not run,
and the diagram does not claim it was.

**E · The look-alike payment** (home ④). Data: `hero.allowed`, `hero.refused` and `proofAccount`.
```
  0xC865…fd43  listed payee   ✓ paid      ↗
  0xC865…fD40  look-alike     ✕ refused   ↗
  Owner's valid signature. Money moved: 0.
```

**F · Where your money can go** (scan result). Data: the scan. This is today's `RulebookDiagram`
with fewer words in each lane: an address plus ✓ / ☐ / ✕. On phones it is a list.

**G · Who you paid** (scan result). Data: the scan. This is today's `PayeeChart`, unchanged, shown
for 2 or more rows.

**H · Two accounts** (setup). Data: the review of this scan.
```
 ┌ Vault ───────────┐   ┌ Spend ───────────┐
 │ savings          │   │ everyday         │
 │ waits 1 day ⏱    │   │ no wait          │
 │ [1] payees       │   │ [4] payees       │
 └──────────────────┘   └──────────────────┘
```

---

## 5. What gets removed or moved

| Today | Becomes |
|---|---|
| Animated guard diagram in the hero | Removed. Its message moves to ② and ⑤ as static diagrams. |
| Stats row with count-up numbers | Diagrams C and D, with static numbers |
| "Proven on-chain" 3-card strip | Diagrams C, D and E |
| "Scope" fold on home | The footer line, plus the result page's "What was read" fold |
| "Enforced on-chain by a Bloxchain BasicAccount guard" line | The footer, without "BasicAccount guard" |
| `/provision` page and its "How it works" step popups | The `/setup` page and Diagram H. `/provision` redirects. |
| The scan result inline on home | Its own URL, `/scan/…` |
| /proof: Fortress diagram, key animation, step chips with popups, Devanagari section numbers | Diagrams C and D plus plain tables. Every row and link is kept. |
| 5 font families | 3: Instrument Sans (all text), JetBrains Mono (addresses), Yatra One (the नियम wordmark only) |
| 35 font sizes, many 12–14px | 6 steps (§7) |

Nothing in `docs/onchain/`, `scripts/` or the evidence changes. `proof-data.json` and
`examples.json` stay generated as they are.

---

## 6. Scan speed

### 6.1 Measured (2026-12-05, read-only, real Alchemy free tier)

| Example | Live site, end to end | Local read, timed per request | HTTP requests | JSON-RPC calls |
|---|---|---|---|---|
| Quiet wallet `0xf8a3…25a8` | **2.3 s** | 5.2 s | 9 | 15 |
| Poisoning case `0x468B…9195` | **14.8 s** | 32.6 s | 63 | 285 |
| Active trader `0x2B9e…CCde` | **504 after 56 s** (stopped) | 325.7 s | 500 | 4,727 |

My machine is further from Alchemy, which is why the local reads are slower. Per-method
breakdowns:

*Poisoning case: 285 calls.*

| Phase | Requests / calls | Time |
|---|---|---|
| Nonce recovery (`eth_getTransactionCount`) | 48 / 182 | **18.0 s** (55%) |
| Receipts | 4 / 38 | 1.7 s |
| Code lookups | 3 / 36 | 1.2 s |
| Start-up (chain id, block, balance, nonce, code: 3 round trips) | 5 / 5 | 3.0 s |
| Transfers (2 directions, one after the other) | 2 / 2 | 1.3 s |
| Idle time (client-side pacing at 20 calls/s) | | 6.3 s |

*Active trader: 4,727 calls.*

| Phase | Requests / calls | Time |
|---|---|---|
| Nonce recovery | 337 / 1,690 | 118 s |
| Receipts | 74 / 1,446 | 28 s |
| Transaction lookups | 69 / 1,365 | 26 s |
| Idle time (pacing) | | 144 s |

**What is slow, and why:**
1. **Nonce recovery spends most of its calls before it searches.** It reads the nonce at *every*
   block where the address sent a transaction (about 140 calls for the poisoning case, about 1,425
   for the active trader). Then it bisects, one request at a time. Yet the poisoning case has only
   **3** missing transactions, and the active trader **51**. The deficit (nonce minus counted
   transactions) never goes down as the block number rises, so the blocks that matter can be found
   by binary search over those checkpoints instead of by reading all of them.
2. **Requests are strictly sequential.** Pacing and network latency add up instead of overlapping:
   6.3 s idle for the poisoning case, and 144 s for the active trader.
3. **Independent work waits in line.** The start-up calls take 3 round trips, and the two transfer
   directions run one after the other.
4. **The cache dies with the server instance.** On Vercel a repeat scan usually lands on a cold
   instance and reads everything again.

**The hard limit.** The free tier allows about 20 of these calls per second, which is the reader's
current pacing. The active trader needs thousands of calls, so even a perfect reader takes about
2–3 minutes for it. No change makes that address fit in 60 s on the free tier. §6.3 asks how to
handle it.

### 6.2 Changes (correctness and coverage unchanged)

1. **Nonce search** (`packages/reader`): binary search over the outbound-block checkpoints, driven
   by the deficit, then the existing bisection inside each interval. Independent intervals run in
   parallel, and each bisection level is one batch.
   - Expected: poisoning case 182 → about 50 calls; active trader 1,690 → about 600.
   - New tests: on synthetic histories with missing transactions at known blocks, the new search
     finds exactly the same set as the old one. The existing `recoverMissing` tests keep passing.
2. **Pipelined requests**: requests overlap under the same 20 calls/s budget, so idle time
   disappears. 429 retries stay as they are.
   - I'll also measure where the free tier really starts returning 429. I'll only raise the pace if
     it stays clean, and I'll report the number either way.
3. **One start-up batch**: chain id, block, balance, nonce and code go in one request. The two
   transfer directions run in parallel.
4. **A cache that survives on Vercel**: the finished rulebook is stored in Next's data cache
   (`unstable_cache`), which Vercel persists across instances. No new dependency.
   - The key is network + address + **fingerprint**. The fingerprint is the nonce plus the latest
     inbound and outbound transfer block, read with 3 cheap calls.
   - Same fingerprint → the stored rulebook. Any new transaction or transfer → a fresh scan. This
     catches the same changes today's in-memory check does.
5. **Streamed progress**: `/api/scan` answers with NDJSON. Phase lines come first, with the
   rulebook last, and the page ticks each real step. The reader gets an optional
   `onProgress(phase)` callback; it changes no logic.
6. **Early size check**: once the nonce and transfer pages are known, the scan estimates its call
   count. If the estimate cannot finish in time, it says so within about 3 s instead of failing
   after 56 s.

**Targets** (live site, cold cache):
- Quiet wallet: about 1.5 s.
- Poisoning case: about 5 s.
- Active trader: depends on your answer to §6.3.
- A repeat scan with no new activity: under 1 s.

These are estimates. I'll report the measured before and after numbers.

### 6.3 Your call: the active trader

- **(a) Recommended:** raise `maxDuration` to 300 s (allowed on Vercel Hobby with Fluid compute),
  show the streamed progress, and store the result. The first live scan takes about 2–3 minutes
  with every step visible. Later scans are instant until the address does something new.
- **(b)** Keep 60 s and refuse early with the size message. Large histories stay example-only.

---

## 7. One colour system, one type scale

| Token | Value | Use |
|---|---|---|
| `--bg` | `#1b1e4b` navy | page |
| `--panel` | `#22265a` | cards, tables |
| `--fg` | `#f4eee2` | all body text (contrast 13.6:1 on navy, 12.2:1 on panels) |
| `--muted` | `#d2d1e8`, up from `#b9b8d6` | secondary text only (contrast 10.5:1 on navy, 9.4:1 on panels; today 8.2:1) |
| `--line` | `#3a3f86` | borders |
| `--accent` | `#ffb547` amber | brand, links, emphasis |
| `--ok` | `#5fd08a` | allowed ✓ |
| `--bad` | `#ff8a7a` | refused ✕ |

The ok and bad tints stay as 12% mixes of their colour. Every other colour goes: today's
stylesheet has 17.

**Type scale:**

| Step | Use |
|---|---|
| 14px | chart labels and code only |
| 16px | body, the minimum for any sentence |
| 18px | lead lines |
| 22px | H3 |
| 28px | H2 |
| clamp(36–56px) | H1 |

**Spacing:** 4 / 8 / 16 / 24 / 40 / 64 px.

**Widths:** 320, 375, 768, 1024 and 1440 are checked on every page, with
`document.documentElement.scrollWidth ≤ width`.

---

## 8. Tests and checks

- Existing tests are updated where they look for removed markup (`data-proven`, the inline scan on
  home). Each assertion moves to the new page that now holds the content.
- New tests:
  - the redirects;
  - `/scan/…` renders every example complete;
  - the streamed response ends with a rulebook;
  - the nonce search finds the same set as the old one;
  - no number on home or /proof is typed in the page (all come from `PROOF` or `REFUSED_ATTEMPTS`).
- `pnpm -w test`, `pnpm --filter @niyam/web build`, `pnpm examples --check`, `pnpm proof-data --check`.
- Headless Chrome:
  - every page at the 5 widths;
  - each example chip;
  - a live scan;
  - a reload of a `/scan/…` URL;
  - every old link redirecting.
- No transactions. `pnpm demo`, `provision` and `proof` are not run. Vault txId 3 and 4 are
  untouched.

### Commits (small, in this order)

1. reader: faster nonce search, pipelined requests, start-up batch, progress callback, plus tests
2. scan API: streamed progress, persistent cache, early size check
3. web: `/scan/[network]/[address]` and `/setup` routes, redirects, nav
4. web: the new home page
5. web: the proof page as tables and diagrams
6. web: one colour system and type scale
7. docs: the README, VIDEO_SCRIPT and RECORDING_RUNBOOK lines that quote the old UI

---

## 9. Decisions I need from you

1. **Headline:** option 1, 2 or 3 (§2).
2. **The active trader:** (a) 300 s with progress, or (b) refuse early (§6.3).
3. **Diagram A** uses the real Base pair from the Poisoning-case example. Alternatively it can use
   the proof account's designed pair. I recommend the real one.
4. **Timing with the recording.** RECORDING_RUNBOOK and VIDEO_SCRIPT quote today's UI: "press
   **Read the rulebook**", the home strip, and `/provision`. The runbook schedules the recording
   for this evening (dry run 18:45 IST). A redesign that lands before then changes what the video
   shows. Should I:
   - finish the redesign and update both docs; or
   - land the scan-speed work now and the visual redesign after the recording?
