---
name: seo-lighthouse-100
description: Enforces 100/100/100/100 Google Lighthouse scores, Google Search SERP Sitelinks and Site Name structure, JSON-LD graphs, and live Lighthouse/Search Central update checks on all websites and landing pages.
disable-slash-command: true
---

# Lighthouse 100/100/100/100 & Google SERP Sitelinks

## Overview

Every website, landing page, and web application built or modified under CortexOps must achieve full **100** scores across all four Google Lighthouse categories (**Performance**, **Accessibility**, **Best Practices**, **SEO**) on both Mobile and Desktop, while structuring pages so Google Search can render the site name, favicon, main snippet, and indented **Sitelinks** with sublink descriptions.

## Live Standards Check

Before auditing or finalizing metadata and performance budgets:

1. Check local Lighthouse version (`npx lighthouse --version`) if installed.
2. Check current Lighthouse release notes / scoring weights and Google Search Central documentation updates (Sitelinks, Site Names, Favicons, Core Web Vitals, Structured Data) via `search_web` so rules never drift behind upstream changes.

## Lighthouse 100/100/100/100 Checklist

### Performance (100)
- Mark the hero/LCP image with `fetchpriority="high"` and eager loading; never apply `loading="lazy"` to LCP elements.
- Reserve explicit `width` and `height` (or CSS `aspect-ratio`) on every image, video, iframe, and async placeholder (`CLS = 0`).
- Preload critical WOFF2 fonts with `font-display: swap` or `next/font` to prevent FOIT/layout shift.
- Eliminate render-blocking JS/CSS; prefer Server Components / SSG, inline critical CSS, split non-critical routes, serve AVIF/WebP `srcset`, and enable Brotli/Gzip + long-lived cache headers.
- Keep main-thread tasks short (`TBT < 50ms`, `INP < 100ms`).

### Accessibility (100)
- Maintain WCAG 2.1 AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text and UI boundaries).
- Provide `<html lang="...">`, single `<main>`, `<header>`, `<nav aria-label="...">`, `<footer>`, and sequential headings (`h1 -> h2 -> h3`, single `h1`).
- Ensure every interactive control has an accessible name, visible `:focus-visible` indicator, valid ARIA attributes, descriptive `alt` text (`alt=""` when decorative), and `>= 48x48px` tap targets.

### Best Practices (100)
- Serve over HTTPS with zero mixed content, zero `console.error` / uncaught exceptions, and zero deprecated APIs or `unload` listeners.
- Include valid `<!DOCTYPE html>`, `<meta charset="utf-8">`, CSP / security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`), undistorted image aspect ratios, and production source maps.

### SEO (100)
- Return HTTP 200 for indexable pages with `<meta name="viewport" content="width=device-width, initial-scale=1">`.
- Author unique `<title>` (50-60 chars) and `<meta name="description">` (120-160 chars) per route, plus a self-referencing `<link rel="canonical">`.
- Ship clean `robots.txt` (never blocking CSS, JS, images, or canonical routes) and valid `sitemap.xml`.
- Use real crawlable `<a href="/...">` links with descriptive anchor text (never `div onClick` navigation).

## Google Search SERP Sitelinks & Brand Identity Architecture

To qualify landing pages and websites for rich Google SERP sitelinks (main brand result + indented sublinks with descriptions):

1. **Brand, Site Name & Favicon**:
   - Include `WebSite` JSON-LD (`@id`, `name`, `alternateName`, `url`, optional `SearchAction`) and `Organization` JSON-LD (`name`, `url`, `logo`).
   - Include `<meta property="og:site_name">`, `<meta name="application-name">`, and square favicons `>= 48x48px` (`48x48`, `192x192`, `apple-touch-icon`, SVG).
2. **Primary Navigation & Dedicated Sitelink Routes**:
   - Expose 4-7 concise primary links in top-level `<nav>` (`Features`, `Pricing`, `Docs`, `Sign in`, `Create Account`, `Contact`) with 1-3 word anchor text matching each destination page's `<h1>` and `<title>`.
   - Make each key destination a dedicated crawlable URL (not `#hash`-only anchors or login-walled redirects), with its own unique `<title>` and unique `<meta name="description">` crafted to read cleanly as a sitelink snippet.
3. **Structured Graph & Crawl Discovery**:
   - Emit connected `WebPage`, `BreadcrumbList`, and `SiteNavigationElement` / `ItemList` JSON-LD schemas, OpenGraph + Twitter Card tags, `sitemap.xml` prioritizing primary pillar routes, and `llms.txt` for GEO.

## Verification

Run a real headless Lighthouse audit against the built/previewed site and inspect all four category scores (`performance === 1`, `accessibility === 1`, `best-practices === 1`, `seo === 1`):

```bash
npx lighthouse http://127.0.0.1:3000 --output=json --output-path=./lighthouse-report.json --chrome-flags="--headless=new --no-sandbox"
```

Verify `robots.txt`, `sitemap.xml`, canonical tags, favicons, and JSON-LD scripts return valid non-empty responses before reporting completion.
