# Code review rules

These rules change how `/code-review` reports. The project rules themselves are in `CLAUDE.md`.

## Important: report these first
- A safety-critical field (`CLAUDE.md` rule 6) that can be hidden, shown wrong, or changed without both a positive and a negative test.
- A warning, NOTAM or alert that `main` shows and this change can drop without a word.
- A value from an OFP, a NOTAM, a crew entry or storage that reaches `innerHTML` without `esc()`.
- A time read or shown as anything but UTC, or `EST` in a NOTAM read as a time zone.
- A test skipped, disabled or loosened, or a golden snapshot changed without an explanation.
- A visual change, network request or new runtime dependency that the PR does not declare.
- Any change to the output of the NavBlue parser.
- A crew name, employee number, fixture text or token anywhere in the diff.

## Nit: at most three, in one list
Anything else that is real but would not change what a crew sees.

## Do not report
- Style, naming or comment wording.
- Anything CI already checks: the build matching `index.html`, module hashes, syntax, unit tests, golden compare.
- Edits to `index.html` itself. It is built from `src/`; review the `src/` file.
- Behaviour that is unchanged from `main`.
- The large single-file design, or advice to add a framework.

## Every finding
Give the file and line, the input that triggers it, and what a crew would see. If you did not confirm it in the code, say "not confirmed". Cite fixtures by label only.
