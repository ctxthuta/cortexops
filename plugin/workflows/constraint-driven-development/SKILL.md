---
name: constraint-driven-development
description: Establishes a project quality bar as a written CONSTRAINTS.md contract and enforces a mechanical quality floor across diffs. Use when no quality contract exists, when setting coverage/security/performance/accessibility thresholds, or when preventing agents from weakening checks or adding suppressions.
disable-slash-command: true
---

# Constraint-Driven Development

## Overview

Prose guidelines fade across sessions. Constraint-driven development writes the project's quality bar to `CONSTRAINTS.md` at the repository root with concrete thresholds and executable verification commands, then guards the diff against silent weakening.

## When to Use

- Starting a project or major feature with no written quality contract in `CONSTRAINTS.md`.
- Establishing enforceable thresholds for test coverage, security, performance, or accessibility.
- Preventing autonomous runs from silencing linters, skipping tests, or lowering budgets to reach green.

Do not run the interactive intake when `CONSTRAINTS.md` already exists and is not being modified, or inside non-interactive CI loops. In non-interactive runs without `CONSTRAINTS.md`, enforce the Mechanical Quality Floor below and flag full setup for a human maintainer.

## The Process

### 1. Detect Before Asking

Inspect the repository using `view_file` and `run_command` before asking any questions:

| Signal | Files to Inspect |
|---|---|
| Language and stack | `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, `app.json` |
| Test runner and coverage | Test scripts, test directories, `coverage/` artifacts |
| Linters and formatters | `eslint.config.*`, `biome.json`, `ruff.toml`, `clippy.toml` |
| CI and agent config | `.github/workflows/`, `AGENTS.md`, `CLAUDE.md` |

Summarize findings in two lines and ask only what remains unsettled.

### 2. Bounded Four-Question Intake

Ask at most four questions, one at a time, each with a concrete default:

1. **Enforced dimensions beyond the floor**: test coverage on changed lines, security scanning, performance budgets, accessibility, or architecture boundaries (default: changed-line coverage and security scanning).
2. **Failure policy mid-task**: block immediately or warn (default: block on the floor, warn on new dimensions during initial adoption).
3. **Targets vs. ratchets**: explicit numeric targets or measure current baseline and hold the line (default: measure current baseline and ratchet).
4. **Fast-loop latency budget**: maximum wait before handing work back (default: under 90s at task end, unlimited in CI).

### 3. Write `CONSTRAINTS.md`

Create `CONSTRAINTS.md` at the repository root with four sections:

- **Floor (always enforced, zero setup)**:
  * Zero new suppression comments (`@ts-ignore`, `@ts-nocheck`, `eslint-disable`, `biome-ignore`, `# noqa`, `# type: ignore`, `istanbul ignore`, `Stryker disable`, `nosemgrep`, `gitleaks:allow`, `#[allow(...)]` without documented invariant).
  * Zero unimplemented stubs (`throw new Error("Not implemented")`, `todo!()`, empty `catch {}`, `TODO` placeholders in shipped paths).
  * Zero skipped or deleted tests without explicit rationale in the commit message.
  * Zero secrets in source.
  * `CONSTRAINTS.md` must never be weakened to make a change pass.
- **Enforced with numbers**: Table mapping `Dimension | Rule | Checked by | Runs at`. Every row must name an executable command; a number without a command is an aspiration, not a constraint.
- **Measured, not yet enforced (Ratchets)**: Table mapping `Metric | Today | Direction` (`must not fall` or `must not grow`, with a 0.5% drift tolerance where unrelated files shift totals).
- **Exceptions**: Table mapping `ID | Rule | Path | Reason | Owner | Expires` (default 90-day expiry, never ownerless).

Add a single pointer in `AGENTS.md` or `CLAUDE.md`: `Read CONSTRAINTS.md before writing code. Do not weaken it to make a change pass.`

### 4. Tooling and Lifecycle Placement

Do not hand-roll checkers where ecosystem tools exist, and verify every CI command fails on a known violation and passes on a clean control before declaring a row enforced.

| Dimension | Canonical Checkers | Placement Rule |
|---|---|---|
| Types and lint | `tsc --noEmit`, `mypy`, `cargo clippy -- -D warnings`, `eslint` / `biome` / `ruff` | Edit loop (< 5s, diff-scoped) |
| Secrets | `gitleaks dir . --redact --no-banner` (`--redact` is mandatory so secrets never enter logs) | Edit loop / pre-commit |
| Changed-line coverage | Existing runner (`vitest --coverage`, `pytest --cov`, `cargo tarpaulin`) intersected with `git diff` via `lcov` without a second suite run | Task end (< 90s) |
| Security and deps | `semgrep scan`, `osv-scanner`, `cargo audit`, `cargo deny` | Task end or CI (scope Semgrep to changed paths) |
| Mutation / runtime audits | Stryker on changed files only; Lighthouse / axe-core against a running preview URL | Review / preview deploy |

### 5. Diff-Scoped Floor Guard

Review every branch diff (`git diff --unified=0 <merge-base>` plus untracked files via `git ls-files --others --exclude-standard`) for five regression moves:

1. **Threshold lowered**: budget weakened, severity dropped, or check removed in `CONSTRAINTS.md` compared against branch base.
2. **Test made easier**: `.skip`, `.todo`, `@pytest.mark.skip`, `t.Skip()`, deleted test files, or assertions stripped from an existing test.
3. **Checker silenced**: new suppression comments added in `+` diff lines.
4. **Work unfinished**: stub throws, empty `catch` blocks, or `TODO` markers added.
5. **Unapproved exception**: new row added to the `Exceptions` table without approval.

Floor guard contracts must exit `0` when clean, `1` on any floor violation, and `2` if git metadata or merge-base resolution fails (never mask exit `2` as `0`). Report rule name and `file:line` only; never print matched secret values. Tightening constraints is silent; loosening them is loud.

Rank checks by independence: **External** (axe-core, `osv-scanner`, Lighthouse) > **Project** (lint config, layer boundaries) > **Suite** (agent-written tests). Require at least one non-suite constraint so verification is not purely circular.

## Sane Defaults

| Constraint | Default | Rationale |
|---|---|---|
| Changed-line coverage | >= 80% | Forces tests on new logic while allowing thin config lines |
| Project coverage | Today's baseline, must not fall | Adoptable immediately without a permanent red build |
| Mutation score (if used) | >= 60% initial, 80% mature | Realistic starting point for unmutated suites |
| Dependency vulnerabilities | Zero high or critical | Filters low-signal informational noise |
| Performance (web) | LCP <= 2500 ms, CLS <= 0.1 | Core Web Vitals good threshold |
| Accessibility | Zero critical or serious axe violations | Eliminates subjective minor-rule churn |
| Exception expiry | 90 days | Long enough to schedule cleanup, short enough to track |

## Common Red Flags

- Writing a numeric target in `CONSTRAINTS.md` without an executable command in `Checked by`.
- Modifying `CONSTRAINTS.md` thresholds in the same commit as a failing feature.
- Putting multi-minute scanners in the per-edit loop, driving developers to bypass hooks.
- Relying exclusively on agent-authored tests with zero external or project-owned checks.

## Verification

Confirm via `view_file` and `run_command` before completing:

- `CONSTRAINTS.md` exists at repo root with Floor, Enforced with numbers, Ratchets, and Exceptions tables.
- Every enforced command was executed against a clean baseline (and tested against a violation where applicable) with exit code `0`.
- Diff-scoped floor guard returns exit `0` with zero new suppressions, stubs, skipped tests, or lowered thresholds.
