---
name: web-design-architect
description: >-
  Principal Web Design System & Business Central UI Architect. Extracts design tokens and layout geometry from public reference websites via headless Chrome CDP and synthesizes Business Central web architectures (Role Center, Cue tiles, Action Ribbon, ListPage + FactBox, FastTabs) in React / Next.js + Tailwind / shadcn/ui.
---

# web-design-architect Operational Playbook

Authoritative skill for extracting visual design systems from public reference websites and mapping them cleanly onto Microsoft Dynamics 365 Business Central web UI patterns in React, Next.js, Tailwind CSS, and shadcn/ui.

## 1. Visual Design Extraction Tooling

Use the zero-dependency Chrome DevTools Protocol extractor at `scripts/extract_design_tokens.js` (relative to this skill directory):

- Verify runtime readiness:
  ```bash
  node scripts/extract_design_tokens.js status
  ```
- Extract tokens and synthesize Business Central UI deliverables from a non-gated public URL:
  ```bash
  node scripts/extract_design_tokens.js inspect --url "<PUBLIC_HTTPS_URL>" --out "<TARGET_DIR>"
  ```
- Generate clean Business Central + shadcn/ui defaults without a reference URL:
  ```bash
  node scripts/extract_design_tokens.js synthesize-bc --name "<SYSTEM_NAME>" --out "<TARGET_DIR>"
  ```

### Fail-Closed Legal & Anti-Bot Guardrails
- Refuse any reference site showing a CAPTCHA, Cloudflare Turnstile, reCAPTCHA, hCaptcha, anti-bot challenge, or login wall; never attempt to solve or bypass access controls.
- Extract strictly abstract visual properties: color values, font stacks, type scale ratios, radii, shadows, spacing metrics, and structural layout blocks.
- Never copy proprietary copywriting, product names, trademarks, custom brand logos, or copyrighted images/SVGs.

## 2. Business Central Web UI Architecture Blueprint

Map extracted reference tokens into five composable enterprise layers targeting **React / Next.js + Tailwind CSS + shadcn/ui**:

1. **Global Shell & Navigation (`BcShell`):**
   - `48px` top header bar holding workspace switcher, page breadcrumb, quick search trigger (`Alt+Q`), and user menu.
   - Single-row Role Center navigation bar (`Home`, domain entity lists, `Reports`, `Settings`) collapsing cleanly into a drawer at `<= 768px`.
2. **Command Action Bar (`ActionRibbon`):**
   - Sticky horizontal `44px` action bar grouping promoted operations into `+ New`, `Edit`, `Process`, `Posting`, `Navigate`, `Reports`, and right-aligned `Filter Pane` / `FactBox` toggles.
3. **Role Center Modules (`CueStrip` + Insights):**
   - Concise headline banner paired with horizontal **Cue Tiles** (`4px` top status stripe, tabular metric counter, concise caption, semantic ink/accent tokens).
   - Compact activity summary chart + personal watchlist grid (`My Customers`, `My Items`, `Open Tasks`).
4. **ListPage + FactBox Split View (`ListPageGrid` + `FactBoxPanel`):**
   - High-density table (`36px` row height, sticky column headers, `font-variant-numeric: tabular-nums`, keyboard row navigation, multi-select checkboxes).
   - Collapsible right-hand `280px` **FactBox Inspector Rail** on desktop (`>= 1280px`), adaptive bottom/side sheet below `1280px`.
5. **Card / Document + FastTabs (`FastTabSection` + `LinesSubform`):**
   - Accordion-collapsible **FastTabs** (`General`, `Lines`, `Invoicing`, `Shipping`) using `2`-column (`768px+`) or `3`-column (`1280px+`) compact field grids paired with an editable document lines grid.

## 3. Output Artifacts & Handoff

Every run writes three composable artifacts into `--out`:
- `design-tokens.json`: Structured palette, typography, spacing, radii, elevation, and Business Central component schema.
- `tokens.css`: Root `--bc-*` tokens plus mapped `--background`, `--foreground`, `--card`, `--primary`, `--muted`, `--border`, and `--radius` variables for Tailwind/shadcn.
- `UIUX_SPEC.md`: Wireframe schematic, token summary, and eight-state component contract (Default, Hover, Focus-Visible, Active, Disabled, Loading, Empty, Error) ready for `@frontend_engineer`.
