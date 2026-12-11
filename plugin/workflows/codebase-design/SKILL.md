---
name: codebase-design
description: Designs deep modules with small interfaces, clean Feathers seams, and high caller leverage. Use when shaping module boundaries, refactoring shallow pass-through wrappers, deciding where seams live, or making code testable through its public interface.
disable-slash-command: true
---

# Codebase Design

## Overview

Design **deep modules**: substantial behavior behind a small interface, placed at a clean seam, and tested through that interface. Depth creates **leverage** for callers and **locality** for maintainers so changes, invariants, and tests concentrate in one place rather than scattering across call sites.

## Core Vocabulary

Use these terms consistently when evaluating designs:

- **Module**: any unit with an interface and an implementation (function, class, package, or vertical slice).
- **Interface**: everything a caller must know to use the module safely—types, invariants, ordering rules, error modes, configuration, and performance expectations.
- **Implementation**: internal code behind the interface.
- **Depth**: caller leverage per unit of interface learned (not raw lines-of-implementation to lines-of-interface ratio, which rewards padding).
- **Seam** (Michael Feathers): the location where behavior can be altered without editing call sites in place. Distinct from DDD bounded-context boundaries.
- **Adapter**: a concrete implementation plugged into a seam (for example, a Postgres repository vs. an in-memory fake).

## Deep vs. Shallow Modules

- **Deep module**: small interface (few methods, simple parameters, clear invariants) hiding rich internal logic, state management, or error recovery.
- **Shallow module**: wide interface (many options, pass-through methods, mirrored types) over thin forwarding code.

Ask three tightening questions on every new interface:

1. Can related methods collapse into fewer entry points?
2. Can parameter bags or boolean flags simplify into cohesive domain types?
3. Can ordering, retries, or normalization move inside the module so callers stop repeating them?

## Structural Tests and Principles

- **The Deletion Test**: imagine deleting the module. If complexity vanishes, the module was a shallow pass-through. If identical complexity reappears across N callers, the module earns its keep.
- **Interface as Test Surface**: callers and tests cross the same external seam. Needing to mock internals or reach past the interface signals the module shape is wrong.
- **Seam Earned by Variance**: one adapter indicates a hypothetical seam; two concrete adapters indicate a real seam. Do not introduce abstraction interfaces unless behavior actually varies across the seam.
- **Internal vs. External Seams**: keep a module externally deep while composing its implementation from small internal seams if internal tests need isolation.

## Designing for Testability

1. **Accept dependencies instead of constructing them**: inject clocks, gateways, and storage adapters at the seam rather than instantiating concrete clients inside domain functions.
2. **Return computed results instead of mutating inputs**: pure value returns eliminate shared-state setup and assertion boilerplate in tests.
3. **Shrink the surface area**: fewer entry points and narrower inputs cut test combinatorics proportionally.

## Exploring Alternatives (Design-It-Twice)

For high-leverage interfaces, dispatch two or three parallel subagents via `invoke_subagent` (for example `system_architect` or `software_engineer`) to propose distinct interface shapes, then compare candidates on interface size, seam placement, caller ergonomics, and testability before writing implementation code.

## Verification

- Every new or refactored module passes the Deletion Test.
- Tests exercise the module through its public interface rather than mocking private helpers.
- No single-adapter pass-through wrappers remain unless required by an active external seam.
