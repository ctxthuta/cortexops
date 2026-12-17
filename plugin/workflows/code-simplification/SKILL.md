---
name: code-simplification
description: Refactors recently changed code for clarity and lower reader load while preserving exact behavior. Enforces Chesterton's Fence, deep clarity over clever compactness, and incremental test-verified edits scoped to modified files.
disable-slash-command: true
---

# Code Simplification

## Overview

Simplification reduces cognitive load without altering runtime behavior. The test is whether a staff engineer reading the module cold understands it faster than the original while preserving identical inputs, outputs, side effects, ordering, and error behavior.

## When to Use

- After a feature or fix passes tests, to remove accidental nesting, wrapper bloat, or unclear naming before review.
- During code review remediation when readability or structural complexity issues are flagged.
- When consolidating duplicated conditionals or dead branches within recently touched files.

Skip when code is already clear, when you cannot yet explain why existing guards exist, on hot paths where clarity edits degrade measured benchmarks, or on throwaway prototypes about to be replaced.

## Core Principles

1. **Preserve behavior exactly**: identical outputs, error types, side effects, and ordering; existing tests must pass untouched.
2. **Respect repository conventions**: match local naming, error propagation, module style, and type depth from `AGENTS.md` and neighboring files.
3. **Deep clarity over cleverness**: reject dense one-liners, nested ternaries, and chained `reduce` expressions that force mental backtracking; prefer early returns, flat guard clauses, and named intermediate bindings.
4. **Guard against over-simplification**: keep helpers that name a meaningful concept, keep seams needed for testing or extensibility, and never merge unrelated responsibilities just to cut line count.
5. **Scope strictly to changed files**: avoid drive-by refactors in unrelated modules that inflate diffs and obscure review intent.

## The Process

### 1. Apply Chesterton's Fence

Before deleting or rewriting any non-obvious line, answer five questions using `view_file` and `run_command` (`git log -S` / `git blame`):

- What responsibility does this code own?
- What callers depend on it, and what downstream dependencies does it call?
- Which edge cases and error paths must remain invariant?
- Which tests define its behavioral contract?
- What historical bug, platform quirk, or concurrency constraint motivated its current shape?

If any answer is unknown, read more context before editing.

### 2. Scan for Concrete Simplification Targets

| Category | Signal | Action |
|---|---|---|
| Control flow | 3+ nesting levels, nested ternaries, boolean flag params | Extract guard clauses / early returns; replace flags with options or distinct functions |
| Size and cohesion | 50+ line functions mixing concerns | Split into single-purpose helpers with domain names |
| Naming | Generic or AI-patterned (`processedData`, `resultList`, `tempValue`, `finalOutput`, `itemObj`) or misleading (`getX` mutating state) | Rename to concise, human-like domain terms (`invoice`, `custEntry`, `tx`, `pool`) matching side effects |
| Redundancy | Duplicated 5+ line blocks, dead branches, single-use pass-through wrappers, redundant casts | Extract shared helper, delete dead code, inline pass-through |
| Comments | Comments narrating "what" code does | Delete narration; retain only external quirk or non-obvious invariant notes |

### 3. Edit Incrementally and Verify

1. Apply one localized simplification at a time.
2. Execute the project's test and type/lint suite via `run_command` after each edit; revert immediately if any check fails.
3. Keep refactoring commits separate from feature or bug-fix commits so reviewers can audit behavior preservation cleanly.
4. When a mechanical cleanup spans more than 500 lines, use deterministic AST/codemod tooling rather than error-prone manual edits.

### 4. Compare Before and After

Confirm the diff is strictly easier to trace, introduces no inconsistent style, and preserves all edge-case handling. If the result feels denser or harder to follow, revert.

## Red Flags

- Removing an unfamiliar guard, lock, or retry check without checking `git blame` or callers.
- Mixing feature behavior changes into a simplification diff.
- Compressing clear multi-line logic into terse nested expressions to reduce line count.
- Refactoring unrelated files outside the current task scope.

## Verification

- All existing tests, compilers, and linters run via `run_command` after the final edit and exit `0` without test modifications.
- Diff inspected to verify zero behavioral drift and strict confinement to in-scope files.
