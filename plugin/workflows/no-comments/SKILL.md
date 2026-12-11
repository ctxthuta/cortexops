---
name: no-comments
description: Audits scoped diffs to remove narrating comments, commented-out corpses, workaround sermons, and unjustified lint/type suppressions while refactoring local surprises into self-evident code. Use before finalizing changes or cleaning noisy AI-generated comments.
disable-slash-command: true
---

# No Comments

## Overview

Comments that narrate code, defend workarounds, or silence safety checks decay into lies and clutter diffs. Keep only comments that carry information code cannot express, delete all others, and reshape confusing local code rather than documenting around it.

## Scope

Inspect either caller-specified files/diffs or the current branch diff against base (`git diff --merge-base main` plus untracked files via `git ls-files --others --exclude-standard`).

## Strict Keep List (Only Five Exceptions)

Delete every comment unless it clearly satisfies one of these five exceptions:

1. **Legal or license headers** required at file top.
2. **External dependency, vendor, platform, or protocol quirks** we cannot change (never surprises in our own code—rename, extract, or type our own code so no prose is needed).
3. **Formatting-only or demonstrably faulty/style-only lint pragmas** (such as `// prettier-ignore`). Never keep suppressions hiding correctness, type safety, security, or concurrency bugs (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# type: ignore`, `# noqa`, `#[allow(...)]` on safety/bug lints).
4. **Public API contract docstrings** defining caller-visible behavior or Rust `/// # Safety` / `// SAFETY:` invariants.
5. **Issue or RFC links** documenting an external constraint code cannot represent.

Never keep `IMPORTANT`, `do not remove`, `too risky`, `fine for now`, numbered step banners (`// Step 1:`, `# 1.`), or preachy AI narration (`// Ensure...`, `// Here we...`).

## Execution Process

### 1. Fresh-Context Comment Audit

Dispatch an isolated `code_reviewer` subagent via `invoke_subagent` scoped strictly to the target diff/files. Instruct it to:

- Report deletion candidates (narration, banners, corpses, workaround sermons).
- Flag every correctness/safety suppression and every local-code surprise needing a code reshape rather than a comment (`MUST KILL` with exact symbol and location).
- Verify claimed external-quirk comments against actual callers and dependencies via `view_file` before allowing a keep.
- Propose zero application-code edits directly during the audit pass.

### 2. Validate Findings Against Scope

Inspect the audit report against actual source files. Reject out-of-scope edits, misapplied keeps on internal surprises, or false kills on valid Keep-List exceptions. When an external constraint claim is ambiguous, trace the symbol callers and dependency behavior via `view_file` before deciding; if ambiguity remains, delete the comment and fix or clarify the symbol.

### 3. Fix Root Causes in Scope

- **Trivial fixes**: delete dead code, drop unused parameters, or call the real API directly.
- **Structural fixes**: if comments masked awkward interfaces or loose types, reshape the module (`codebase-design`, `engineering-principles`) cleanly in scope instead of bolting on symptom guards.

### 4. Encode Constraint Comments Mechanically

Where a comment attempted to enforce an invariant (`do not change order`, `keep synced with X`), propose the cheapest deterministic encoding—compile-time type, runtime assertion, regression test, or CI lint—and delete the comment once encoded (ask interactive confirmation before expanding CI/linter scope).

### 5. Re-Verify

Run the repository's compiler, linter, and test suite via `run_command` to confirm exit code `0`, and report deleted comment count, restored exception keeps, refactors applied, and any unencoded constraints left open.

## Verification

- Zero narrating, numbered-step, or workaround-sermon comments remain in modified lines.
- Zero unjustified type/lint suppressions remain in modified lines.
- Compiler, linter, and tests pass with exit code `0` after cleanup.
