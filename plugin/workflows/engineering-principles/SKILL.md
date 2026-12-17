---
name: engineering-principles
description: Consolidated index and execution contracts for eleven foundational engineering principles—domain modeling, boundary discipline, type-system proof, idempotence, subtraction-first, reader-load minimization, full caller migration, state separation, verifiable sequencing, behavior-focused testing, and structural encoding.
disable-slash-command: true
---

# Engineering Principles

## Overview

These eleven principles govern architecture, implementation, refactoring, and testing across CortexOps. Apply them as concrete design checks rather than abstract ideals.

## 1. Model the Domain

Encode domain rules directly in data structures instead of scattering conditionals and synchronized booleans across files.

- **Reach for**: state machines over phase booleans, sum types / discriminated unions over multi-file `if` chains, lookup tables/registries over repeated switches, domain-owned modules over temporal pipelines (`load -> validate -> transform -> save`).
- **Diagnostic test**: if a new requirement adds another branch to an existing `if/else` chain or introduces a second boolean that must stay synchronized with a first, the domain model is missing.

## 2. Boundary Discipline

Place validation, parsing, type narrowing, and defensive error handling at system boundaries (CLI args, HTTP/RPC payloads, config files, env vars, database rows); trust internal domain types unconditionally and keep business logic in pure functions.

- Parse raw bytes/untyped maps into named domain types once at entry; never leak transport or wire types across internal modules.
- **Diagnostic test**: ask *"Is this data crossing a system boundary right now?"* and *"Can this become a pure function called by a thin shell?"*

## 3. Type System Discipline

Use static types as a proof system to make illegal states unrepresentable rather than catching contradictions at runtime.

- **Sum types over optional bags**: replace `{ completed: boolean; completedAt?: Date }` with `{ kind: 'open' } | { kind: 'done'; at: Date }`.
- **Constructive shapes**: model non-empty lists as `(head, rest)` and ranges as `(start, duration)` instead of runtime length/order checks.
- **Brand semantic primitives**: wrap `UserId` vs. `OrderId` (newtypes in Rust, branded intersections in TS) so mismatched IDs fail compilation.
- **Exhaustive matching and zero lies**: require compiler-checked exhaustiveness (`match`, `never` binding) and reject unchecked casts.
- **Derive from authoritative schemas**: generate types from SQL DDL, OpenAPI, Protobuf, or schema validators rather than hand-maintaining duplicates.
- **Strengthen only at partiality**: keep plain types while operations stay total (`sum(T[])`); require stronger types only where partiality would force `!` or a panic (`head(NonEmpty<T>)`).

## 4. Make Operations Idempotent

Design CLI commands, migrations, setups, and background loops so crashes, partial runs, and retries converge cleanly to the target state.

- Scan existing state, clean stale artifacts by content equivalence, use PID/ownership checks for stale locks, and regenerate fresh inputs per cycle.
- **Diagnostic test**: trace what happens if the command runs twice consecutively or aborts halfway through every mutating step.

## 5. Subtract Before You Add

Remove dead paths, redundant guards, obsolete wrappers, and unused abstractions before adding new capability.

- Adding features onto accidental complexity compounds maintenance cost; shrinking the surface first clarifies the real design.
- Build only the minimum code required for observed spec requirements—no speculative flags, validators, wrappers, or compatibility shims. Ask the user for clarification instead of guessing when requirements are ambiguous.
- Name symbols with natural, human-like domain terms (`invoice`, `custEntry`, `retryCount`, `tx`) rather than AI-patterned bloat (`processedData`, `resultList`, `tempValue`, `finalOutput`).

## 6. Minimize Reader Load

Optimize for the human or agent reading the code cold along two independent axes: **layers to trace** (indirection depth) and **mutable state to hold in working memory**.

- Collapse single-caller wrappers and pass-through layers that repeat the same arguments without compressing complexity.
- Shrink state scope: pure returns > locals > object fields > module state > globals. Derive values instead of synchronizing copies.
- **Diagnostic test**: a new reader should answer *"Where does X come from?"* and *"What can mutate X?"* in under 30 seconds.

## 7. Migrate Callers Then Delete Legacy APIs

When adopting a better internal contract without external backward-compatibility constraints, migrate every internal caller and delete the legacy API in the same refactor wave.

- Dual-path compatibility shims turn the codebase append-only and double test maintenance.
- Update or remove tests tied only to retired internals.

## 8. Separate Before Serializing Shared State

When concurrent workers or subagents write data, eliminate shared mutable targets before reaching for locks.

- Give independent actors owned files, keys, or worktrees and merge only at the read/aggregation boundary (two workers mutating distinct keys inside one shared JSON file is still a race).
- When one canonical write target is a hard invariant, enforce serialization structurally (single-writer actor, atomic rename/CAS, sequential phases, lockfiles)—never via prose conventions.

## 9. Sequence Work into Verifiable Units

Break multi-step migrations, refactors, and sweeps into minimal before/after units that each end in a green verification command.

- Verify every unit before advancing (`red -> green` per step) rather than batching unverified edits.
- Stack commits/PRs in proof order (failing test -> fix, subtraction -> reshape, baseline -> optimization) so reviewers can replay confidence step by step.

## 10. Test Behavior, Not Implementation

Exercise modules through their caller-facing interface and assert concrete observable outputs or state changes against literal expectations.

- **Kill check**: ask whether a test would still pass if every imported function returned `undefined`. Reject or rewrite weak assertions (`toBeDefined`, `not.toThrow`), mock-only call assertions (`toHaveBeenCalled` without payload/state checks), self-referential expectations (`expect(f(x)).toBe(f(x))`), constant restatements, and fixture-asserting-fixture tests.

## 11. Encode Lessons in Structure

When correcting the same mistake twice, replace repeated prose instructions with a mechanical gate.

- Choose the strongest available enforcement: unrepresentable compile-time type > linter/banned-API CI rule > canonical helper > runtime assertion > crisp doc example.
- Route every failure or user correction immediately rather than relying on future memory.
