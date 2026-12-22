# CortexOps Git, Pull Request & Merge Governance Rule

Modular rule governing Git operations, pull requests, CI gates, and merges (`cxops link` / `cxops rules`).

## 1. Staging, Commits & Branch Safety

- Never commit directly to `main`/`master` or force-push shared branches; isolate changes on feature branches or worktrees.
- Stage changes by explicit file path (never `git add -A`) and keep `.env`, private keys, backups, and scratch artifacts unstaged.
- Use staged-only pre-commit checks (`core.quotePath=false`, `-z` NUL-delimited paths) and block temporary `WIP` / `fixup!` subjects before PR submission.

## 2. Fail-Closed Diff, Merge-Base & PR Verification

- Resolve `merge-base` against `origin/main` (or `GITHUB_BASE_REF`) and fail closed on shallow clones (`fetch-depth: 0` required); never treat missing history as a clean diff.
- Classify scope across all landed commits in `merge-base..HEAD` (including merge parents and file modes) rather than trusting PR labels or titles.
- Bind pull-request checks to the exact head SHA (second parent on 2-parent merge refs, `HEAD` on single-parent checkouts) and require independent review distinct from the implementer.
- Validate PR descriptions (`## What and why`, `## How it was checked`) with real check outcomes and zero `N/A` or comment-hidden placeholders.

## 3. Anti-Bypass & Post-Merge Cleanup

- Run `cxops git preflight` (plus native tests/linters) before opening or merging a PR; reject `.skip`/`.only` test exclusions, added suppressions, and staged credentials.
- Clean up temporary worktrees and branches only after confirming the PR is merged or closed with no unmerged unique commits.
