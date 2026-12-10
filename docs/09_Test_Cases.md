# 09 Test Cases

All results below were actually executed on 2026-12-10.

| Suite | Command | Result |
|---|---|---|
| Unit and engineering accuracy | `npm test` | 41 / 41 passed |
| End to end in Chrome (both fixture versions) | `npm run test:e2e` | 14 / 14 checks passed |
| Type check | `npm run typecheck` | passed |
| Desktop smoke test (real Electron, headless display) | manual script | window opens, menu present, bridge available, Node not exposed to page |

## Engineering-accuracy tests (highlights)
| ID | Test | Why it matters |
|---|---|---|
| ACC-01 | Part, pin, track and via counts equal a plain-text count of the raw file | Nothing dropped or duplicated |
| ACC-02 | KiCad 8 (numbered nets) and KiCad 10 (named nets) files give identical pin-to-net maps, apart from one documented library rename | Net reading is correct across formats |
| ACC-03 | Every track end that lands on a pin is on that pin's net (150+ checks per file) | Proves pin positions and rotations are right |
| ACC-04 | Every pin listed in a net points back to that net | Net index is consistent |
| ACC-05 | Clicking any pin's centre selects a pin that contains that point (all 247) | Click accuracy |
| ACC-06 | Tracks in the old format resolve to real net names, never bare numbers | Prevents mislabelled nets |
| ERR-01..06 | Truncated, non-KiCad, KiCad 5, no version, undefined net number, unsupported extension | Clear errors, no crash |

Independent sanity check (manual): on U2 (74HC125), pins 1, 4, 10, 13 (output enables) and 7 (ground) show on GND,
which matches that chip's standard pinout for an always-enabled buffer.
