# Address-poisoning survey, Base, 2026-12-04

Measured by `scripts/poisoning-survey.ts` (seed `niyam-survey-1`, tip block 66020110). Addresses are truncated.

## Method
- Window: blocks 6,47,24,110–6,60,20,110 (the 30 days before the tip). 80 blocks picked by a seeded PRNG.
- Candidates: senders of the transactions in those blocks, L1 deposits excluded, shuffled with the same PRNG.
- Kept: plain EOA, nonce ≤ 2000, complete history with 20–2000 transfers. 40 kept, 682 rejected (nonce: 548, incomplete: 55, delegated-eoa: 53, other: 21, coverage: 5).
- High-severity pair: two counterparties sharing prefix + suffix ≥ 7 hex characters.
- Poisoned: the subject signed payments to both sides of a high pair. The side that first appeared later is the suspected look-alike. "Pattern-confirmed": that side first appeared in an interaction the subject did not sign (a spoof) before the first payment to it.
- Stopped: 40 of the 40 targeted subjects were done (target reached). n = 40.
- Bias: senders in recent blocks over-represent active wallets and bots; the 20–2,000 transfer filter removes the largest bots and the emptiest wallets. 40 subjects is a small sample: read the counts, not a population rate.

## Result
| | |
|---|---|
| Subjects | 40 |
| With ≥1 high-severity look-alike pair | 28 |
| …of which a pair is planted (never signed to) | 18 |
| Signed a payment to a look-alike (poisoned) | 1 (0 pattern-confirmed) |
| Payments to look-alikes | 10 |
| Value sent to look-alikes | 0.035146 ETH |

## Subjects
| Subject | Transfers | Pairs (high) | Planted | Poisoned |
|---|---|---|---|---|
| `0xf186…cb3a` | 717 | 0 (0) | 0 | no |
| `0x34f6…32fa` | 101 | 23 (23) | 4 | no |
| `0x558d…dce0` | 1231 | 1 (1) | 0 | no |
| `0x3787…5c9a` | 335 | 6 (6) | 5 | no |
| `0x65b1…1886` | 737 | 0 (0) | 0 | no |
| `0xe369…3036` | 979 | 17 (7) | 2 | yes: 10 payment(s) to `0x0000…2734` (look-alike of `0x0000…B395`) |
| `0x2639…7a93` | 457 | 0 (0) | 0 | no |
| `0x85c7…5fcf` | 545 | 0 (0) | 0 | no |
| `0x4e26…2ca7` | 1500 | 7142 (7141) | 0 | no |
| `0x70b7…12a5` | 180 | 1 (1) | 0 | no |
| `0x29bb…d847` | 39 | 0 (0) | 0 | no |
| `0xcf59…c1ef` | 479 | 0 (0) | 0 | no |
| `0x9655…d2e5` | 657 | 1 (1) | 0 | no |
| `0x5d83…4e3b` | 43 | 12 (12) | 0 | no |
| `0xe7be…8d7d` | 164 | 33 (33) | 3 | no |
| `0xc5fd…8fd1` | 918 | 0 (0) | 0 | no |
| `0xad2b…fbc9` | 1093 | 7503 (7503) | 0 | no |
| `0x4959…b248` | 751 | 0 (0) | 0 | no |
| `0xa558…4b52` | 461 | 11 (7) | 3 | no |
| `0x5b7d…608c` | 1645 | 551 (35) | 5 | no |
| `0xd3a9…ddbc` | 520 | 5 (5) | 2 | no |
| `0xbdea…36c8` | 40 | 1 (1) | 1 | no |
| `0xa2d0…543f` | 29 | 1 (1) | 1 | no |
| `0xa91a…0b51` | 499 | 1 (1) | 0 | no |
| `0x9288…a990` | 72 | 29 (29) | 6 | no |
| `0x1038…2702` | 166 | 66 (66) | 4 | no |
| `0x0441…4f8f` | 557 | 0 (0) | 0 | no |
| `0xfd59…934e` | 42 | 2 (2) | 0 | no |
| `0xa286…4d76` | 40 | 1 (1) | 1 | no |
| `0xa622…9782` | 39 | 0 (0) | 0 | no |
| `0xdbc7…148f` | 29 | 1 (1) | 1 | no |
| `0xd8d9…b0cd` | 62 | 3 (2) | 2 | no |
| `0xfc3f…7f7e` | 1170 | 4372 (4372) | 0 | no |
| `0xc868…017a` | 41 | 2 (2) | 1 | no |
| `0x4636…7806` | 622 | 1 (1) | 0 | no |
| `0x4297…6367` | 255 | 65 (62) | 13 | no |
| `0xec52…a4d2` | 371 | 11 (0) | 0 | no |
| `0x1ed0…141c` | 349 | 0 (0) | 0 | no |
| `0x16d1…0651` | 39 | 1 (1) | 1 | no |
| `0xc83d…036b` | 44 | 1 (1) | 1 | no |

Raw results: `poisoning-2026-12-04.json` (truncated). The full-address file stays local (gitignored).
