---
name: unslop
description: Strips AI-generated writing tells, vague metaphors, padding phrases, decorative punctuation, and passive hedging from technical prose, docs, skills, and reports. Use on any authored markdown, specification, ADR, or summary before delivery.
disable-slash-command: true
---

# Unslop

## Overview

AI-generated prose betrays itself through inflated vocabulary, crutch punctuation, vague abstractions, and hollow filler. Unslop edits technical text into crisp, concrete, active prose anchored in mechanisms and numbers.

## Execution Process

1. Scan the draft using `view_file` against every pattern group below.
2. Rewrite directly, preserving technical meaning and matching the target document's register.
3. Audit the revised text cold: identify any sentence that could sit unchanged in another project's documentation and cut or ground it in concrete mechanics.

## Patterns to Detect and Fix

### Content and Attribution

- **Superficial `-ing` clauses**: cut trailing participial glosses (`"...highlighting the importance"`, `"...ensuring reliability"`, `"...fostering maintainability"`). State the actual mechanism or delete.
- **Vague attributions**: replace `"Experts believe"`, `"Industry reports suggest"`, or `"Best practices dictate"` with named sources or direct engineering reasoning.

### Language and Vocabulary

- **Banned AI clichés**: replace `delve`, `crucial`, `pivotal`, `tapestry`, `landscape` (abstract), `testament`, `vibrant`, `foster`, `garner`, `interplay`, `intricate`, `showcase`, `underscore`, `enduring`, `additionally`, `game-changer`, `groundbreaking` with plain concrete verbs and nouns.
- **Inflated copulas**: replace `"serves as"`, `"stands as"`, `"boasts"`, `"features"` with `"is"` or `"has"`.
- **Contrastive clichés**: replace `"Not just X, but Y"` with direct statement of Y.
- **Forced triads and synonym cycling**: use the natural list count instead of padding to three; repeat the canonical term instead of rotating synonyms across a paragraph.
- **False ranges**: avoid `"from X to Y"` where X and Y do not sit on an ordered scale; list items directly.

### Style and Punctuation

- **Em dashes and narrative colons**: replace em dashes with periods or commas; keep colons before lists, block examples, or key-value pairs rather than mid-sentence connectors.
- **Decorative formatting**: remove all emojis, replace curly quotes with straight ASCII quotes, use sentence-case headings where appropriate, and avoid bolding every acronym.
- **Redundant inline-header lists**: convert `"**Performance:** Performance improved..."` into direct prose; keep bold lead-ins only when followed immediately by genuinely new concrete detail.

### Communication Artifacts and Filler

- **Chatbot residue and sycophancy**: strip `"I hope this helps"`, `"Certainly"`, `"Great question"`, `"Found the smoking gun"`.
- **Wordy connectors**: `"in order to"` -> `"to"`; `"due to the fact that"` -> `"since"` or `"given that"` (never start a sentence with `"Because"`, enforcing CortexOps `AGENTS.md`); delete `"it is important to note that"`; replace `"utilize"`/`"leverage"` with `"use"`, `"facilitate"` with `"help"`, `"numerous"` with `"many"`, `"in the event that"` with `"if"`.
- **Excessive hedging and hollow conclusions**: cut stacked qualifiers (`"could potentially may"` -> `"may"`) and generic wrap-ups (`"This sets a strong foundation..."`) in favor of concrete next checks or metrics.

### Abstract Metaphors and Plain Speech

- **Replace abstract metaphor nouns**: swap `substrate` -> `base`, `wedge` -> `add`, `vector` -> `path`/`method`, `harness` -> `runner`/`framework`, `surface` -> `interface`, `bedrock`/`scaffolding` -> `foundation`/`structure`, `ratchet` -> `monotonic floor`, `flywheel`/`north star`/`endgame` -> plain goal or mechanism name.
- **Mechanisms over vibes**: replace `"SQL you can read"` or `"stays close at hand"` with measurable properties (`".toSQL() prints the exact parameterized query string"`).
- **Active voice and strong verbs**: name the actor (`"the compiler rejects..."` instead of `"errors are prevented"`), break dense multi-clause sentences to one idea per sentence, drop weak adverbs (`"runs quickly"` -> latency number), avoid mannered aphorisms, and write complete grammatical sentences rather than cryptic arrow fragments in running prose.

## Verification

- Draft scanned for banned vocabulary, `-ing` filler, metaphor nouns, chatbot phrases, decorative emojis, and sentence-initial `Because`.
- Every remaining claim states a concrete file, mechanism, command, or number.
