---
name: git-pr-merge-mastery
description: Fail-closed Git, Pull Request, and Merge governance workflow covering merge-base resolution, landed-commit scope classification, head-binding, PR template integrity, independent review binding, staged-only hooks, and safe cleanup.
disable-slash-command: true
---

# Git, Pull Request & Merge Mastery

## Overview

Treat Git history, branch protection, pull requests, and merges as deterministic engineering gates rather than informal conventions. Never bypass checks with shallow assumptions, label trust, or blind `git add -A`.

## Branching & Staging Hygiene

- Never commit directly to `main` or `master` or run `git push --force` against shared branches. Always isolate work on scoped branches (`feat/...`, `fix/...`, `chore/...`) or dedicated worktrees (`using-git-worktrees`).
- Never run blind `git add -A` or `git add .`: inspect `git status` and stage explicit file paths so `.env`, credentials, local artifacts, and scratch directories stay untracked.
- Pre-commit hooks must inspect **staged paths only** (`git -c core.quotePath=false diff --cached --name-only -z`) rather than dirty working-tree scratch files, preventing `--no-verify` bypass habits while catching non-ASCII filenames and staged secrets.

## Fail-Closed Merge-Base & Change Classification

- Resolve `merge-base` against `origin/main` (or `GITHUB_BASE_REF`) explicitly and **fail closed** when history is shallow or missing (`fetch-depth: 0` required) — never confuse `"history unavailable"` with `"clean diff"`.
- Classify PR scope across **all landed commits** in `merge-base..HEAD` (including merge parents and without rename masking), checking file modes (`100644` plain only for docs-only; executables, symlinks, submodules, or code/CI edits force full verification). Never rely on PR labels, titles, or body claims to skip CI gates.
- When validating CI PR events (`refs/pull/N/merge`), bind the claimed head SHA to the **second parent** of the merge commit (or `HEAD` on non-merge checkouts) rather than accepting any parent.

## PR Authoring, Independent Review & Merge Gate

1. Run local verification and `cxops git preflight` (branch safety, `.skip`/`.only` test scan, sensitive files, secret scan, lint suppression audit).
2. Generate or fill the PR description (`cxops git pr-draft`) with concrete non-empty `## What and why` and `## How it was checked` sections — never submit empty bodies, `N/A` placeholders, or comment-hidden text.
3. Require independent review from a reviewer distinct from the author, bound to the exact candidate commit SHA (`isAncestor(reviewedSha, HEAD)`), so post-review commits cannot merge under a stale approval.
4. Keep related slices coherently batched per PR, merge only after all required checks and reviews pass on the exact head SHA, and clean up merged branches and worktrees only after verifying merge or PR closure.

## CLI Toolkit

- `cxops git preflight`: Run branch, merge-base, test-skip, secret, suppression, and optional PR-body gates.
- `cxops git scope`: Inspect merge-base resolution and landed-commit scope (`docs-only` vs `full`).
- `cxops git pr-draft`: Build a structured Markdown PR body from `merge-base..HEAD` commits and diff stats.
- `cxops git verify-pr --body <file>`: Validate PR markdown sections fail-closed against comment-reconstitution and placeholders.
- `cxops git verify-head <sha>`: Verify checked-out `HEAD` / merge second parent matches the expected commit SHA.
- `cxops git init-hooks`: Install safe staged-only `pre-commit` and `commit-msg` hooks in a repository.
