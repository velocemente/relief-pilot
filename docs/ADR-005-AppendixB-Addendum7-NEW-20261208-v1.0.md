# ADR-005 — Appendix B addendum 7: the image flag, `sections[].headingTop`, the WX Charts section

| Field | Value |
| :---- | :---- |
| **Extends** | ADR-005 Modular OFP Platform v1.0, §2.6 (import and bookmarks) and Appendix B (contract v2.0); addenda 1 (contract 2.1) … 5 (2.5) |
| **Status** | Written 2026-12-08 for `ofp-flightkeys` v1.2.0 (Sprint 1b PR-1, module PR). Exec **E-11 = A** and **E-12 = "A, with two conditions"**, Q15, **Q16 = C**, Q18 (8 Dec) |
| **Contract version** | 2.6. One optional input key (`pages[].hasImage`), one added field on every `sections[]` entry (`headingTop`), one new section id (`wxCharts`). ADR-005 §2.4: adding a field is a minor version |
| **Source** | SPEC `rules/ofp-flightkeys-next/SPEC-OFP-FlightKeys-UPD-20261208-v1.2.0.md` §3.2, §5.17, §5.24, §8.7; `tools/extract/extract.js`; the 26 FlightKeys fixtures |

## Amendment to ADR-005 §2.6.2 (Exec, 8 Dec, E-11 A)

§2.6.2 gives `sections[]` the shape `{ id, title, startPage, endPage, anchor }`. It now reads **`{ id, title, startPage, endPage, anchor, headingTop }`**: **one added field on `sections[]`**, the last key; the five fields before it keep their names, types and meanings. The list of sections gains the entry **`wxCharts`** ("SigWx Charts", already named in §2.6.2's list), which a FlightKeys package now returns.

## New input key

| Key | Where | Content | Explicit empty |
| :-- | :---- | :------ | :------------- |
| `hasImage` | `input.pages[n]` (the extractor's page record, beside `page`, `width`, `height`, `items`) | `true` when the page's drawing operations include at least one image (pdf.js `getOperatorList()`: `paintImageXObject`, `paintImageXObjectRepeat`, `paintInlineImageXObject`, `paintInlineImageXObjectGroup`, `paintImageMaskXObject`, `paintImageMaskXObjectGroup`, `paintImageMaskXObjectRepeat`, `paintSolidColorImageMask`). Written only on a page with no text items; no key otherwise. Optional: an input without it is valid | absent (never `false` from the extractor) |

`tools/extract` writes it from Sprint 1b PR-1; the app's PDF reader (`src/pdf.html`) from the integration PR (Sprint 1b PR-2). A parser treats only `hasImage === true` as set.

## New field on `sections[]`

| Field | Content | Explicit empty | Source decision |
| :---- | :------ | :------------- | :-------------- |
| `headingTop` | Where the section's heading line sits on its start page: the top edge of that line as a fraction of the page height from the top, `min(y − h) / height` over the line's printed items (`y` the baseline from the top, `h` the item height). FlightKeys: the anchor line of the release, TLR, NAT and Jeppesen pages; the Company NOTAMs / HSCN heading line; the Volcanic Ash line; the first FIR block's name line (`hazardBriefing`); for the NOTAM and Weather Briefings the **first airport block's ICAO badge** (the large ICAO item on its APT line) | `0` for `wxCharts` (no heading line on an image page: the page top); `null` for `pacots` (no landing, Q18) and when the heading is not found on the start page — no finding is added | E-11 A; E-12 condition 2 (no landing section without its heading: on the 26 the only `null` values are the 13 `pacots` sections) |

## New section id

| id | title | From | Anchor | `headingTop` |
| :- | :---- | :--- | :----- | :----------- |
| `wxCharts` | SigWx Charts | one section per contiguous run of pages that have **no positioned text items** and carry **`hasImage: true`** (Q16 C, E-12) | `null` | `0` |

Without the flag no page is a chart page: the sections are contract 2.5's plus `headingTop`. Known limit: any other image-only, text-free page is taken for charts (none on the 26 fixtures). On the 26: 142 chart pages, 25 sections on 23 packages (two packages have two runs); T1–T3 none.

## NavBlue (D47)

The locked NavBlue parser (contract 2.0) returns `sections[]` without `headingTop` and no `wxCharts`. The app does not read `sections[]` today; the integration PR (Sprint 1b PR-2) must treat a missing `headingTop` as `null` (land at the page top, E-12 condition 2). The NavBlue eOFP's 9 text-free pages draw no image and get no flag.
