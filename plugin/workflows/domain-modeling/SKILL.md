---
name: domain-modeling
description: Builds and sharpens ubiquitous domain language in GLOSSARY.md and governs Architecture Decision Records with a strict three-part gate. Use when naming domain concepts, resolving terminology drift, or evaluating whether a design choice warrants an ADR.
disable-slash-command: true
---

# Domain Modeling

## Overview

Ambiguous terminology creates silent bugs when two modules interpret the same noun differently. Domain modeling challenges fuzzy terms in real time, cross-references terminology against code, records canonical definitions in `GLOSSARY.md`, and gates Architecture Decision Records (`docs/adr/`) so only durable trade-offs are persisted.

## Repository Layout

Create modeling files lazily—only when the first term or decision is resolved:

- **Single bounded context**: `GLOSSARY.md` at repository root and `docs/adr/0001-<slug>.md` for system decisions.
- **Multiple bounded contexts**: `GLOSSARY-MAP.md` at root mapping each context (`src/<context>/GLOSSARY.md`, `src/<context>/docs/adr/`) and inter-context event or shared-type contracts.

## Active Modeling Discipline

### 1. Challenge Conflicts Against `GLOSSARY.md`

Inspect `GLOSSARY.md` (if present) via `view_file` before designing. When a prompt or diff uses a term differently from its glossary definition, flag the conflict immediately and ask which meaning governs.

### 2. Sharpen Fuzzy or Overloaded Terms

Replace generic nouns (`account`, `item`, `record`, `process`) with precise domain terms (`Customer`, `LedgerAccount`, `Subscription`). Record rejected synonyms explicitly.

### 3. Probe Edge-Case Scenarios

Stress-test relationships with concrete edge cases (partial cancellations, expired holds, split shipments) to expose hidden state distinctions before code encodes the wrong model.

### 4. Cross-Reference Code Against Prose

Verify claimed domain rules against actual implementation files via `view_file`. When code and conversation disagree, surface the exact contradiction before building on top of it.

## `GLOSSARY.md` Rules

Update `GLOSSARY.md` inline as terms crystallize:

```markdown
# {Context Name}

{One or two sentences defining the context.}

## Language

**Order**:
A confirmed customer commitment to purchase one or more line items.
_Avoid_: Purchase, Cart, Transaction

**Invoice**:
A payment demand issued for a fulfilled **Order**.
_Avoid_: Bill, Charge
```

- Define what each concept *is* in one or two sentences, not implementation mechanics.
- Bold cross-referenced glossary terms inside definitions.
- Include `_Avoid_` synonyms so every agent and reviewer converges on one vocabulary.
- Exclude general programming concepts (timeouts, DTOs, retries) and exclude implementation details, specs, or scratch notes.

## Three-Part ADR Gate

Propose an ADR in `docs/adr/NNNN-<slug>.md` only when **all three** criteria hold:

1. **Hard to reverse**: changing course later carries substantial migration or rewrite cost.
2. **Surprising without context**: a future engineer reading the code cold would ask why this path was chosen.
3. **Result of a real trade-off**: genuine alternatives existed and one won for explicit constraints.

Skip the ADR if any criterion is false. Keep ADRs concise (one paragraph stating context, decision, and rationale, adding `Considered Options` or `Consequences` only when non-obvious). When a decision is superseded, write the new ADR noting the retired approach and delete the obsolete ADR rather than leaving stale guidance on disk.

## Verification

- `GLOSSARY.md` contains only project-specific domain terms with zero implementation leakage.
- Code identifiers in modified files match canonical glossary nouns instead of `_Avoid_` aliases.
- Every created ADR satisfies all three gate criteria and follows sequential numbering in `docs/adr/`.
