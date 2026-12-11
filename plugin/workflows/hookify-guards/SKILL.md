---
name: hookify-guards
description: Enforces operational safety guards for multi-host plugin installs, version-keyed caches, canonical vs. mirror paths, confirmation gates, and CortexOps link/clean-code parity. Use when modifying plugin manifests, linking workspaces, or releasing framework updates.
disable-slash-command: true
---

# Hookify Operational Guards

## Overview

Prose checklists fail silently under tool-call velocity, especially across multi-host plugin caches and shell heredocs. Operational guards enforce concrete pre-write and post-edit verification rules around install state, cache invalidation, confirmation gates, and CortexOps repository invariants.

## Guard Patterns

### 1. Source State Is Not Install State

Reading a repository file or remote manifest proves what is **committed**, never what is **installed** on a host. Verify the live artifact on disk for every target platform before reporting a host as updated:

| Host / Surface | Live Artifact to Inspect via `run_command` / `view_file` |
|---|---|
| Antigravity global plugin | `~/.gemini/config/plugins/cortexops` and `~/.gemini/config/agents/` |
| Antigravity workspace plugin | `<workspace>/.agents/plugins/cortexops` and `<workspace>/.agents/agents/` |
| Claude Code plugin cache | `~/.claude/plugins/cache/` (active version directory contents) |
| OpenAI Codex plugin cache | `~/.codex/config.toml` (`last_revision`) and `~/.codex/plugins/cache/` |

Record `"carried over"` or `"not re-checked"` honestly rather than inferring host install state from a git commit or sibling host.

### 2. Version-Keyed Cache Invalidation

Plugin updaters (`claude plugin update`, marketplace caches) compare **version strings**, not git commits. Content-only edits without a version bump cause updaters to report *"already at latest version"* and leave stale cache files untouched.

Before assuming an update propagated:

1. Run the host updater or `cxops link`.
2. List the target cache/link directory and inspect file timestamps/contents (`diff` or `ls -la`) to confirm new files actually landed.
3. Bump plugin versions in synchronized manifests (`package.json`, `plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.codex-plugin/plugin.json`) whenever releasing content changes to version-keyed hosts.

### 3. Canonical Path and Mirror Parity

Never update a secondary mirror without updating and verifying the canonical source (and vice versa):

- In CortexOps, `AGENTS.md` (repo root) and `plugin/rules/AGENTS.md` must remain **byte-identical**.
- After editing `plugin/` or `.agents/agents/`, run `node ./bin/cxops.js link` (or `./cx link`) and `python3 verify_agents.py` via `run_command` so global/workspace links reflect current files.
- Keep `plugin/skills/` strictly aligned 1:1 with `plugin/agents/*.md` (36 roles); place incorporated workflow playbooks under `plugin/workflows/<name>/SKILL.md` and modular rules under `rules/`.

### 4. Confirmation Gates Before Global Writes

When configuring model mappings, rewriting global host configs (`~/.gemini/`, `~/.claude/`, `~/.codex/`), or changing CI/pre-commit hooks, present the current vs. proposed state and obtain explicit user approval before writing. Validate any model or tool identifier against the active runtime harness—never import foreign IDE-specific model slugs.

### 5. Shell-Inclusive Guard Coverage

Guards that watch only structured file-edit tools miss writes performed via shell redirection or heredocs (`cat <<'EOF' > ...`, `tee`, `sed -i`). Apply link, clean-code, and secret-redaction checks across all diffed files in git regardless of how the edit was written.

### 6. CortexOps Clean-Code Guards

Run automated verification before finishing any plugin or rule change:

- Zero Unicode emojis across code, markdown, and logs.
- Zero sentences or comments starting with `"Because"`.
- Zero numbered steps in code comments (`// Step 1:`, `# 1.`).
- Zero weakened constraints or unrequested suppressions in `git diff`.

## Verification

- `python3 verify_agents.py` and `node ./bin/cxops.js link` (when updating installed links) executed with exit code `0`.
- `AGENTS.md` and `plugin/rules/AGENTS.md` confirmed byte-identical when either is touched.
- Clean-code regex checks and strict plugin validation (`agy plugin validate plugin --strict --json` when `agy` is available) report zero findings.
