---
name: build-session
description: How a PilotBrief build or fix session works, from reading the brief to the RETURN block. Use when the pasted prompt is a BUILD, FIX or fix-round prompt that ends in a pull request. Not for QA, scoping or diagnosis.
---
# Build session

The pasted prompt sets the scope, the decisions and the acceptance criteria. `CLAUDE.md` binds you. This skill holds only the steps that are the same every time. **Where the prompt says something different, the prompt wins.**

## 1. Before the first change
1. Check the starting commits the prompt names (app and fixtures). If one differs, stop and report it.
2. Read the files the prompt lists, and quote the code you are about to change (rule 5).
3. If the prompt leaves a judgement call open, post it as an open item with the options, their impact and your recommendation. Carry on with the rest.
4. A possibly wrong safety-critical value (rule 6) goes to the Exec at once, in a message of its own.

## 2. While you work
- Change only what the brief covers (rule 4). Write down anything else you find and leave it alone.
- Give each safety-critical change a positive and a negative test (rule 6).
- After each part: push, then post a STATUS comment on the PR, so that a new session can resume from it.
- Test inputs are made up and marked SYNTHETIC. Cite fixtures by label only.

## 3. Before you say it is ready
1. Run the commands in `CLAUDE.md`, "Tests", once, on the final commit. Report the counts.
2. If the PR changes `src/` or a module in `rules/`, run `/code-review medium` once on your own changes. It follows `REVIEW.md`. Fix what is real and inside the brief; list the rest under "Out of scope found". It does not replace independent QA.
3. Fill in the PR template in plain language. Every golden difference is explained, or there is none.
4. After opening the PR, call `subscribe_pr_activity` on it and fix your own CI failures. Never merge.
5. Delete local PDFs, extracted text and any file with crew data.

## 4. Report and RETURN
Write the report file the prompt asks for. Add no follow-up suggestions. End your final reply with exactly one RETURN block, in a fenced code block. If the prompt gives its own block, use that one.

```
=== RETURN · <sprint> · <BUILD | FIX> ===
Prompt run: <exact file name>
Model: <model · effort>
Result: <one line>
PR: <link> · head <sha> · base <sha> · CI <state> · files <n>
Gates: <each command and its count>
Files written: <name and ID> or none
Labels: new <list>
Decisions needed from the Exec: <item · options · recommend> or none
Self-check changes: <point · evidence> or none
Out of scope found: <item · where · unchanged from main yes/no · severity> or none
Not verified: <list>
=== END RETURN ===
```
