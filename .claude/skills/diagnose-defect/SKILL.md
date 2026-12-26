---
name: diagnose-defect
description: How to find the cause of one PilotBrief defect without fixing it. Use when the pasted prompt is a DIAGNOSIS prompt, or asks why the app shows, hides or calculates something wrong. Not for building the fix.
---
# Diagnose one defect

Read only: no fix, no branch, no PR. One defect per session. `CLAUDE.md` binds you. **Where the prompt says something different, the prompt wins.**

1. **Write the symptom first:** what the crew saw, what they should have seen, on which build, and how they got there.
2. **Reproduce it** on `main` with made-up input or a fixture (label only). If you cannot, say so and list what you tried.
3. **Find the first place it goes wrong.** Follow the value: the OFP text, the parser's result, the ruleset's result, the screen. Quote the line, by file and number, where right becomes wrong.
4. **Test your explanation.** Give one input your cause says will fail and one it says will pass, and run both. If either surprises you, the cause is wrong.
5. **Say whether it is old or new:** is it unchanged from the released version?
6. **Say what else the same line touches,** and whether a safety-critical field is involved (rule 6). A possibly wrong safety-critical value goes to the Exec at once.
7. **Describe the smallest fix** in words, with the positive and negative test it needs. Do not build it.
8. **Stop after one diagnosis.** If the cause is still not found, say so and give the Exec the choice: known gap or bug queue.

Do not chase the two console messages in rule 8. Do not write timing-race tests unless a safety-critical field is involved.

End with exactly one RETURN block, in a fenced code block. If the prompt gives its own block, use that one.

```
=== RETURN · <sprint or ticket> · DIAGNOSIS ===
Prompt run: <exact file name>
Model: <model · effort>
Result: <cause found / not found, one line>
Where: <file:line> · layer <ruleset | parser | app>
Reproduced: <yes / no, how>
Unchanged from the released version: <yes / no>
Proposed severity: <severity S0 to S4> · safety-critical <yes / no>
Smallest fix: <one or two lines> · tests <positive / negative>
Decisions needed from the Exec: <question · options · recommend> or none
Self-check changes: <point · evidence> or none
Not verified: <list>
=== END RETURN ===
```
