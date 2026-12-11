# CortexOps Operational Guardrails

Deterministic guards adapted from `hookify` and CortexOps repository invariants. Treat violations as hard blockers unless explicitly waived by a time-boxed, owner-assigned exception.

## 1. Source State Is Not Install State

Committed edits do not update live agent hosts automatically. After modifying `plugin/`, `.agents/agents/`, or manifests:

- Run `node ./bin/cxops.js link` (or `./cx link`) and `python3 verify_agents.py` via `run_command`.
- Verify live artifacts on disk rather than inferring install state from git status:
  * Antigravity global: `~/.gemini/config/plugins/cortexops` and `~/.gemini/config/agents/`
  * Antigravity workspace: `<workspace>/.agents/plugins/cortexops` and `<workspace>/.agents/agents/`
  * Claude Code cache: `~/.claude/plugins/cache/`
  * Codex config and cache: `~/.codex/config.toml` and `~/.codex/plugins/cache/`
- If a host was not inspected directly, mark its state as `not re-checked` rather than assuming parity.

## 2. Cache, Version, and Structural Parity

- **Version-keyed caches**: plugin updaters compare manifest version strings, not git commits. Whenever releasing content updates to cached hosts, bump versions across synchronized manifests (`package.json`, `plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.codex-plugin/plugin.json`) and confirm cache directory contents changed after updating.
- **Mirror parity**: keep `AGENTS.md` (repo root) and `plugin/rules/AGENTS.md` byte-identical.
- **Role parity constraint**: keep `plugin/skills/` strictly aligned 1:1 with the 36 roles in `plugin/agents/*.md` (`skills == 36`, `agents == 36`, `rules == 1` inside `plugin/`) so `test_t3_05` and `test_s3_agy_plugin_validate` remain green. Place incorporated workflows in `plugin/workflows/<name>/SKILL.md` and modular rules in `rules/`.

## 3. Quality Floor and Anti-Cheating Guards

Never take the cheapest path to a green check by weakening the bar:

- **Zero new suppressions**: reject new `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `biome-ignore`, `# noqa`, `# type: ignore`, `istanbul ignore`, `Stryker disable`, `nosemgrep`, `gitleaks:allow`, or safety-bypassing `#[allow(...)]`.
- **Zero threshold erosion**: never lower coverage, bundle, latency, or severity budgets in `CONSTRAINTS.md` or CI configs to make a failing branch pass.
- **Zero weakened tests**: never add `.skip`, delete failing tests, or strip assertions to force exit code `0`.
- **Zero unfinished stubs or silent catches**: reject `TODO` placeholders, `todo!()`, `throw new Error("Not implemented")`, or empty `catch {}` blocks in shipped paths.
- **Mandatory secret redaction**: run secret scanners with `--redact` (such as `gitleaks dir . --redact --no-banner`) and replace sensitive output fields with `<REDACTED>` before printing logs.

## 4. Confirmation Gates and Shell-Inclusive Coverage

- **Global config confirmation**: show current vs. proposed mappings and obtain explicit user approval before modifying global configs (`~/.gemini/`, `~/.claude/`, `~/.codex/`), model routing files, or CI/hook gates.
- **Shell-inclusive validation**: apply clean-code and constraint guards to the full `git diff` plus untracked files—whether edits came from structured file tools or bash heredocs (`cat >`, `tee`, `sed -i`).

## 5. Mandatory Formatting and Hygiene Invariants

Enforce across every authored source file, comment, markdown doc, skill, rule, and report:

- **Zero emojis**: zero Unicode emojis anywhere.
- **Zero sentence-initial `Because`**: never start a sentence, bullet clause, log line, or comment with `Because` (use `Since`, `Given that`, or direct active causation).
- **Zero numbered step comments**: prohibit `// Step 1:`, `# 1.`, or similar procedural banners in code comments.
- **Valid Markdown and YAML**: verify every `SKILL.md` has valid YAML frontmatter (`name` matching folder name, clean `description`) and zero unclosed markdown code fences.
