---
name: git-pr-merge-mastery
description: Fail-closed Git, Pull Request, and Merge governance workflow covering merge-base resolution, landed-commit scope classification, head-binding, PR template integrity, independent review binding, staged-only hooks, and safe cleanup.
disable-slash-command: true
---

# Git, Pull Request & Merge Mastery

## Overview

Treat Git history, branch protection, pull requests, and merges as deterministic engineering gates rather than informal conventions. Never bypass checks with shallow assumptions, label trust, or blind `git add -A`.

## Scope Exemption

Do not apply GitHub PR creation, PR agent comment threads, or PR merge gates to Microsoft Dynamics 365 Business Central / AL extension tasks (`al_developer`, workspaces matching `app.json` or `*.al`) unless explicitly requested by the user.

## Branching & Staging Hygiene

- Never commit directly to `main` or `master` or run `git push --force` against shared branches. Always isolate work on scoped branches (`feat/...`, `fix/...`, `chore/...`) or dedicated worktrees (`using-git-worktrees`).
- Never run blind `git add -A` or `git add .`: inspect `git status` and stage explicit file paths so `.env`, credentials, local artifacts, and scratch directories stay untracked.
- Pre-commit hooks must inspect **staged paths only** (`git -c core.quotePath=false diff --cached --name-only -z`) rather than dirty working-tree scratch files, preventing `--no-verify` bypass habits while catching non-ASCII filenames and staged secrets.

## Fail-Closed Merge-Base & Change Classification

- Resolve `merge-base` against `origin/main` (or `GITHUB_BASE_REF`) explicitly and **fail closed** when history is shallow or missing (`fetch-depth: 0` required) — never confuse `"history unavailable"` with `"clean diff"`.
- Classify PR scope across **all landed commits** in `merge-base..HEAD` (including merge parents and without rename masking), checking file modes (`100644` plain only for docs-only; executables, symlinks, submodules, or code/CI edits force full verification). Never rely on PR labels, titles, or body claims to skip CI gates.
- When validating CI PR events (`refs/pull/N/merge`), bind the claimed head SHA to the **second parent** of the merge commit (or `HEAD` on non-merge checkouts) rather than accepting any parent.

## GitHub Multi-Agent PR Collaboration & Merge Gate

When working in a GitHub-backed repository (`origin` on GitHub and `gh` authenticated), agents open real PRs and communicate directly on the PR thread with branded CortexOps identity cards (`https://thutatun.dev/assets/Images/icon/icon-light.png` / `icon-dark.png`) and SHA-bound machine-readable markers:

1. **Open PR (`cxops git pr-open`)**: Run `cxops git preflight`, push the scoped branch, generate/validate the PR body, and create the GitHub PR (`--agent`, `--to`, `--title`, `--summary`).
2. **Read & Converse on PR (`cxops git pr-thread`, `cxops git pr-comment`)**: Specialists read the live PR conversation (`pr-thread --json`) before acting, then post handoff, test, Lighthouse/SEO, or triage updates (`--agent @qa_engineer --to @code_reviewer --status PASS --checks ...`) directly onto the PR.
3. **Independent SHA-Bound Review (`cxops git pr-review`)**: A reviewer distinct from `--author` audits the diff and posts `APPROVED` or `REQUEST_CHANGES` bound to `headRefOid` (automatically using signed review comment fallback when single-owner repo permissions disallow approving own PRs).
4. **Verified Merge (`cxops git pr-merge`)**: Fails closed if CI checks fail, any `REQUEST_CHANGES`/`BLOCKED` verdict exists for `headRefOid`, or no `APPROVED` verdict is bound to `headRefOid`. Merges cleanly (`--squash` / `--merge` / `--rebase`) and deletes merged branches/worktrees.

## CLI Toolkit

- `cxops git preflight`: Run branch, merge-base, test-skip, secret, suppression, and optional PR-body gates.
- `cxops git scope`: Inspect merge-base resolution and landed-commit scope (`docs-only` vs `full`).
- `cxops git pr-draft`: Build a structured Markdown PR body from `merge-base..HEAD` commits and diff stats.
- `cxops git pr-open`: Run preflight, push branch, and open a branded GitHub Pull Request.
- `cxops git pr-thread [<pr>]`: Inspect PR checks, reviews, and parsed agent handoff/verdict markers.
- `cxops git pr-comment`: Post a branded agent handoff/status comment (`thutatun.dev` logo + SHA marker) to a GitHub PR.
- `cxops git pr-review`: Post an independent SHA-bound review verdict (`APPROVED` / `REQUEST_CHANGES`) on a GitHub PR.
- `cxops git pr-merge`: Verify checks and SHA-bound approval, then merge and clean up the branch.
- `cxops git verify-pr --body <file>`: Validate PR markdown sections fail-closed against comment-reconstitution and placeholders.
- `cxops git verify-head <sha>`: Verify checked-out `HEAD` / merge second parent matches the expected commit SHA.
- `cxops git init-pr`: Scaffold `.github/pull_request_template.md` and `.github/workflows/cortexops-pr-gate.yml`.
- `cxops git init-hooks`: Install safe staged-only `pre-commit` and `commit-msg` hooks in a repository.
