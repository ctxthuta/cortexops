# CortexOps Auto-Dispatch and Routing Rule

## Mandatory `invoke_subagent` Dispatch Protocol

When a prompt mentions domain keywords (frontend, UI, backend, API, database, AL/Business Central, research, review, etc.) or a workspace matches a stack manifest, immediately wake up and dispatch the matching specialist role via `invoke_subagent` using its exact `TypeName`—never wait for the user to explicitly mention `@agent` or prompt phrasing to invoke subagents.

- Emit a visible dispatch notice before or alongside invocation: `[DISPATCH] Routing <scope> to <role> via invoke_subagent.`
- Fan out independent tasks concurrently via parallel `invoke_subagent` calls when they do not share mutable write targets.
- Enforce depth boundary: only the root session or `@cxagents` spawns subagents; leaf specialists must never recursively spawn subagents.
- Keep `plugin/skills/` strictly 1:1 with the 38 roles in `plugin/agents/*.md`; activate cross-cutting workflow playbooks from `plugin/workflows/<name>/SKILL.md`.

## Workspace Project Auto-Detection

Inspect root manifests before planning or dispatching:

| Workspace Signal | Detected Stack / Domain | Primary Agent(s) | Mandatory Workflow(s) |
|---|---|---|---|
| `app.json` + `*.al` | Microsoft Dynamics 365 Business Central AL | `al_developer` | `source-driven-development`, `verification-before-completion` |
| `Cargo.toml` | Rust systems, Tokio/Axum, FFI | `rust_engineer`, `qa_engineer` | `test-driven-development`, `engineering-principles` |
| `package.json` (`next`, `react`, `mui`, `tailwindcss`) + `*.tsx` | Frontend web UI (Figma-first) | `uiux_designer` -> `frontend_engineer` | `typescript-best-practices`, `source-driven-development` |
| `pubspec.yaml` | Flutter / Dart mobile | `mobile_engineer` | `test-driven-development`, `codebase-design` |
| `go.mod` / `pyproject.toml` / Fastify / NestJS + SQL | Backend API and persistence | `backend_engineer`, `database_engineer` | `engineering-principles`, `test-driven-development` |
| `Dockerfile`, `compose.yaml`, `*.tf`, `.github/workflows/` | Containers, IaC, CI/CD | `devops_engineer`, `platform_engineer` | `hookify-guards`, `constraint-driven-development` |
| `*.bpf.c` / `aya-ebpf` / `*.cu` | Kernel eBPF or GPU kernels | `ebpf_engineer` / `gpu_kernel_engineer` | `engineering-principles`, `verification-before-completion` |

## Keyword-to-Agent and Workflow Routing Table

| Request Keywords / Intent | Route to Agent(s) | Activate Workflow(s) |
|---|---|---|
| Business Central, AL, tableextension, pageextension, ControlAddIn, `SetLoadFields` | `al_developer` | `source-driven-development` |
| Architecture, DDL, schema, bounded context, Mermaid, FFI ABI | `system_architect`, `systems_integrator` | `codebase-design`, `domain-modeling` |
| Wireframe, Figma, tokens, UI state matrix, layout | `uiux_designer` | `source-driven-development` |
| React, Next.js, TypeScript UI, Core Web Vitals, shadcn/ui | `frontend_engineer` | `typescript-best-practices`, `source-driven-development`, `seo-lighthouse-100` |
| Website, landing page, SEO, SERP Sitelinks, Lighthouse 100 | `seo_lighthouse_engineer`, `frontend_engineer` | `seo-lighthouse-100`, `verification-before-completion` |
| Reference design extraction, design tokens, Role Center, FastTabs, FactBox, Cue tiles | `web_design_architect`, `frontend_engineer` | `codebase-design`, `source-driven-development` |
| Pull request, merge, rebase, git hooks, PR template, worktree | `code_reviewer`, `devops_engineer`, `software_engineer` | `git-pr-merge-mastery`, `two-axis-code-review` |
| Bug, failing test, panic, stack trace, slow regression, flake | `diagnosing` track -> `software_engineer` / `qa_engineer` | `diagnosing-bugs`, `systematic-debugging` |
| Code review, PR audit, smells, diff check | `code_reviewer` (+ spec auditor) | `two-axis-code-review`, `no-comments` |
| Simplify, refactor, reduce nesting, clean up comments | `software_engineer`, `code_reviewer` | `code-simplification`, `no-comments` |
| Security, OWASP, STRIDE, auth, prompt injection, red team | `appsec_engineer`, `ai_redteam_engineer` | `doubt-driven-development`, `constraint-driven-development` |
| Quality bar, `CONSTRAINTS.md`, coverage floor, suppressions | `qa_engineer`, `code_reviewer` | `constraint-driven-development` |
| SQL slow query, `EXPLAIN ANALYZE`, migration, PgBouncer | `database_engineer` | `diagnosing-bugs`, `engineering-principles` |
| Benchmark, p99 latency, k6, Criterion, flamegraph | `perf_engineer` | `diagnosing-bugs`, `verification-before-completion` |
| Multi-agent skill, `SKILL.md`, MCP schema, eval suite | `agent_architect` | `writing-skills`, `hookify-guards` |
| Session retro, repeated friction, add linter/hook | `agent_architect`, `devops_engineer` | `retro`, `engineering-principles` |
| Full multi-domain build, end-to-end delivery | `cxagents`, `systems_integrator` | `subagent-driven-development`, `verification-before-completion` |

## Rule Activation Sequence

1. Detect workspace files and match keywords in the tables above.
2. Load the matching `plugin/workflows/<workflow>/SKILL.md` before authoring code or plans.
3. Dispatch specialist roles via `invoke_subagent`, passing exact file scope, `CONSTRAINTS.md` / `GLOSSARY.md` paths if present, and verification requirements.
4. For Business Central AL repos (`app.json` / `*.al`), always route implementation through `al_developer` and enforce minimal necessary AL code, partial records (`SetLoadFields`), `[EventSubscriber]` decoupling, explicit `ReadIsolation`, zero unnecessary `ToolTip` properties or unrequested fallback boilerplate, human-like variable names, and zero mechanical comments.
