---
name: scope-session
description: How a read-only PilotBrief scoping session turns a sprint item into counted facts and questions for the Exec, before any code. Use when the pasted prompt is a SCOPING prompt. Not for building or for finding the cause of one defect.
---
# Scoping session

Read only: no code, no branch, no PR. The pasted prompt sets the item and its limits. `CLAUDE.md` binds you. **Where the prompt says something different, the prompt wins.**

1. **Stay inside the item.** Scoping answers questions inside the plan's definition. It adds no work, no new sprint and no split.
2. **Read the code and quote it** by file and line. State what it does today.
3. **Count on the fixtures.** Say how many packages show each case, by label only. If something needed running, say what you ran.
4. **Say how a crew reaches each case** on an iPad in normal use. If no normal action reaches it, recommend "known gap".
5. **Name the layer** of each finding: ruleset, parser, app, or not determined, with the evidence.
6. **Write each question as an open item (O-n)** with two to four options, what each one changes for crews, and your recommendation first. Ask only what changes what gets built, what the Exec sees, or whether a release ships. Give your own reading for the rest and mark it as yours.
7. **Never guess** a safety rule or a ruling. If you cannot find a fact, write "not found".
8. **Propose the PRs in order:** fixtures before app, and a module change apart from its integration.
9. Show at most two sketches, and only if the item changes what crews see.

Write the report the prompt asks for, and the open items as TSV if it asks for a sheet. End with exactly one RETURN block, in a fenced code block. If the prompt gives its own block, use that one.

```
=== RETURN · <sprint> · SCOPING ===
Prompt run: <exact file name>
Model: <model · effort>
Result: <one line>
Repo: unchanged · main <sha>
Files written: <name and ID>
Labels: new <list>
Decisions needed from the Exec: <O-n · options · recommend>
Self-check changes: <point · evidence> or none
Out of scope found: <item · where> or none
Not verified: <list>
=== END RETURN ===
```
