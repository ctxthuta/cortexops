---
name: two-axis-code-review
description: Reviews changes since a pinned git base along two independent axes—Standards (repo rules plus 12 Fowler smells) and Spec (requirements parity and scope creep)—using parallel fresh-context subagents reported side by side without cross-axis reranking.
disable-slash-command: true
---

# Two-Axis Code Review

## Overview

A single-pass review lets one dimension hide failure in the other: clean code can miss the spec, and spec-compliant code can violate repository architecture. Two-axis review isolates **Standards** and **Spec** in parallel fresh-context subagents via `invoke_subagent` and presents both reports side by side without merging or reranking.

## The Process

### 1. Pin the Fixed Point and Validate the Diff

Confirm the base ref (`main`, commit SHA, tag, or `HEAD~N`) resolves and produces a non-empty diff via `run_command` before dispatching subagents:

```bash
git rev-parse --verify <base-ref>
git diff --merge-base <base-ref> --stat
git ls-files --others --exclude-standard
git log <base-ref>..HEAD --oneline
```

Fail fast if the ref is invalid or the diff is empty.

### 2. Locate Spec and Standards Sources

- **Spec source** (search in order): issue/ticket references in commit messages, caller-provided spec path, or `SPEC.md` / `ARCHITECTURE.md` / `docs/` matching the branch. If none exists, skip the Spec subagent and record `No spec available`.
- **Standards sources**: collect `AGENTS.md`, `CONSTRAINTS.md`, `CONTRIBUTING.md`, `CODING_STANDARDS.md`, and language rules (`CLAUDE.md` or `rules/*.md`).

### 3. Standards Smell Baseline (12 Fowler Smells)

Supply these 12 baseline heuristics verbatim to the Standards subagent alongside repo standards. Documented repo standards override the baseline, baseline smells are labelled judgement calls, and anything already enforced by automated linters/compilers is skipped:

1. **Mysterious Name**: identifier does not reveal intent -> rename or clarify murky design.
2. **Duplicated Code**: repeated logic shape across hunks or files -> extract shared helper.
3. **Feature Envy**: method accesses another object's data more than its own -> move onto the envied data.
4. **Data Clumps**: same fields or parameters travel together repeatedly -> bundle into one domain type.
5. **Primitive Obsession**: raw string/number representing a distinct domain concept -> introduce a small typed wrapper or branded type.
6. **Repeated Switches**: identical `switch` or `if`-cascade over the same discriminant in multiple places -> replace with shared map or polymorphism.
7. **Shotgun Surgery**: one logical change forces edits scattered across many files -> co-locate cohesive behavior.
8. **Divergent Change**: one module edited for unrelated reasons -> split along single-responsibility seams.
9. **Speculative Generality**: unused hooks, flags, or abstractions built for unrequested future needs -> delete and inline.
10. **Message Chains**: long `a.b().c().d()` traversal exposing internal structure -> hide behind a direct method.
11. **Middle Man**: wrapper that only forwards calls without hiding complexity -> remove and call target directly.
12. **Refused Bequest**: subtype ignoring or overriding most inherited behavior -> replace inheritance with composition.

### 4. Dispatch Both Axes in Parallel

Invoke two independent subagents concurrently via `invoke_subagent` (for example `code_reviewer` for Standards and `qa_engineer` or `systems_integrator` for Spec) with fresh context:

- **Standards subagent brief**: pass diff/untracked commands, commit log, repo standards file paths, and the 12-smell baseline. Require concise findings (< 400 words) per `file:hunk`, separating hard violations of documented repo rules (citing file and rule) from baseline smell judgement calls.
- **Spec subagent brief**: pass diff/untracked commands, commit log, and spec path/content. Require concise findings (< 400 words) covering: (a) missing or partial requirements, (b) unrequested scope creep, and (c) misimplemented requirements, quoting exact spec lines.

### 5. Aggregate Without Merging

Present findings under separate `## Standards` and `## Spec` sections verbatim or lightly formatted for clarity. Conclude with a single summary line listing finding counts per axis and the highest-severity issue within each axis independently. Never merge findings into one ranked list or let passing standards excuse a spec failure (or vice versa).

## Verification

- Fixed point verified non-empty before spawning reviewers.
- Both subagents ran in isolated contexts via `invoke_subagent` (or Spec cleanly marked skipped when absent).
- Output preserves independent `## Standards` and `## Spec` sections with zero cross-axis reranking.
