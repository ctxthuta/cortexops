---
name: typescript-best-practices
description: Enforces strict TypeScript modeling, boundary parsing, constructive types, exhaustive matching, and real integration testing when authoring or reviewing .ts and .tsx files.
disable-slash-command: true
---

# TypeScript Best Practices

## Overview

Apply `Type System Discipline` and `Boundary Discipline` in TypeScript syntax so invalid domain states fail `tsc --noEmit` rather than failing in production.

## Core Rules

| Rule | Standard |
|---|---|
| Discriminated unions | Model variants with a literal `kind` discriminant instead of optional-field bags (`{ ok: boolean; error?: string }`). |
| Branded types | Brand domain primitives (`type UserId = string & { readonly __brand: "UserId" }`) and construct via boundary parsers. |
| Constructive modeling | Express structural invariants directly (`[T, ...T[]]` for non-empty, `[T, T][]` for pairs, `{ startMs: number; durationMs: number }` for ranges). |
| Simplest total type | Keep `T[]` while operations stay total; strengthen to `NonEmpty<T>` only where looseness would force `!`, casts, or impossible-state throws. |
| `unknown` over `any` | Type all external payloads, JSON, and catch values as `unknown` at entry; zero `any` in production modules. |
| Schemas before hand guards | Use the repo's schema library (such as Zod with `z.infer`) at boundaries before writing manual property-by-property type guards. |
| Zero `as` casts | Eliminate unsafe assertions; narrow after runtime validation rather than coercing the compiler. |
| Narrowing hierarchy | Prefer `switch (x.kind)` > `in` > `typeof`/`instanceof` > verified `isX`/`hasX` guards > never `as`. |
| Truthful type guards | Every `isX` / `hasX` predicate must actually verify all claimed properties—a lying guard hides crashes behind type safety. |
| Exhaustiveness | Place `const _exhaustive: never = x;` in `default` switch arms so new union members fail compilation immediately. |
| `satisfies` over `as` | Use `satisfies` to validate config/map literals against a contract while preserving narrow literal inference. |
| Boundary containment | Keep `Record<string, unknown>` strictly inside boundary parsers; pass named domain types downstream. |
| Schema-derived types | Derive projections via `Pick`, `Omit`, `Parameters`, `ReturnType`, `Awaited`, and `typeof` instead of duplicating parallel interfaces. |
| Object arguments | Accept named option objects rather than multi-positional primitives (skip in per-frame hot loops, parsers, or tokenizers). |
| Real tests | Prefer real runtime primitives and leak/disposal checks over mock chains; mock only external systems unavailable locally. |
| Structured telemetry | Emit structured logger fields with correlation IDs; ship zero `console.log` calls in production code. |

## Verification

- `tsc --noEmit` (or workspace typecheck script) passes with exit code `0`.
- Diff audit confirms zero new `any`, `@ts-ignore`, `@ts-expect-error`, or unvalidated `as` casts in `.ts` / `.tsx` files.
- Unit/integration tests pass without mock-only assertions.
