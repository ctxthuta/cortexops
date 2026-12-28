# CortexOps Business Central Web UI & Design Reconstruction Standard

Modular policy for `web_design_architect` and `frontend_engineer` when extracting visual design tokens from reference websites and synthesizing enterprise web applications using Business Central UI architecture.

---

## 1. Fail-Closed Extraction & Clean Originality

* Extract only abstract visual primitives (`palette`, `typography`, `spacing`, `radii`, `shadows`, structural proportions) from public, non-gated URLs using `plugin/skills/web-design-architect/scripts/extract_design_tokens.js`.
* Stop immediately if a target URL renders CAPTCHA, Cloudflare Turnstile, anti-bot verification, or authentication barriers; never bypass access controls.
* Never duplicate proprietary brand copy, copyrighted logos, product trademarks, or verbatim source markup; synthesize original React / Next.js + Tailwind / shadcn/ui implementations cleanly from extracted tokens.

---

## 2. Business Central Web UI Architecture Primitives

Model generated enterprise web interfaces on Microsoft Dynamics 365 Business Central layout ergonomics:
* **App Shell:** `48px` top header (`Alt+Q` search trigger), concise Role Center nav bar, and sticky `44px` Promoted Action Ribbon (`Process`, `Posting`, `Navigate`, `Reports`).
* **Role Center:** Concise headline plus top-accented **Cue Tiles** (`4px` semantic accent bar, `tabular-nums` count, clean hover lift) and compact watchlist panes.
* **ListPage + FactBox:** Sticky-header dense data grid (`36px` row height) paired at `>= 1280px` with a collapsible `280px` right-hand FactBox inspector rail (sheet overlay below `1280px`).
* **Card / Document + FastTabs:** Collapsible `2-3` column FastTab form sections (`General`, `Lines`, `Invoicing`, `Shipping`) with inline editable document lines.

---

## 3. Deliverables & Component Hygiene

* Deliver `design-tokens.json`, `tokens.css` (mapped to both `--bc-*` and shadcn/ui semantic variables), and `UIUX_SPEC.md` before component generation.
* Cover all eight interactive states (`Default`, `Hover`, `Focus-Visible`, `Active`, `Disabled`, `Loading`, `Empty`, `Error`) with WCAG 2.1 AA contrast (`>= 4.5:1`).
* Use human-like identifier names (`cueTile`, `fastTabState`, `factBoxOpen`), keep components minimal, and avoid emojis or sentence-initial "Because".
