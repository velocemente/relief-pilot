# ADR-005 — Appendix B addendum 8: the key of a finding, the filed NAT tracks, the FIRs of the route

| Field | Value |
| :---- | :---- |
| **Extends** | ADR-005 Modular OFP Platform v1.0, Appendix B (contract v2.0); addenda 1 (contract 2.1) … 7 (2.6) |
| **Status** | Written 2026-12-26 for `ofp-flightkeys` v1.3.0 (item 5 PR 1, module PR). Exec **E-27**, **O-TBD-5-6 = A** |
| **Contract version** | 2.7. Two added keys on a WARN (`code`, `about`) and two added top-level extension fields (`filedNatTracks`, `routeFirs`). ADR-005 §2.4: adding a field is a minor version |
| **Source** | SPEC `rules/ofp-flightkeys-next/SPEC-OFP-FlightKeys-UPD-20261226-v1.3.0.md` §5.28 … §5.31 |

## New keys on `findings[]`

A finding is `{ level, field, message }`. A WARN that an OFP parser raises itself now has two more keys, after `message`.

| Key | Content | Explicit empty |
| :-- | :------ | :------------- |
| `code` | A stable key, capitals and hyphens, one per row of the OFP Alerts table. It names no OFP format, so the shared rules treat every format alike (rule 16). The parser exports its list as `FINDING_CODES` (key → level, frozen) | none: every such WARN has one |
| `about` | A flat object with the values the alert text needs, and no others: `airport`, `fir`, `item`, `row`, `etp`, `page`, `count`, `tmi`, `printed`, `flight`, `ofp`, `fpl`, `country`, `permit`. The SPEC gives the keys of each code | `{}` |

`level`, `field` and `message` keep their meaning. An INFO has neither key. A finding forwarded from a shared ruleset keeps that ruleset's own `code` and has no `about`. The parser states facts; alert, group, order and wording are decided by the shared rules (D88).

## New top-level extension fields

In this order, just before `findings`.

| Field | Content | Explicit empty |
| :---- | :------ | :------------- |
| `filedNatTracks` | `{ ofp: [letters], fpl: [letters] }`: the NAT track letters named by the OFP route and by the ICAO FPL route, each once, in printed order | `{ ofp: [], fpl: [] }` |
| `routeFirs` | `[FIR codes]`: the FIRs of the route, from the navigation log, then from the FPL `EET/`, each once, in that order | `[]` |

Both are filled whether or not the package holds a track message and whatever the city pair.

## NavBlue (D47)

The locked NavBlue parser (contract 2.0) returns none of the four. A reader takes a missing `code` as "no key", a missing `about` as `{}`, a missing `filedNatTracks` as `{ ofp: [], fpl: [] }` and a missing `routeFirs` as `[]`.
