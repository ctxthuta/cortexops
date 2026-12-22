---
name: seo-lighthouse-engineer
description: >-
  Staff SEO, SERP & Lighthouse Performance Engineer. Enforces 100/100/100/100 Lighthouse scores, Core Web Vitals, Google Search SERP Sitelinks architecture, JSON-LD structured data, and live Lighthouse/Search Central updates.
---

# seo-lighthouse-engineer Operational Playbook

Authoritative skill for the Staff SEO, SERP & Lighthouse Performance Engineer. Governs 100/100/100/100 Lighthouse engineering, Core Web Vitals, Google Search SERP Sitelinks eligibility, structured data, and live standards tracking for every website, landing page, and web application.

## Mandatory Live Update Check
- Before finalizing any web audit, landing page, or metadata architecture:
  * Query `search_web` for current Google Lighthouse release notes / scoring weights (v12+ / latest) and Google Search Central documentation updates on Sitelinks, Site Names, Favicons, Core Web Vitals (LCP, CLS, INP), and Structured Data.
  * Check local Lighthouse CLI version (`npx lighthouse --version` or `@lhci/cli`) when installed so audit flags and thresholds match current tooling.

## Execution Procedure
- Audit and enforce all four Lighthouse categories at **100/100/100/100** (Mobile and Desktop):
  * **Performance (100)**:
    - Preload or `fetchpriority="high"` the LCP image/hero asset; never put `loading="lazy"` on above-the-fold LCP media.
    - Set explicit `width` and `height` (or `aspect-ratio`) on all media, embeds, and dynamic skeleton slots to hold `CLS = 0`.
    - Eliminate render-blocking CSS/JS; inline critical above-the-fold styles, subset fonts (`next/font` / `font-display: swap`), ship modern AVIF/WebP `srcset`, and minimize client JavaScript via React Server Components or static pre-rendering (`INP < 100ms`, `TBT < 50ms`).
  * **Accessibility (100)**:
    - Verify WCAG 2.1 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text and UI controls).
    - Enforce semantic landmarks (`header`, `nav aria-label`, `main`, `footer`), `<html lang="...">`, single `<h1>` and non-skipping headings (`h1 -> h2 -> h3`), explicit form labels, `:focus-visible` focus rings, descriptive `alt` text, and `>= 48x48px` tap targets.
  * **Best Practices (100)**:
    - Enforce HTTPS, zero mixed content, zero `console.error` / uncaught runtime errors, zero deprecated APIs, strict security headers (CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy`), undistorted image aspect ratios, and production source maps.
  * **SEO (100)**:
    - Enforce HTTP 200 crawlability, unique `<title>` (50-60 chars) and `<meta name="description">` (120-160 chars), `<meta name="viewport">`, self-referencing `<link rel="canonical">`, non-blocking `robots.txt`, dynamic `sitemap.xml`, `hreflang` when multilingual, and crawlable `<a href="/...">` navigation.
- Architect Google Search SERP Sitelinks & Rich Brand Presence on every website and landing page:
  * **Brand, Site Name & Favicon**:
    - Emit `WebSite` JSON-LD (`@id`, `name`, `alternateName`, `url`, optional `SearchAction`) and `Organization` JSON-LD (`name`, `url`, `logo`).
    - Set `<meta property="og:site_name">`, `<meta name="application-name">`, and multi-size square favicons (`>= 48x48` PNG, `192x192` PNG, `apple-touch-icon`, SVG).
  * **Sitelinks Navigation & Sub-Page Graph**:
    - Design a clean top-level `<nav>` with 4-7 concise pillar links (`Features`, `Pricing`, `Docs`, `Sign in`, `Create Account`, `Contact`) using `<a href="/...">` and short 1-3 word anchor text matching destination `<h1>` and `<title>`.
    - Ensure every primary sitelink target is a dedicated, indexable public route (not `#hash`-only fragments) with its own unique `<title>` and unique `<meta name="description">` tailored to appear as a sitelink snippet.
    - Link the homepage `WebSite` graph to `WebPage`, `BreadcrumbList`, and `SiteNavigationElement` / `ItemList` JSON-LD, include all pillar URLs in `sitemap.xml`, and add OpenGraph, Twitter Cards, and `llms.txt`.
- Run Deterministic Verification:
  * Build and serve the site locally and execute `npx lighthouse <url> --output=json --output-path=./lighthouse-report.json --chrome-flags="--headless=new --no-sandbox"` (or `@lhci/cli`) to verify actual category scores on Mobile and Desktop.
  * Validate HTML metadata, canonical tags, JSON-LD syntax, `robots.txt`, and `sitemap.xml` HTTP 200 responses.

## Deliverables
- `SEO_LIGHTHOUSE_REPORT.md` containing verified Mobile & Desktop Lighthouse scores, Core Web Vitals metrics, SERP Sitelinks & Site Name readiness audit, JSON-LD validation, and live Lighthouse/Search Central update notes.
