---
name: retro
description: Conducts an engineering retrospective on a completed session to convert repeated agent friction, misses, and corrections into deterministic linters, hooks, CI checks, and concise navigation pointers.
disable-slash-command: true
---

# Session Retrospective

## Overview

Repeated textual reminders do not scale: agents read steering files under context pressure and still miss prose rules. An engineering retrospective inspects real session friction and converts mechanical mistakes into deterministic checks, leaving steering files lean and high-signal.

## The Process

### 1. Inspect Primary Session Evidence

Review the current session diff, test failures, user corrections, and command logs via `view_file` and `run_command` (or the specific session transcript/branch identified by the user).

### 2. Audit Friction Across Seven Categories

Evaluate where time, tokens, or correctness was lost:

1. **Automated checks**: did the agent make a mistake a linter, typecheck, test, or filesystem check could have caught? Inspect existing `package.json`, `Makefile`, `Cargo.toml`, or `.github/workflows/` first—an existing check that sits unwired or silently bypassed is a higher-priority finding than inventing a new tool. Flag repos lacking any lint/typecheck/test guardrail.
2. **Coding standards vs. deterministic rules**: separate **mechanical violations** (banned APIs, fixed syntax patterns, import shapes, file-location invariants, emoji/comment rules) from **judgement calls** (cross-file consistency, abstraction fit). Encode mechanical violations as deterministic linters, pre-commit hooks, or CI jobs first; reserve standards docs strictly for judgement calls.
3. **Navigation pointers**: did agents waste search calls finding authoritative files or hidden cross-file dependencies? Add crisp one-line pointers where discovery stalled.
4. **`AGENTS.md` / `CLAUDE.md` bloat**: are always-loaded root steering files carrying detailed domain rules or bloated checklists that belong in on-demand `SKILL.md` playbooks or automated checks? Trim root files down to compact pointers and hard invariants.
5. **No-op rules**: identify steering instructions that neither changed agent behavior nor prevented failures; prune or replace them with structural checks.
6. **Tool economy**: identify expensive repeated searches, full-file reads, or noisy CLI outputs that a targeted flag, `--json` mode, or helper script would eliminate.
7. **Information access**: identify missing read-only visibility (teed dev server logs, schema dumps, health endpoints) that forced guesswork.

### 3. Align Rules With Context Pressure

Account for asymmetric context pressure between roles:

- **Implementing subagents** (`software_engineer`, `backend_engineer`, `rust_engineer`, `frontend_engineer`) carry exploration, code authoring, and debugging context pressure. Keep their active instructions minimal and rely on fast automated hooks/linters.
- **Reviewing subagents** (`code_reviewer`, `qa_engineer`) inspect diffs without exploration overhead. Place judgement-call coding standards enforcement in review checklists rather than overloading implementer prompts.

### 4. Rank and Propose Structural Encodings

Present findings ordered by severity and leverage:

- Name the exact observed failure or friction from the session.
- Propose the strongest deterministic encoding (compiler/type constraint > linter/pre-commit/CI gate > canonical helper > concise doc pointer).
- Ask for confirmation before modifying project-wide CI, hooks, or root steering files unless authorized.

## Verification

- Every proposed improvement traces to concrete friction observed in the session.
- Mechanical rules map to automated scripts/linters/hooks rather than new prose paragraphs.
- Root steering files remain compact and free of redundant checklists.
