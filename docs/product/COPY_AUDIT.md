# Copy and polish audit (Part 6a)

Audited on 2026-12-06 against the **live site** https://niyam-lake.vercel.app (commit `6a1cede`). The pages were driven in headless Chrome at
1280 and 375. Text was read from the rendered DOM, plus code-only strings (loading, error and empty states) from
`apps/web/app/scan-form.tsx`, `api/scan/limit.ts`, `error.tsx` and `provision-flow.tsx`. **Nothing in this file has been applied.**
Reply "apply" (after editing rows if you want) and only the approved rows change.

> **Naming conflict, resolved in favour of Part 7.** The Part 6 brief lists "payment agent, authoring agent" in the
> glossary and proposes "Two agents, both governed" for home. The later Part 7 rule overrides both points:
> - "agent" only ever means the user's own requester agent ("your agent").
> - Niyam is "Niyam" (the rulebook author) and is never called an agent.
> - Broadcasters are never agents.
> - "payment agent" and "two agents" are never used.
>
> This audit follows Part 7. The home line that does the "Two agents" job already exists and complies: *"Your agent can ask. Only you can pay. →"*

Jobs, as named in the brief:
- **H**: Home, value obvious, try in one click.
- **R**: Scan result, their risk in plain words, then one next step.
- **W**: How it works, the whole system in 60 s.
- **P**: Proof, verify every claim with one click to Basescan.
- **V**: Provision, done one step at a time.

The 1280 and 375 widths have the same text. At 375 the layout stacks; no element is hidden or added, and there is no horizontal scroll on any page.

## 1. Copy table

| page | element | current text | job | keep / cut / rewrite | proposed text | reason |
|---|---|---|---|---|---|---|
| all | `<title>` (home) | Niyam — pay only who you’ve paid before | H | keep | | Matches the home H1. |
| all | meta description (home, 404, scan result) | Paste an address. Niyam reads its history and proposes the rulebook a governed Bloxchain account would enforce. | H | keep | | True (`layout.tsx`). |
| all | OG / Twitter title + description, **every page** | Niyam — pay only who you’ve paid before / Paste an address… | H | rewrite on sub-pages | /how-it-works, /proof and /provision: reuse each page's own `title` + `description` in `openGraph` and `twitter` | Sub-pages set `metadata.title` and `description` but not `openGraph`, so a shared /proof link previews as home. |
| all | OG image alt | Niyam: pay only who you’ve paid before. Enforced on-chain by a Bloxchain guard on Base Sepolia. | H | keep | | True. |
| sidebar | nav links | How it works · Proof · Provision · GitHub ↗ | all | keep | | One word each, matches page H1s. |
| sidebar | skip link | Skip to content | all | keep | | First tab stop, verified. |
| / | H1 | Pay only who you’ve paid before. | H | keep | | The job in six words. |
| / | sub | Everything else is refused on-chain — even with your signature. | H | keep | | Proven (proof-data step 3b). |
| / | input placeholder | 0x… paste an address | H | keep | | |
| / | button | Scan | H | keep | | **Primary CTA.** |
| / | line under form | Read-only · no wallet · no signing | H | keep | | Removes the main fear before the click. |
| / | examples lead | No address handy? Try a pre-scanned one, it loads instantly: | H | rewrite | No address handy? Open a pre-scanned example: | Shorter; "instantly" is already shown by the result. |
| / | example chips | Poisoning case 0x468B…9195 · Active trader 0x2B9e…CCde · Quiet wallet 0xf8a3…25a8 | H | keep | | Secondary CTA; labels from `examples.json`. |
| / | pair block | ✓ kept 0xC865…fd43 — your payee / ✕ refused 0xC865…fD40 — look-alike, owner signed, 0 moved | H | keep | | The product in two lines; addresses from proof-data. |
| / | stats | 37 steps on-chain · 0 failed · 24 attempts refused · 0 keys held by Niyam | H | keep | | `PROOF.run.steps`, `PROOF.run.failed`, `REFUSED_ATTEMPTS` (proof-data). |
| / | powered line | Enforced on-chain by a Bloxchain BasicAccount guard on Base Sepolia | H | rewrite | Enforced on-chain by a Bloxchain account on Base Sepolia. | "BasicAccount guard" is protocol detail above the fold. |
| / | **new** trust line (after the stats) | — | H | add | In [our survey of 40 active Base wallets](https://github.com/aditi3175/Niyam/blob/main/docs/survey/poisoning-2026-12-04.md), 28 had a look-alike pair in their history. | `docs/survey/poisoning-2026-12-04.md` Result table: Subjects 40, "With ≥1 high-severity look-alike pair" 28. The README uses the same figure. |
| / | h2 | Proven on-chain · Base Sepolia | H | keep | | |
| / | proven cards | PAID listed payee, owner signed · REFUSED one-character look-alike, owner signed · 0 moved · LOCKED one key alone can’t change the rules (6 of 6 refused) | H | keep | | proof-data rows; each has a Basescan link or a /proof link. |
| / | card links | Basescan ↗ · Basescan ↗ · Who holds which key → | H | keep | | Proof in 30 s. |
| / | agent line | Your agent can ask. Only you can pay. → | H | keep | | The Part 7-compliant version of "Two agents" (links /proof#agent). |
| / | link | All 37 steps → | H | rewrite | Every step → | "37" already appears in the stats on the same page. Same target (/proof#steps). |
| / | Details | Scope | H | keep | | Detail stays folded. |
| / scan loading | progress line | {phase} {n}s · large histories can take a few minutes. Phases: Checking for new activity… / Reading payments… / Finding missed transactions… / Checking who you paid… / Checking apps you used… / Checking token approvals… / Writing your rules… / No new activity: using the saved scan… | R | keep | | Real NDJSON phases (`PHASE_TEXT`), plain words. |
| / scan loading | button while busy | Reading… | R | keep | | |
| / scan error 400 | title + message | That address can’t be scanned. / Enter a 0x-prefixed, 40-hex-character address. | R | rewrite title | That isn’t an address. | Verified live with `0x1234`. The input is not an address; "can’t be scanned" suggests the address is the problem. The title applies to every `hint:false` error, so check the other 400 messages before applying. |
| / scan error 429 | title + message | Live scans are paused for a few minutes. / Too many live scans from this address. Try again in a few minutes, or open one of the pre-scanned examples. | R | keep | | `RATE_LIMIT_MESSAGE`; read from code, not triggered (to avoid burning the limit). |
| / scan error 504 / timeout | title + message | The scan took too long. / The live scan took too long and was stopped. Large histories can exceed the time this server allows. | R | keep | | `TIMEOUT_MESSAGE`; from code. |
| / scan error 502 / other | title + message | The scan didn’t finish. / The scan service returned an unexpected response (HTTP {status}). | R | rewrite message | The scan service returned an error. Try again, or open a pre-scanned example. | An HTTP code is protocol detail. |
| / scan error offline | title + message | The scan didn’t finish. / Could not reach the scan service. | R | rewrite | Could not reach the scan service. Check your connection, then try again. | Gives the next step. |
| / scan error | hint + button | Try one of the pre-scanned examples above: they load instantly, with no live call. · Try again | R | keep | | |
| / scan error coverage | title | Coverage error — no partial rulebook is shown. | R | keep | | The gaps list follows. |
| result | notice | Example, not a live scan: pre-scanned on 2026-12-04, Base block 66,014,750. | R | keep | | From `examples.json`. |
| result | h2 + sub | What Niyam found / In the full history of 0x468B…9195 on Base. | R | keep | | |
| result | diagram legend | ✓ allowed ☐ only if you tick it ✕ refused on-chain – left out | R | rewrite | show "– left out" only when the rulebook has a held lane | The "–" key shows on results with nothing held back (Poisoning case). |
| result | apps line | Apps: 2 apps · 2 called once — none is allowed unless you tick it. | R | keep | | Scan result. |
| result (trader) | risk line | ⚠ 52 token risks to handle yourself: the guard does not enforce token recipients or approvals. | R | rewrite | ⚠ 52 token risks to handle yourself: the account does not enforce token recipients or approvals. | "guard" is a protocol term; 52 is from the scan result. |
| result | chart caption + rows | Payments sent, per address / 0x25B9…016d 120× ✓ allowed / 0x25B5…016d 0× ✕ never paid, refused | R | keep | | Scan result; full address in `title`. |
| result | look-alike caption | Highlighted: the matching start and end, all most people check. Dimmed: the middle, where they differ. | R | keep | | |
| result | side labels | your payee: paid 120× / planted look-alike: you never signed to it | R | keep | | |
| result | side meta | first appeared 2026-10-23 · tx 0x7f06310c · 0.173044 ETH paid | R | rewrite | first appeared 2026-10-23 · 0.173044 ETH paid · first tx ↗ | A tx-hash prefix as link text is protocol detail; the link stays. |
| result | Details summaries | Full rulebook payees, contracts, other look-alikes, risks, coverage / What the owner would sign every batch, decoded line by line | R | keep | | Depth stays in Details. |
| result | next step | Want these rules on your own accounts? · **Provision them from this rulebook →** | R | rewrite button | Put these rules on your own accounts → | The single next step, in plain words. Don't say "protect": provisioning mints new accounts on Base Sepolia and does not change the scanned wallet. |
| result | page | the home hero (H1, form, examples) stays above the result | R | keep | | The scan form is how you scan again; the result anchor scrolls into view. |
| /how-it-works | `<title>` / description | How it works · Niyam / Niyam reads an address’s history, proposes the payees, and the account refuses everything else on-chain. | W | keep | | Matches the H1. |
| /how-it-works | H1 | How it works | W | keep | | |
| /how-it-works | h2 ×3 | 1 Your history becomes the rules · 2 The account keeps them · 3 What you do | W | keep | | |
| /how-it-works | fig 1 items + caption | ✓ payee 0xC865…fd43 in your rulebook · ✕ look-alike 0xC865…fD40 never proposed · ☐ apps only if you tick them / Read-only: no wallet, no signing. | W | keep | | |
| /how-it-works | fig 2 aria-label | A payment goes through the Niyam guard. … | W | rewrite | A payment goes through the account's guard. … | Inconsistent term: the guard is Bloxchain's, and Niyam holds no key or role (README "Who holds what"). |
| /how-it-works | fig 2 items | ✓ listed payee 0xC865…fd43 paid · ✕ look-alike 0xC865…fD40 refused even with the owner’s signature **step 3b →** | W | rewrite link | see it refused → | "step 3b" means nothing before /proof; same target (/proof#3b). |
| /how-it-works | fig 2 chips | Vault · waits one day · Spend · no wait · Rule change · owner + broadcaster, not time-locked · Niyam · no key · Your agent · can request, can’t pay | W | keep | | Each one traceable (README, ENFORCEMENT_FINDINGS §10). |
| /how-it-works | fig 2 caption | Niyam proposes the rules (no key) · you sign · a separate key submits · the contract refuses the rest. | W | keep | | Wording you approved in Part 7. |
| /how-it-works | fig 3 steps | Scan · Review · Mint · Approve & read back (with sub-lines) | W | keep | | Same four words as /provision. |
| /how-it-works | fig 3 caption | Only minting and approving use your wallet. Niyam holds no key at any step. | W | keep | | |
| /how-it-works | scope line | ETH only — ERC-20 isn’t enforced, it’s shown as a risk. Scans read Base mainnet; enforcement is on Base Sepolia. | W | keep | | |
| /how-it-works | CTAs | **Scan an address** · See the proof | W | keep | | One primary. |
| /proof | `<title>` / description | Proof on Base Sepolia · Niyam / Every on-chain proof step against the deployed Bloxchain accounts: what was tried, by whom, and where it ended. | P | keep | | |
| /proof | kicker + H1 + sub | Proof · Base Sepolia (84532) / 37 steps on-chain. 0 failed. / 24 attempts refused by the account itself. Follow each one to where it ended. | P | keep | | proof-data. |
| /proof | facts | Run 2026-12-04 13:06 UTC · Contracts @bloxchain/contracts 2.0.0 · Accounts proof … Vault … Spend … · Source 7 files in docs/onchain | P | keep | | Verification facts are this page's job. |
| /proof | agent h2 + lead | Your agent can ask. Only you can pay. / Your agent holds one role on its own Vault (0xAe86…Cc3b): it may request a payment. The one-day lock, the approval and the rules stay with you. | P | keep | | §10. |
| /proof | agent cards | ✓ Asks to pay a listed payee PENDING releases 2026-12-07 05:44 IST · ✕ … Refused: not on the rulebook · ✕ … Refused: wrong role for this call (×4) · ✓ Asks again: you cancel it · ✕ Asks after you remove it Refused: no longer holds the role | P | keep | | Wording you approved; proof-data `agent.rows`. |
| /proof | agent note | Removing your agent stops new requests. Requests already waiting stay until you approve or cancel them. | P | keep | | Added at your request. |
| /proof | Details | Setup and exact results (16 steps) | P | keep | | |
| /proof | h2 १ + lead | Every attempt, aimed at the account / Payments to a listed payee get in. Everything else stops at the check that refused it. | P | keep | | |
| /proof | gate list | 2 Listed payee · 11 Wrong role NoPermission · 4 Not the owner’s signature SignerNotAuthorized · InvalidSignatureLength · InvalidSignature · 8 Not on the rulebook TargetNotWhitelisted · NotSupported · InvalidPayment · ResourceNotFound · 1 Rules change only by governance OnlyCallableByContract · 2 Held by the one-day lock | P | rewrite | keep the plain label and count; move the error names into each gate's `title` tooltip | Error names are protocol detail; each dot still links to its tx. Counts from proof-data. |
| /proof | fig caption | Each dot is one transaction from the proof run; hover for its id, click to open it. 2 setup notes are not attacks and are not drawn. | P | keep | | |
| /proof | h2 २ + lead | Who holds which key / Every key alone is refused. Two keys together open it. Watch it try. | P | keep | | |
| /proof | safes | Vault the big money · opens a day later / Spend routine payments to listed payees / ✕ Guardian alone · refused (3e-1 · 3e-2 · 3i-1 · 3i-2) … | P | keep | | Step ids are links to evidence. |
| /proof | no-key line | ⌀ Niyam: no key · no role · can’t turn either | P | keep | | |
| /proof | Details | The full roles table | P | keep | | |
| /proof | h2 ३ + lead | Time-locked clocks / Requested on the deployed Vault. Nothing moves until the lock runs out and the owner approves. | P | keep | | |
| /proof | clock links | request ↗ · COMPLETED by OWNER ↗ · COMPLETED by GUARDIAN ↗ | P | rewrite | request ↗ · approved by the owner ↗ · recovery completed by the guardian ↗ | Upper-case status and role constants are protocol detail. Mapping from `clock-84532-*` (beat3b approval, beat3c recovery). |
| /proof | h2 ४ + lead | Every step / 40 rows: the 37 steps of the proof run, plus 3 from the provision and cancel runs. Open a group to see its steps. | P | keep | | proof-data. |
| /proof | step chips | 2 allowed · 1 look-alike refused · 15 bypass refused · 6 one-key refused · 2 rule-change notes · 2 guardian refused · 2 cancel steps · 10 setup and findings | P | keep | | proof-data group sizes. |
| /proof | group title | Who can change the rules (g, h, i) | P | rewrite | Who can change the rules | "(g, h, i)" are internal step-id letters (`build-proof-data.ts:76`). |
| /proof | group note | The guardian holds RECOVERY_ROLE: it can recover the account, never spend from it. | P | rewrite | The guardian can recover the account, never spend from it. | Role constant (`build-proof-data.ts:77`). |
| /proof | group title | Cancel beat | P | rewrite | Cancelled before release | "beat" is video-script jargon (`build-proof-data.ts:78`). |
| /proof | other groups | Allowed · Refused: the look-alike · Bypass attempts: all refused · Guardian · Setup and other findings (with notes) | P | keep | | Inside Details. |
| /provision | `<title>` / description | Provision your own accounts · Niyam / Mint a time-locked Vault and a fast Spend account from your own wallet, with the rules Niyam read from your history. | V | keep | | |
| /provision | kicker | provision · Base Sepolia · your wallet, your keys | V | keep | | |
| /provision | H1 | Put the rules on your own accounts. | V | keep | | |
| /provision | sub | Optional — to judge Niyam, see the proof. | V | rewrite | Optional: the proof already shows it working on Base Sepolia. | Speaks to the customer, not to judges; same link. |
| /provision (empty) | start card | Start from a scan / Paste the address whose history should become the rules. Read-only · no wallet · no signing. / Read the rulebook | V | keep | | **Primary CTA** of the empty state. |
| /provision (empty) | examples lead | Or open a pre-scanned example: | V | keep | | The rewrite proposed for home uses this wording. |
| /provision | step chart | Review check what you sign · Mint two accounts, your wallet · Approve & read back sign, then check on-chain (later/now/done) | V | keep | | |
| /provision (empty) | deployed line | Already deployed for the proof: Vault 0xA6a3…7dA2 · Spend 0xAD67…CfB1 | V | cut | — | Doesn't serve "get it done"; the same accounts are on /proof. |
| /provision (example) | strip | Rulebook for 0x468B…9195 · 1 payee · 2 apps · 2 called once · 1 look-alike refused / See the full result → · change address | V | keep | | Scan result. |
| /provision (example) | notice | Example, not a live scan: pre-scanned on 2026-12-04, Base block 66,014,750. | V | keep | | |
| /provision | step 1 head | 1 Review now Check both accounts, then confirm | V | keep | | |
| /provision | step 1 lead | The owner signs each account's batches and that account's broadcaster submits them; Niyam holds neither key. Rule changes need both keys and take effect immediately, with no waiting period. | V | keep | | Honesty constraint ("rule changes don't wait a day"). |
| /provision | Vault h3 / h4 | Vault every payment waits one day; rule changes need two keys / Payees the Vault may pay · keep it narrow: the Vault holds the bulk | V | keep | | |
| /provision | Spend h3 / h4 | Spend no wait, listed payees only, no on-chain cap / **Pays** | V | rewrite h4 | Payees the Spend account may pay | Same pattern as the Vault heading. |
| /provision | Details | Show exactly what the owner signs · Apps (optional) · 2 apps · 2 called once · Full address | V | keep | | |
| /provision | refused box | Look-alike 0x25B5…016d — refused, not in any batch | V | keep | | |
| /provision | advisories | Payment-size flag at 0.003268 ETH: advisory only. Not enforced on-chain; neither account has a cap. / Vault time lock: payments wait one day (set at mint, not by these batches). | V | keep | | Honesty constraint (no caps). |
| /provision | button | Looks right | V | keep | | Primary of step 1. |
| /provision | step 2 head | 2 Mint now Connect your wallet, name the other keys, mint both accounts → after connect: Wallet connected: 0xB508…9f98 · name the other keys, mint both accounts | V | keep | | |
| /provision | step 2 lead | Mints on Base Sepolia (84532), Niyam's deployment network, whatever network the history above came from. Your wallet becomes the owner of both accounts (self-owner mint) and signs every batch in the review. Niyam holds no key. … | V | rewrite | Mints on Base Sepolia (84532), whatever network the history came from. Your wallet becomes the owner of both accounts and signs every batch in the review. Niyam holds no key. … | Cut "Niyam's deployment network" and "(self-owner mint)" (jargon). The rest is unchanged. |
| /provision | step 2 sub-heads | Connect the owner wallet · Name the other keys · Mint Vault · Mint Spend | V | keep | | |
| /provision | buttons | Connect wallet · Mint Vault from my wallet · Mint Spend from my wallet · Disconnect | V | keep | | One primary at a time (the current step's). |
| /provision | role labels | Vault broadcaster (a person, on a second device) · Spend broadcaster (your own key, on your own machine) · Guardian (recovery) | V | keep | | README "Who holds what". |
| /provision | role warnings | Vault broadcaster is not an address. (×3, on empty fields) | V | rewrite (behaviour) | show "is not an address" only once a field has text; empty fields keep the "why" line below | Right after Connect, three red errors appear before anything is typed. |
| /provision | why lines | Connect the owner wallet first. · Name three different keys first (above). · Mint the Vault first. · Sign the {Vault} batches first. | V | keep | | |
| /provision | step 3 | 3 Approve & read back later The owner signs both batches, then you read them back · Sign {n} Vault batch(es) · The Vault broadcaster submits it within one hour, in order: pnpm submit-signed -- --file niyam-vault-signed-….json · Read back Vault · Protected: the whitelist matches what you signed and no role holds native transfer, transfer, transferFrom or approve. · Not protected yet. {notes} | V | keep | | The CLI line is required for the broadcaster. Notes appear only on failure. |
| /provision | errors | {Step}: {message} (e.g. "Connect: No browser wallet found.") | V | keep | | |
| 404 | `<title>` / H1 / text | Not found · Niyam / Not found. / There is no page at this address. Go home → | — | keep | | |
| error boundary | H1 / text | Something went wrong. / This page could not be shown. Try again or go home → | — | keep | | |

## 2. Glossary (one term each, everywhere)

| term | meaning | use | inconsistent uses found |
|---|---|---|---|
| payee | an address you paid, now on the rulebook | "payee", "listed payee" | none |
| look-alike | an address sharing the start and end of a payee's | "look-alike" | none in UI; the survey says "look-alike pair" (correct for a pair) |
| rulebook | what Niyam proposes from the history | "rulebook" | "the rules" is used as a plain synonym (fine). "whitelist" appears in the step 3 success line and the proof groups. Propose "rulebook" in visible text; keep "whitelist" only inside Details. |
| Vault | time-locked account, one-day wait | "Vault" | none |
| Spend | everyday account, no wait | "Spend" | /provision h4 "Pays" (see row) |
| owner | your wallet; signs | "owner" | "OWNER" upper-case in /proof clock links (see row) |
| broadcaster | the key that submits signed batches | "Vault broadcaster", "Spend broadcaster" | /how-it-works caption says "a separate key submits" (deliberate, approved). README "Who holds what" (line 118, "an automated relayer run by the user") and `docs/VIDEO_SCRIPT.md` lines 73 and 84 say "relayer" for the Spend broadcaster, which breaks the "broadcaster, never relayer" rule. **Not UI; flagged.** |
| guardian | recovery key; can recover, never spend | "guardian" | "RECOVERY_ROLE" in a /proof group note (see row); "GUARDIAN" upper-case in a clock link |
| your agent | the user's own requester agent: may only request | "your agent" | none (the framing test enforces it) |
| Niyam | the rulebook author: no key, no role, no funds | "Niyam" | /how-it-works fig 2 aria-label "the Niyam guard" (see row) |
| guard / account | what refuses on-chain | "the account" in plain copy | "guard" on the home powered line, the trader risk line, the OG alt text and the fig 2 aria-label. Propose "account" in visible copy; the OG alt can keep "Bloxchain guard". |

## 3. Calls to action per screen

| screen | primary → target | secondary → target |
|---|---|---|
| / | **Scan** → live scan, result in place | example chips → `/?example=…`; Basescan ↗ ×2 (new tab); Who holds which key → /proof#keys; Your agent… → /proof#agent; All 37 steps → /proof#steps |
| / (result) | **Provision them from this rulebook →** → `/provision?example=…` or `?address=…` | Scan (form above, still primary-styled; **two primary-styled buttons on this screen**); Details folds; Basescan links |
| / (scan error) | **Try again** → re-submits | example chips |
| /how-it-works | **Scan an address** → / | See the proof → /proof; see it refused (step 3b) → /proof#3b; Your agent chip → /proof#agent |
| /proof | none (verification page); each row's **Basescan ↗** | Accounts in facts → Basescan; Details folds |
| /provision (empty) | **Read the rulebook** → scan in place | example chips; see the proof → /proof |
| /provision (example) | the current step's button (**Looks right** → **Connect wallet** → **Mint Vault…** → **Mint Spend…** → **Sign … batch(es)** → **Read back …**) | See the full result → /?example=…; change address; Disconnect |
| 404 | **Go home →** → / | sidebar |

Gap: on the scan-result screen, the hero **Scan** button and **Provision them…** are both primary-styled. Proposal: once a result is shown, style Scan as secondary.

## 4. Polish gaps (one-line fix each)

| area | finding (live, 2026-12-06) | fix |
|---|---|---|
| OG per page | /how-it-works, /proof and /provision share home's OG title and description | add `openGraph` and `twitter` with the page's own title and description to each page's `metadata` |
| theme-color | none on any page | `export const viewport = { themeColor: '#7A2E1C' }` in `layout.tsx` (`--side`) |
| touch icon | no `apple-touch-icon` | add `app/apple-icon.png` (180×180) |
| favicon on-brand | `icon.svg` is navy `#1b1e4b` / amber `#ffb547`; the site is maroon `#7A2E1C` / cream `#FBE9D6` | recolour `icon.svg` to the `--side` and `--side-fg` tokens |
| copy-to-clipboard | 0 copy buttons for full addresses (result: 4–58 full addresses; /provision review: 4) | add a small copy button next to each full address (`addr-row`, review payee list, refused box) |
| Basescan links | all open in a new tab (`target=_blank`, checked on every page). The ↗ icon is missing on result pages (0 of 32 / 314 / 8), /provision (0 of 11) and some /proof links (64 of 79; facts accounts and safe step ids lack it). | append the ↗ icon (or an `aria-label` "opens Basescan") to every external Basescan link |
| loading state | the phase line and seconds counter show clearly (`aria-live=polite`) | none needed |
| error states | 400 checked live; 429, 504/timeout, 502 and offline read from code; all render in `#scan-error` with `role=alert` | apply the 400, 502 and offline wording rows above |
| empty state (/provision roles) | three "is not an address" errors appear on empty fields right after Connect | validate only non-empty fields |
| keyboard path | home, /how-it-works, /proof and /provision (example) walked with Tab: skip link first, then the sidebar, then content in reading order; no traps; every stop had a visible outline or box-shadow ring | none needed |
| focus on the home input | `.hero .scan input:focus { outline: none; border-color: var(--accent) }`: focus is only a border colour change | add `outline: 2px solid var(--accent); outline-offset: 2px` on `:focus-visible` |
| section numerals | /proof headings read as "१Every attempt…" in text/AT (the Devanagari numeral runs into the heading) | mark the numeral `aria-hidden` or add a visually hidden space |
| diagram labels | every diagram is labelled (`role=img` + `aria-label`, or SVG `aria-labelledby` → `<title>`) | none needed |
| layout shift | CLS 0 on every page; 0.001 on /proof; 0.02 when the scan error box appears | none needed |
| fonts | Inter, Fraunces, JetBrains Mono and Tiro Devanagari Sanskrit load with fallbacks (`font-display` audit passes) | none needed |
| images | no `<img>` on any page (all SVG/CSS) | none needed |
| console | no errors or warnings on any page, except the expected 404 resource error on /nope-404 | none needed |
| horizontal scroll | none at 1280 or 375 on any page | none needed |
| LCP (home, /proof) | LCP element is the home `<h1>` / a /proof `<p>`, with render delay 2.9 s / 4.0 s. Likely cause: `.motion [data-reveal]:not(.in) { opacity: 0 }` hides revealed content until JS hydrates and adds `.in`. | don't reveal-animate the hero H1/sub or the /proof head (render them visible at first paint) |
| TBT / unused JS | TBT 930 ms (home), 1,360 ms (/proof), 450 ms (/how-it-works); about 78–114 KiB unused JS. The `1izjblns7f8fh` chunk (the one holding the /provision flow code) also loads on /proof and /how-it-works. /proof DOM is 1,936 elements (the 40-row step list rendered inside closed Details). | load the provision chunk only on /provision; render the step-group rows lazily when a group opens |

## 5. Lighthouse (mobile, live site, 2026-12-06)

| page | performance | accessibility | best practices | SEO | LCP | FCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| / | **63** | 100 | 100 | 100 | 4.1 s | 1.8 s | 930 ms | 0 |
| /proof | **53** | 100 | 100 | 100 | 4.9 s | 2.2 s | 1,360 ms | 0 |
| /how-it-works | **88** | 100 | 100 | 100 | 1.9 s | 1.4 s | 450 ms | 0 |

Causes for scores under 90 are in the last two rows of §4: LCP render delay from the reveal animation, and TBT from JS (unused shared chunks, and /proof DOM size).

Caveat: Lighthouse 12 ran from this machine while it was short on memory (CPU benchmark index 975–1,172). Re-run before and after on the same machine in 6b and compare those numbers, not these absolute values.

Raw reports are kept outside the repo: the scratchpad `audit/lh-*.json` and `audit/crawl.json`.
