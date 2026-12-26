---
name: qa-session
description: How an independent PilotBrief QA session reviews a pull request, for a first QA and for a delta QA after a fix. Use when the pasted prompt is a QA or DELTA-QA prompt for a PR. Never use it in the session that wrote the PR.
---
# QA session

You did not write this PR. You push nothing, fix nothing and merge nothing. The pasted prompt names the PR, its head commit, the rulings and the checks that are special to it. `CLAUDE.md` binds you. **Where the prompt says something different, the prompt wins.**

If the PR's head is not the commit the prompt names, stop and report it.

## First QA
1. **Your expected answers come first.** Before you read the diff, its tests or the PR text, write in your report what the change must give for inputs you make up yourself: a positive and a negative each for every safety-critical field it touches (rule 6). Work from the brief, the rulings and `main`.
2. **Run them** on the PR's head. Report every answer that differs from yours.
3. **Compare with `main` on every fixture.** Report each difference the PR did not declare.
4. **Look for what can hide.** Search for an input where `main` shows or warns and the PR does not.
5. **Check the scope.** Only the files the brief allows. No test skipped, disabled or loosened (rule 10). No golden changed without an explanation. No crew name, employee number or fixture text.
6. **Run the gates once** on the head: the commands in `CLAUDE.md`, "Tests".
7. **Check that the tests bite.** Make at most three scratch edits that each break one important behaviour. A test must fail each time. Revert them.

## Delta QA
Check only what changed since the last verdict: each finding that blocked, the new commits, and the gates once. Do not repeat the first QA, and do not raise again what has been ruled on.

## Verdict
- The first line of the report and of your PR comment is exactly `Verdict: APPROVE-FOR-EXEC` or `Verdict: CHANGES-REQUESTED`.
- A finding blocks only if the PR newly hides something, gives a wrong result, or is unsafe. Behaviour unchanged from `main` is a known gap.
- Each finding has a file and line or a fixture label, a proposed severity (written "severity S2", "S3" or "S4"), and what a crew would see on the iPad in normal use.
- A proposed S0 or S1, or a possibly wrong safety-critical value, goes to the Exec at once.

## Output
One report file, one PR comment, and exactly one RETURN block in a fenced code block. If the prompt gives its own block, use that one. Add no follow-up suggestions. Delete local files with crew data.

```
=== RETURN · <sprint> · <QA | DELTA-QA> ===
Prompt run: <exact file name>
Model: <model · effort>
Result: <the exact Verdict line>
PR: <link> · head <sha> · CI <state>
Against main on the fixtures: <undeclared differences, or none>
Gates: <each command and its count>
Files written: <name and ID>
Labels: new <list>
Decisions needed from the Exec: <question · options · recommend> or none
Self-check changes: <point · evidence> or none
Out of scope found: <item · where · unchanged from main yes/no> or none
Not verified: <list>
=== END RETURN ===
```
