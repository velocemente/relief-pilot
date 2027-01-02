'use strict';
/**
 * test/lib/not-built-in.js — the declared *-next keys (D90, D96): a module PR adds its module under a
 * *-next key, NOT built into index.html, and only its integration PR moves it to its own key and removes
 * the key from this list. The manifest and build checks (TC-174-001 / 002, TC-175-001, TC-176-001,
 * TC-177-041) accept exactly these keys; any other *-next key still fails.
 *
 * Step 5f display (integration PR): ofp-flightkeys v1.1.0 moved to ofp-flightkeys and advisory-rules
 * v1.0.0 to advisory-rules, both built in.
 * DEF-013 integration PR: ofp-flightkeys v1.1.1 moved from ofp-flightkeys-next to ofp-flightkeys, built in.
 * Sprint 1b PR-1 (module PR): ofp-flightkeys v1.2.0 (sections[] headingTop, wxCharts) waited under
 * ofp-flightkeys-next until its integration PR (PR-2).
 * Sprint 1b PR-2 (integration PR): ofp-flightkeys v1.2.0 moved from ofp-flightkeys-next to ofp-flightkeys,
 * built in.
 * Item 5 PR 1 (module PR): ofp-flightkeys v1.3.0 (finding keys, OFP Alerts inputs) waits under
 * ofp-flightkeys-next until its integration PR (PR 3).
 * Item 5 PR 2 (module PR): advisory-rules v1.1.0 (the OFP Alerts list) waits under advisory-rules-next until the
 * same integration PR (PR 3).
 * Item 5 PR 3 (integration PR): ofp-flightkeys v1.3.0 and advisory-rules v1.1.0 moved to their own keys, built in.
 * F-158 PR 1 (D90, D96): only NOTAM v1.15.0 waits for the app PR. v1.14.0 stays built in.
 * F-158 PR 2 (integration PR): NOTAM v1.15.0 moved from notam-rules-next to notam-rules, built in; v1.14.0 left rules/
 * and is frozen in test/oracle. No *-next key is declared.
 * BW01 PR 1 (module PR, D90, D96): NOTAM v1.16.0 waits under notam-rules-next until PR 2; v1.15.0 stays built in.
 */
module.exports = { NOT_BUILT_IN: Object.freeze(['notam-rules-next']) };
