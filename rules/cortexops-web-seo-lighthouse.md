# CortexOps Web SEO, SERP Sitelinks & Lighthouse 100 Rule

Modular rule governing every website, landing page, marketing site, and web application (`cxops link` / `cxops rules`).

## 1. Mandatory Lighthouse 100/100/100/100 Target

Whenever building or modifying web pages, landing pages, or web apps:

- Target **100** across all four Lighthouse categories (**Performance**, **Accessibility**, **Best Practices**, **SEO**) on both Mobile and Desktop presets.
- Performance: prioritize LCP media (`fetchpriority="high"`, eager loading), reserve explicit dimensions (`width`/`height` or `aspect-ratio`) for zero CLS, subset/preload fonts (`font-display: swap`), minimize client JS, eliminate render-blocking resources, and serve AVIF/WebP + Brotli/Gzip.
- Accessibility: WCAG 2.1 AA contrast (`>= 4.5:1` / `>= 3:1`), semantic landmarks (`header`, `nav`, `main`, `footer`), sequential headings (`h1 -> h2 -> h3`), explicit accessible names, visible `:focus-visible` states, and `>= 48x48px` tap targets.
- Best Practices: HTTPS, zero console errors, zero deprecated APIs, strict security headers, valid HTML5 doctype/UTF-8, and proper aspect ratios.
- SEO: HTTP 200 crawlable pages, unique `<title>` (50-60 chars) and `<meta name="description">` (120-160 chars), `<meta name="viewport">`, self-referencing `<link rel="canonical">`, non-blocking `robots.txt`, valid `sitemap.xml`, and real `<a href="/...">` links.

## 2. Google Search SERP Sitelinks & Brand Identity

Every website or landing page must be architected to earn rich Google SERP sitelinks and brand identity display:

- Emit `WebSite` (`name`, `alternateName`, `url`) + `Organization` (`name`, `url`, `logo`) + `BreadcrumbList` + `SiteNavigationElement` / `ItemList` JSON-LD schemas alongside `<meta property="og:site_name">`, OpenGraph, Twitter Cards, and square favicons (`>= 48x48px`).
- Structure top-level `<nav>` with 4-7 concise primary links (`Features`, `Pricing`, `Docs`, `Sign in`, `Create Account`, `Contact`) pointing to dedicated, crawlable sub-routes with matching `<h1>`/`<title>` and unique `<meta name="description">` snippets.
- Include `sitemap.xml` and `llms.txt` covering all primary sitelink pillar routes.

## 3. Live Standards Tracking & Verification

- Check current Lighthouse scoring/audit updates and Google Search Central updates (Sitelinks, Site Names, Core Web Vitals, Structured Data) via `search_web` or local `lighthouse --version` before finalizing audits.
- Dispatch `@seo_lighthouse_engineer` alongside `@frontend_engineer` on web/landing page work and verify actual scores with `npx lighthouse` or `@lhci/cli` instead of assuming 100s.
