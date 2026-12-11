---
name: doubt-driven-development
description: Subjects non-trivial architectural, security, concurrency, and boundary decisions to a fresh-context adversarial review before they stand. Use when stress-testing high-stakes plans, reviewing unfamiliar code, or verifying uncheckable invariants.
disable-slash-command: true
---

# Doubt-Driven Development

## Overview

Long sessions accumulate hidden context that turns unverified assumptions into perceived facts. Doubt-driven development isolates a non-trivial decision into an artifact and contract, strips the author's reasoning, and dispatches a fresh-context adversarial reviewer via `invoke_subagent` while course-correction is still cheap.

This workflow operates in-flight on decisions and diffs before completion, complementing final post-hoc review (`two-axis-code-review`).

## When to Use

Apply whenever a decision is non-trivial under at least one criterion:

- Introduces or modifies non-trivial branching or state transitions.
- Crosses a module, process, or service boundary.
- Asserts an invariant the compiler or type system cannot verify (concurrency safety, idempotence, ordering, distributed consistency).
- Depends on runtime or historical context invisible to a fresh reader.
- Carries an irreversible blast radius (schema migration, auth logic, public API contract, production deploy).

Skip for mechanical renames, formatting, straightforward one-line fixes, read-only exploration, or when TDD's red test already disproves a purely behavioral claim.

## Orchestration Boundary

Execute Step 3 from the coordinator session (`cxagents` or root agent) via `invoke_subagent` so the reviewer starts with an isolated context window. Do not embed recursive subagent spawning inside leaf specialist personas. When running inside an already-nested subagent context where `invoke_subagent` is unavailable, escalate to the parent session or fall back explicitly to a degraded self-audit (explicitly marked as non-isolated) after isolating `ARTIFACT` and `CONTRACT`.

## The Process: `CLAIM -> EXTRACT -> DOUBT -> RECONCILE -> STOP`

### 1. CLAIM

State the decision and stakes in two or three lines:

```text
CLAIM: "The cache invalidation path prevents stale reads under concurrent writers."
WHY THIS MATTERS: A race here serves revoked permissions across replicas.
```

If the claim cannot be stated in three lines, the design is still vague; clarify scope before proceeding.

### 2. EXTRACT (ARTIFACT + CONTRACT Only)

Package the smallest reviewable unit so a fresh reviewer can hold it in one read (decompose 500-line changes first):

- **ARTIFACT**: exact diff, function, or 3-5 sentence architectural proposal.
- **CONTRACT**: explicit invariants, constraints, callers, or tests it must satisfy.

Strip your reasoning, justification, and the Step 1 `CLAIM`. Passing conclusions biases the reviewer toward agreement. Keep concrete contradicting evidence (callers, guards, failing tests).

### 3. DOUBT

Dispatch an isolated specialist via `invoke_subagent` (such as `code_reviewer`, `appsec_engineer`, `consensus_engineer`, or `qa_engineer`) with an adversarial prompt that overrides balanced summary formatting:

```text
Adversarial review. Find what is wrong with this artifact.
Assume the author is overconfident. Hunt for:
- Unstated assumptions and missing preconditions
- Unhandled edge cases and error paths
- Hidden coupling, shared mutable state, or race windows
- Ways the stated CONTRACT can be violated
- Existing invariants or conventions this breaks

Do NOT validate. Do NOT summarize. List concrete issues with locations,
or state explicitly that none were found after thorough examination.

ARTIFACT:
<artifact>

CONTRACT:
<contract>
```

#### Cross-Model Escalation (Interactive Sessions)

A second model architecture catches shared single-model blind spots. In interactive sessions, explicitly offer a cross-model check after single-model review before reconciling:

- Ask whether to run an external read-only CLI review (such as `codex exec --sandbox read-only` or `gemini --approval-mode plan`), handle manually, or skip.
- Never silently skip in interactive mode; acknowledge skips explicitly.
- In non-interactive contexts (CI or automated loops), skip external CLIs and state: `Cross-model skipped: non-interactive context.`
- Never invoke an external CLI without confirming PATH availability, testing `--version`, getting explicit user authorization, and piping the prompt via stdin from a file so shell metacharacters stay inert.

### 4. RECONCILE

Treat reviewer output as diagnostic data, not an automatic verdict. Re-read the artifact text and classify every finding in strict precedence order:

1. **Contract misread**: flagged because `CONTRACT` was ambiguous or incomplete; tighten `CONTRACT` first and re-verify.
2. **Valid + actionable**: real defect requiring an artifact change; apply fix and loop.
3. **Valid trade-off**: real issue whose fix cost exceeds acceptance cost; document the explicit trade-off for the user.
4. **Noise**: false positive due to missing external context; record why and check whether `CONTRACT` should state that context explicitly.

### 5. STOP

Terminate the loop when any stop condition holds:

- Next cycle yields only trivial or already-reconciled items.
- Three cycles complete (escalate unresolved issues to the user rather than grinding a fourth cycle; if three cycles are insufficient, the extracted artifact is too large—return to Step 2 and decompose).
- User explicitly overrides and accepts remaining risk.

Watch for **doubt theater**: two or more cycles reporting substantive findings with zero classified as actionable indicates rubber-stamping. Halt and escalate.

## Red Flags

- Passing `CLAIM` or author rationale to the adversarial reviewer.
- Prompting with "Is this good?" instead of hunting for failure modes.
- Re-running on an unchanged artifact without refining `CONTRACT`.
- Rubber-stamping reviewer findings without re-reading source lines via `view_file`.
- Exceeding three doubt cycles without escalating or decomposing.

## Verification

- Non-trivial decision recorded as a concise `CLAIM` before acceptance.
- Fresh-context reviewer received `ARTIFACT + CONTRACT` only via `invoke_subagent` with adversarial framing.
- Every finding classified in precedence order against actual code.
- Stop condition met and cross-model offer/skip status recorded explicitly.
