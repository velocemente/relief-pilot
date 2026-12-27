# Advisory Rules — Revision Ledger

**File Standard:** `RPT-AdvisoryRules-RevisionLedger-UPD-20261226-v1.1.md` (supersedes ledger v1.0 of 22 Nov)
**Module:** `advisory-rules` — built in: `rules/advisory-rules/advisory-rules-v1.0.0.js` (key `advisory-rules`, since the step 5f display PR); next: `rules/advisory-rules-next/advisory-rules-v1.1.0.js` (key `advisory-rules-next`, not built in, D90, D96)
**Current Version:** 1.1.0 (item 5 PR 2 module PR; not built in until its integration PR, item 5 PR 3); the app runs 1.0.0
**Contents:** `evaluateAdvisories()`: volcanic ash (O-169, O-170, O-177, O-178, D116), RAIM (O-171, D115), volcanic FIR item / hazard flags (O-180), the OFP Remarks flag (O-179). v1.1.0: `evaluateAlerts()`, the OFP Alerts list (E-27)
**QA Status:** v1.0.0: TC-181 16/16 PASS, in the app since release 1.11.0-hf1. v1.1.0: TC-199-091 … 106 16/16 PASS (independent QA pending)
**Last Updated:** 2026-12-26

---

## Summary

| Metric | Value |
|:-------|:------|
| Total entries | 2 (A-01, A-02) |
| Current Version | 1.1.0 (next, not built in); 1.0.0 built in |
| Sources | Exec answers O-169 … O-181 (sheet "Scoping Decisions", tab 5f, clarified 22 Nov); D115, D116, D88; ofp-flightkeys v1.1.0 (module PR A, contract 2.5, addendum 5). v1.1.0: E-27; the Exec's table `RPT-OFP-5AlertsReworkFinalTable-UPD-20261226-v1.1`; ofp-flightkeys v1.3.0 (contract 2.7, addendum 8); nat-rules v1.2.0 |
| Masters reconciled | v1.0.0: as built in (SHA-256 in `rules/manifest.json`). v1.1.0: none yet; published to the Exec's Drive folder "00_General Rulesets" after its own QA, before its integration PR (CLAUDE.md rule 14); it must be byte-identical to `rules/advisory-rules-next/advisory-rules-v1.1.0.js` |
| Gate Status | v1.1.0: pending independent QA and Exec gate |
| Integration | v1.0.0 built in by the step 5f display PR. **v1.1.0 not built in** (item 5 PR 2; PR 3 builds it in with `ofp-flightkeys` v1.3.0); declared in `test/lib/not-built-in.js` |

---

## History

### A-02 — v1.1.0: the OFP Alerts list (item 5 PR 2 module PR) (2026-12-26)

**Type:** UPD · **Brief:** `SPRINT-OFP-5PR2AlertRules-UPD-20261226-v1.1` (Exec E-27; the Exec's alert table v1.1; base v1.0.0) · input contract 2.7, no contract change · not built in (D90, D96)
- **`evaluateAlerts(ofp, options)` (SPEC §7):** a parser result → the finished list `{ alerts, otherRemarks }`: what is an alert, its group (`ACTION`, `CHECK`), order and text.
- **`ALERT_TABLE` (§7.2):** the Exec's table as frozen data, letter for letter: 60 rows shown, 8 not shown. `validateSchema()` checks every text.
- **Nothing is lost (§7.3; E-27 condition 3):** a WARN with no key, an unlisted key or a missing value is shown last under `CHECK` in its own words.
- **Volcanic ash (§7.5):** at most one `ACTION` line; an advisory without a remark and a page that is not readable are told.
- **NAT (§7.5):** from `filedNatTracks`, `natMessages`, `natTrack` and `routeFirs`, never from a message text.
- **Pointing lines (§7.6):** Dispatch, route instruction, station restriction, other remark. `DISPATCH_CONTACT_TEXT`: the two texts of the Dispatch contact row (Q116).
- **`evaluateAdvisories()`:** unchanged; the same result as v1.0.0 on the 26 (TC-199-104).
- **On the 26, with `ofp-flightkeys` v1.3.0 (TC-199-103):** 12 lines on 8 packages: L02 55; L03 5; L06 60; L08 48; L21 1, 60, 60; L22 60, 48; L23 56, 33; T3 65. NavBlue: none on 30/30.
- **Tests:** TC-199-091 … 106 (`test/rules/advisory-rules-v110.test.js`, 16 tests). Older tests that name the declared `*-next` key accept the second one.
- **Unchanged:** `index.html`, `src/`, `build/`, `tools/`, `sw.js`, `manifest.json`, every built-in module, `rules/ofp-flightkeys-next/`, every golden.

### A-01 — v1.0.0: first version (step 5f module PR B) (2026-11-22)

**Type:** NEW · **Brief:** step 5f module PR B (Exec answers O-169 … O-181; D115, D116, D88, D90, D96, D99, D103, D118, D87) · not built in (D90)
- **Volcanic ash (SPEC §3):** closed VA term list (`VA` capitals; `VOLCANO(ES)`, `VOLCANIC`, `ASH`, `ASHTAM`, `ERUPTION(S)`, `VAAC` any case; whole words); closed negative list (`NO VA ACTIVITY AFFECTING FLIGHT`); a remark is negative when no VA term is left after the negative forms are taken out. Advisory = `volcanicAsh.state` ADVISORY; linked by volcano name from a positive remark. WARNs (O-178, exact): advisory + linked remark → `VOLCANIC ASH ADVISORY FOR THIS FLIGHT – SEE OFP REMARKS AND THE VA PAGE ON THE OFP TAB`; positive remark with no linked advisory → `VOLCANIC ASH ROUTING IN OFP REMARKS – CHECK ROUTE`; advisory with no remark → nothing (O-170).
- **RAIM (§4):** RAIM remarks = `raim` records and remarks flagged `raim: true` (QA F-01); any PASSED form → no attention output (only that: no remark, field or VA result is hidden); else one attention record per RAIM remark, as printed; no OFP Alerts line (O-171).
- **Fix round 1 (QA F-02):** the VA scan reads every remark whatever its category (RAIM records included); `VA_SKIPPED_CATEGORIES` removed. On the 26 every result is unchanged (only the pinned module SHA-256s change).
- **Volcanic FIR items (§5, O-180):** FIR NOTAM items and hazard blocks with a VA term flagged ("no ash cloud" too); FIR codes for the groups to open.
- **OFP Remarks flag (§6, O-179):** positive VA remark or RAIM attention.
- **On the 26 (TC-181-010, 011):** 1 advisory (L02, no remark → nothing), 25 none; L03 positive → routing WARN (the only WARN); L14 negative; 24 volcanic FIR items in 10 packages; L15 WAAF hazard with 4 VA SIGMETs; 27 RAIM records, all PASSED → 0 attention; the OFP Remarks flag on L03 only. NavBlue: empty on 30/30 (TC-181-050).
- **Tests:** TC-181-001 … 005, 010, 011, 015, 020, 021 (QA F-02), 030, 031 (QA F-01), 040, 050, 051, 090 (`test/rules/advisory-rules.test.js`, 16 tests). Pinned: fixtures `expected/advisory-rules-v1.0.0/results.json` (exporter `test/corpus/advisory-v100-expected-export.js`).
- **Wiring:** manifest key `advisory-rules-next`, declared in `test/lib/not-built-in.js`. `index.html`, `src/`, `build/`, `sw.js`, `manifest.json` (1.10.0) and every other module unchanged.
