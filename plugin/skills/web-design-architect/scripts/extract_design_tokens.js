#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const DEFAULT_PALETTE = {
  background: '#F4F6F9',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF2F6',
  ink: '#111827',
  mutedInk: '#4B5563',
  accent: '#0078D4',
  accentInk: '#FFFFFF',
  border: '#D1D5DB',
  success: '#107C10',
  warning: '#CA5010',
  danger: '#A4262C'
};

/**
 * Locate headless Chromium/Chrome binary across Linux, macOS, and Windows.
 */
function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);

  for (const bin of candidates) {
    if (fs.existsSync(bin)) {
      return bin;
    }
  }
  return null;
}

function normalizeHex(rawColor) {
  if (!rawColor || typeof rawColor !== 'string') {
    return null;
  }
  const str = rawColor.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(str)) {
    return str.toUpperCase();
  }
  if (/^#[0-9a-f]{3}$/.test(str)) {
    return (
      '#' +
      str[1] + str[1] +
      str[2] + str[2] +
      str[3] + str[3]
    ).toUpperCase();
  }
  const m = str.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (!m) {
    return null;
  }
  if (m[4] !== undefined && parseFloat(m[4]) < 0.08) {
    return null;
  }
  const hex = [m[1], m[2], m[3]]
    .map((n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0'))
    .join('');
  return `#${hex.toUpperCase()}`;
}

function rgbLuminance(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function colorSaturation(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx === mn) {
    return 0;
  }
  return (mx - mn) / (1 - Math.abs(mx + mn - 1));
}

/**
 * Minimal Chrome DevTools Protocol WebSocket client built on Node 22 WebSocket.
 */
class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  _rejectPending(err) {
    for (const entry of this.pending.values()) {
      entry.reject(err);
    }
    this.pending.clear();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(new Error(`CDP socket failed: ${err.message || 'connection error'}`));
      };
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onError);
      };
      this.ws.addEventListener('open', onOpen);
      this.ws.addEventListener('error', onError);
    });

    this.ws.addEventListener('close', () => {
      this._rejectPending(new Error('CDP socket closed unexpectedly'));
    });

    this.ws.addEventListener('error', () => {
      this._rejectPending(new Error('CDP socket error'));
    });

    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
        } else {
          entry.resolve(msg.result || {});
        }
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) {
      payload.sessionId = sessionId;
    }
    return new Promise((resolve, reject) => {
      this.pending.set(id, { method, resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  close() {
    this._rejectPending(new Error('CDP connection closed'));
    try {
      this.ws.close();
    } catch {
      // Ignore close state errors on cleanup.
    }
  }
}

function launchChromeBrowser(chromeBin, userDataDir) {
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank'
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  const wsUrlPromise = new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for headless Chrome DevTools endpoint'));
    }, 15000);

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to spawn headless Chrome: ${err.message}`));
    });

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });

    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Headless Chrome exited prematurely with code ${code}`));
    });
  });

  return { proc, wsUrlPromise };
}

const IN_PAGE_EXTRACT_SCRIPT = `(() => {
  const text = (document.body && document.body.innerText || '').slice(0, 4000);
  const title = document.title || '';
  const gateSignals = [
    document.querySelector('[class*="cf-turnstile"], [data-sitekey], iframe[src*="turnstile"], iframe[src*="recaptcha"], iframe[src*="hcaptcha"]'),
    /verify you are human|checking your browser|just a moment|attention required!\\s*\\|\\s*cloudflare|enable cookies and javascript/i.test(title + '\\n' + text)
  ];
  if (gateSignals[0] || gateSignals[1]) {
    return { gated: true, reason: 'Anti-bot or CAPTCHA challenge detected; extraction aborted fail-closed.' };
  }

  const bodyStyle = getComputedStyle(document.body || document.documentElement);
  const htmlStyle = getComputedStyle(document.documentElement);

  const bgCounts = new Map();
  const fgCounts = new Map();
  const accentCandidates = [];
  const radii = new Set();
  const shadows = new Set();

  const elements = Array.from(document.querySelectorAll('body, main, header, nav, section, article, aside, div, a, button, input, h1, h2, h3, p, span, table, th, td')).slice(0, 450);
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const area = Math.min(rect.width * rect.height, 400000);
    const st = getComputedStyle(el);

    if (st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      bgCounts.set(st.backgroundColor, (bgCounts.get(st.backgroundColor) || 0) + area);
    }
    if (st.color) {
      fgCounts.set(st.color, (fgCounts.get(st.color) || 0) + area);
    }
    if (el.tagName === 'BUTTON' || el.tagName === 'A' || (el.getAttribute('role') === 'button')) {
      if (st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        accentCandidates.push(st.backgroundColor);
      }
      if (st.borderColor && st.borderStyle !== 'none') {
        accentCandidates.push(st.borderColor);
      }
    }
    if (st.borderRadius && st.borderRadius !== '0px') {
      radii.add(st.borderRadius.split(' ')[0]);
    }
    if (st.boxShadow && st.boxShadow !== 'none') {
      shadows.add(st.boxShadow);
    }
  }

  const sampleTypo = (sel, fallbackSize, fallbackWeight) => {
    const el = document.querySelector(sel);
    if (!el) return { fontFamily: bodyStyle.fontFamily, fontSize: fallbackSize, fontWeight: fallbackWeight, lineHeight: '1.4' };
    const st = getComputedStyle(el);
    return {
      fontFamily: st.fontFamily,
      fontSize: st.fontSize,
      fontWeight: st.fontWeight,
      lineHeight: st.lineHeight,
      letterSpacing: st.letterSpacing
    };
  };

  const navEl = document.querySelector('header, nav');
  const mainEl = document.querySelector('main, [role="main"], .container, .max-w-7xl, section');
  const sidebarEl = document.querySelector('aside, [role="complementary"], [class*="sidebar"]');

  return {
    gated: false,
    title,
    url: location.href,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    bodyBg: bodyStyle.backgroundColor,
    htmlBg: htmlStyle.backgroundColor,
    bodyFg: bodyStyle.color,
    bodyFont: bodyStyle.fontFamily,
    bgSamples: Array.from(bgCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => x[0]),
    fgSamples: Array.from(fgCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]),
    accentSamples: accentCandidates.slice(0, 20),
    radii: Array.from(radii).slice(0, 8),
    shadows: Array.from(shadows).slice(0, 4),
    typography: {
      h1: sampleTypo('h1', '32px', '700'),
      h2: sampleTypo('h2', '22px', '600'),
      body: sampleTypo('p, main, body', '14px', '400'),
      button: sampleTypo('button, a[class*="btn"]', '14px', '600')
    },
    layout: {
      navHeight: navEl ? Math.round(navEl.getBoundingClientRect().height) : 56,
      hasSidebar: Boolean(sidebarEl && sidebarEl.getBoundingClientRect().width > 120),
      containerMaxWidth: mainEl ? getComputedStyle(mainEl).maxWidth : '1440px',
      sectionCount: document.querySelectorAll('section').length,
      tableCount: document.querySelectorAll('table, [role="grid"]').length,
      cardCount: document.querySelectorAll('[class*="card"], article').length
    }
  };
})()`;

/**
 * Extract computed visual tokens from a public, non-gated web page via headless Chrome CDP.
 */
async function extractRemoteTokens(targetUrl) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error(`Invalid target URL: ${targetUrl}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported URL protocol '${parsed.protocol}'; only http and https are permitted.`);
  }

  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    throw new Error('Headless Chrome/Chromium binary not found; set CHROME_PATH or install google-chrome.');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cxops_forge_'));
  let proc;
  let cdp;

  try {
    const launched = launchChromeBrowser(chromeBin, tmpDir);
    proc = launched.proc;
    const wsUrl = await launched.wsUrlPromise;
    cdp = new CdpClient(wsUrl);
    await cdp.connect();

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false
    }, sessionId);

    await cdp.send('Page.navigate', { url: parsed.toString() }, sessionId);

    for (let attempt = 0; attempt < 25; attempt++) {
      const stateRes = await cdp.send(
        'Runtime.evaluate',
        { expression: "location.href !== 'about:blank' && document.readyState === 'complete'", returnByValue: true },
        sessionId
      );
      if (stateRes.result && stateRes.result.value === true) {
        break;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    await new Promise((r) => setTimeout(r, 450));

    const evalRes = await cdp.send(
      'Runtime.evaluate',
      { expression: IN_PAGE_EXTRACT_SCRIPT, returnByValue: true },
      sessionId
    );
    const desktopData = evalRes.result && evalRes.result.value;
    if (!desktopData) {
      throw new Error('Failed to evaluate DOM styles on target page.');
    }
    if (desktopData.gated) {
      throw new Error(desktopData.reason);
    }

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true
    }, sessionId);
    await new Promise((r) => setTimeout(r, 250));
    const mobRes = await cdp.send(
      'Runtime.evaluate',
      { expression: '({ width: window.innerWidth, overflowX: document.documentElement.scrollWidth > window.innerWidth })', returnByValue: true },
      sessionId
    );

    return {
      sourceUrl: parsed.toString(),
      sourceHost: parsed.hostname,
      desktop: desktopData,
      mobile: mobRes.result && mobRes.result.value ? mobRes.result.value : { width: 375, overflowX: false }
    };
  } finally {
    if (cdp) {
      cdp.close();
    }
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      proc.kill('SIGTERM');
      await new Promise((resolve) => {
        const killTimer = setTimeout(() => {
          try {
            if (proc.exitCode === null && proc.signalCode === null) {
              proc.kill('SIGKILL');
            }
          } catch {
            // Ignore errors if Chrome already exited.
          }
          resolve();
        }, 1200);
        proc.once('exit', () => {
          clearTimeout(killTimer);
          resolve();
        });
      });
    }
    if (proc && proc.stderr) {
      proc.stderr.destroy();
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      // Ignore leftover lockfile cleanup races on tmpdir removal.
    }
  }
}

/**
 * Normalize raw DOM style samples into Business Central + Tailwind/shadcn token structures.
 */
function buildDesignSystem(sourceLabel, rawExtract, overrides = {}) {
  const palette = { ...DEFAULT_PALETTE };

  if (rawExtract && rawExtract.desktop) {
    const d = rawExtract.desktop;
    const bgHex = normalizeHex(d.bodyBg) || normalizeHex(d.htmlBg);
    const fgHex = normalizeHex(d.bodyFg);
    const hexBgs = (d.bgSamples || []).map(normalizeHex).filter(Boolean);
    const hexAccents = (d.accentSamples || []).map(normalizeHex).filter(Boolean);

    if (bgHex) {
      palette.background = bgHex;
    }
    const isDark = rgbLuminance(palette.background) < 0.35;

    if (fgHex) {
      palette.ink = fgHex;
    } else {
      palette.ink = isDark ? '#F8FAFC' : '#111827';
    }
    palette.mutedInk = isDark ? '#94A3B8' : '#4B5563';
    palette.border = isDark ? '#273244' : '#D1D5DB';

    const surfaceCandidate = hexBgs.find((c) => c !== palette.background && colorSaturation(c) < 0.25);
    if (surfaceCandidate) {
      palette.surface = surfaceCandidate;
    } else {
      palette.surface = isDark ? '#111827' : '#FFFFFF';
    }
    palette.surfaceMuted = isDark ? '#1E293B' : '#EEF2F6';

    const vibrantAccent = hexAccents.find((c) => colorSaturation(c) >= 0.30);
    if (vibrantAccent) {
      palette.accent = vibrantAccent;
    }
    palette.accentInk = rgbLuminance(palette.accent) > 0.55 ? '#0F172A' : '#FFFFFF';
  }

  if (overrides.accent) {
    const customAccent = normalizeHex(overrides.accent);
    if (customAccent) {
      palette.accent = customAccent;
      palette.accentInk = rgbLuminance(palette.accent) > 0.55 ? '#0F172A' : '#FFFFFF';
    }
  }

  const desktop = rawExtract && rawExtract.desktop ? rawExtract.desktop : null;
  const radiusRaw = desktop && desktop.radii && desktop.radii[0] ? desktop.radii[0] : '6px';
  const radiusNum = parseFloat(radiusRaw);
  const clampedCardRadius = Number.isFinite(radiusNum) ? `${Math.min(12, Math.max(2, radiusNum))}px` : '6px';

  const tokens = {
    name: sourceLabel,
    sourceUrl: rawExtract ? rawExtract.sourceUrl : null,
    extractedAt: new Date().toISOString(),
    palette,
    typography: {
      fontFamily: (desktop && desktop.bodyFont) || '"Segoe UI", "Inter", system-ui, sans-serif',
      monoFamily: '"JetBrains Mono", "Cascadia Code", monospace',
      h1: (desktop && desktop.typography && desktop.typography.h1) || { fontSize: '28px', fontWeight: '600', lineHeight: '1.25' },
      h2: (desktop && desktop.typography && desktop.typography.h2) || { fontSize: '18px', fontWeight: '600', lineHeight: '1.35' },
      body: (desktop && desktop.typography && desktop.typography.body) || { fontSize: '14px', fontWeight: '400', lineHeight: '1.5' },
      label: { fontSize: '12px', fontWeight: '600', lineHeight: '1.3' }
    },
    spacing: {
      unit: '4px',
      compactGap: '8px',
      paneGap: '16px',
      sectionGap: '24px',
      commandBarHeight: '44px',
      topHeaderHeight: '48px',
      rowDensityHeight: '36px'
    },
    radii: {
      cueTile: clampedCardRadius,
      card: clampedCardRadius,
      button: '4px',
      input: '4px',
      badge: '9999px'
    },
    elevation: {
      surfaceShadow: (desktop && desktop.shadows && desktop.shadows[0]) || '0 1px 3px rgba(15, 23, 42, 0.08)',
      drawerShadow: '0 8px 24px rgba(15, 23, 42, 0.16)'
    },
    businessCentralArchitecture: {
      shell: ['TopAppHeader', 'RoleCenterNavBar', 'PromotedActionRibbon', 'WorkspaceCanvas'],
      roleCenterModules: ['GreetingHeadline', 'CueTileGroupStrip', 'ActivityInsightsCharts', 'MyRecordsWatchlist'],
      listPageComposition: ['FilterToolbar', 'HighDensityDataGrid', 'CollapsibleFactBoxRail'],
      cardDocumentComposition: ['HeaderCommandRibbon', 'CollapsibleFastTabs', 'TwoColumnFieldGrid', 'EditableLinesSubform'],
      responsiveBreakpoints: { mobile: '375px', tablet: '768px', desktop: '1280px', wide: '1920px' }
    }
  };

  return tokens;
}

function sanitizeCssValue(raw, fallback) {
  if (!raw || typeof raw !== 'string') {
    return fallback;
  }
  const cleaned = raw.replace(/[\r\n{};]/g, '').replace(/\/\*/g, '').trim();
  return cleaned || fallback;
}

function renderTokensCss(tokens) {
  const p = tokens.palette;
  const safeFont = sanitizeCssValue(tokens.typography.fontFamily, '"Segoe UI", "Inter", system-ui, sans-serif');
  const safeMono = sanitizeCssValue(tokens.typography.monoFamily, '"JetBrains Mono", "Cascadia Code", monospace');
  const safeShadow = sanitizeCssValue(tokens.elevation.surfaceShadow, '0 1px 3px rgba(15, 23, 42, 0.08)');
  return [
    ':root {',
    `  --bc-bg: ${p.background};`,
    `  --bc-surface: ${p.surface};`,
    `  --bc-surface-muted: ${p.surfaceMuted};`,
    `  --bc-ink: ${p.ink};`,
    `  --bc-muted-ink: ${p.mutedInk};`,
    `  --bc-accent: ${p.accent};`,
    `  --bc-accent-ink: ${p.accentInk};`,
    `  --bc-border: ${p.border};`,
    `  --bc-success: ${p.success};`,
    `  --bc-warning: ${p.warning};`,
    `  --bc-danger: ${p.danger};`,
    `  --bc-font-sans: ${safeFont};`,
    `  --bc-font-mono: ${safeMono};`,
    `  --bc-radius-card: ${tokens.radii.card};`,
    `  --bc-radius-control: ${tokens.radii.button};`,
    `  --bc-row-height: ${tokens.spacing.rowDensityHeight};`,
    `  --bc-header-height: ${tokens.spacing.topHeaderHeight};`,
    `  --bc-shadow-surface: ${safeShadow};`,
    '',
    '  /* shadcn/ui semantic aliases */',
    '  --background: var(--bc-bg);',
    '  --foreground: var(--bc-ink);',
    '  --card: var(--bc-surface);',
    '  --card-foreground: var(--bc-ink);',
    '  --primary: var(--bc-accent);',
    '  --primary-foreground: var(--bc-accent-ink);',
    '  --muted: var(--bc-surface-muted);',
    '  --muted-foreground: var(--bc-muted-ink);',
    '  --border: var(--bc-border);',
    '  --radius: var(--bc-radius-card);',
    '}',
    ''
  ].join('\n');
}

function renderBcUiuxSpec(tokens) {
  const p = tokens.palette;
  return [
    `# UIUX_SPEC - ${tokens.name} (Business Central Web Architecture)`,
    '',
    tokens.sourceUrl ? `Reference Source: ${tokens.sourceUrl}` : 'Reference Source: Native Enterprise Fluent Baseline',
    '',
    '## 1. Visual Design Tokens',
    `- Background: \`${p.background}\` | Surface: \`${p.surface}\` | Muted Surface: \`${p.surfaceMuted}\``,
    `- Ink: \`${p.ink}\` | Muted Ink: \`${p.mutedInk}\` | Border: \`${p.border}\``,
    `- Primary Accent: \`${p.accent}\` (Foreground: \`${p.accentInk}\`)`,
    `- Semantic Status: Success \`${p.success}\`, Warning \`${p.warning}\`, Danger \`${p.danger}\``,
    `- Typography Stack: \`${tokens.typography.fontFamily}\``,
    `- Radii: Cue/Card \`${tokens.radii.card}\`, Controls \`${tokens.radii.button}\``,
    '',
    '## 2. Business Central Structural Wireframe (Desktop >= 1280px)',
    '',
    '```text',
    '+---------------------------------------------------------------------------+',
    '| App Switcher | Workspace Title / Role Center | Search (Alt+Q) | User Menu |',
    '+---------------------------------------------------------------------------+',
    '| Home | Customers | Vendors | Items | Sales Orders | Finance | Settings    |',
    '+---------------------------------------------------------------------------+',
    '| + New | Edit | Post | Print/Send | Filter Pane | FactBox Toggle           |',
    '+---------------------------------------------------+-----------------------+',
    '| Headline + Greeting Banner                        |                       |',
    '| [Cue: Open (14)] [Cue: Due (3)] [Cue: Ready (8)]  | FactBox Rail (280px)  |',
    '|---------------------------------------------------|  - Summary KPIs       |',
    '| High-Density ListPage / FastTabs Card Area        |  - Related Links      |',
    '|  - Sticky Header + Keyboard Navigation (36px row) |  - Attached Notes     |',
    '|  - Collapsible FastTab Sections + Subform Lines   |                       |',
    '+---------------------------------------------------+-----------------------+',
    '```',
    '',
    '## 3. Component Archetypes & Eight-State Matrix',
    '- **Cue Tile:** Top-accented metric card (`4px` status strip, large KPI count, label, hover elevation shift).',
    '- **Command Action Bar:** Sticky promoted actions separated into Process, Posting, Navigate, and Reports.',
    '- **ListPage Grid:** Sticky columns, tabular numerals (`font-variant-numeric: tabular-nums`), compact `36px` rows, inline selection.',
    '- **FastTabs Accordion:** Collapsible multi-column `2-col` (`md`) / `3-col` (`xl`) field grid with editable `LinesSubform` table.',
    '- **FactBox Inspector:** Right-hand collapsible summary rail (`280px` desktop, slide-over sheet below `1280px`).',
    '- **Required Component States:** Default, Hover, Focus-Visible (`2px` accent ring), Active, Disabled (`38%` opacity), Loading/Skeleton, Empty (actionable prompt), Error (`#A4262C` border + inline guidance).',
    '',
    '## 4. Target Stack Mapping (React / Next.js + Tailwind / shadcn/ui)',
    '- Import `tokens.css` in global stylesheet and map `--background`, `--card`, `--primary`, `--border`, and `--radius` in Tailwind theme.',
    '- Organize UI into `BcShell`, `ActionRibbon`, `CueStrip`, `ListPageGrid`, `FastTabSection`, and `FactBoxPanel` components without proprietary copy or copied external assets.'
  ].join('\n');
}

function writeDeliverables(outDir, tokens) {
  const absOut = path.resolve(outDir);
  fs.mkdirSync(absOut, { recursive: true });
  const tokensPath = path.join(absOut, 'design-tokens.json');
  const cssPath = path.join(absOut, 'tokens.css');
  const specPath = path.join(absOut, 'UIUX_SPEC.md');

  fs.writeFileSync(tokensPath, JSON.stringify(tokens, null, 2) + '\n', 'utf8');
  fs.writeFileSync(cssPath, renderTokensCss(tokens), 'utf8');
  fs.writeFileSync(specPath, renderBcUiuxSpec(tokens), 'utf8');

  return { absOut, tokensPath, cssPath, specPath };
}

function parseCliArgs(argv) {
  const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'status';
  const rest = argv[0] && !argv[0].startsWith('-') ? argv.slice(1) : argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      opts[arg.slice(2, eq).toLowerCase()] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2).toLowerCase();
    const next = rest[i + 1];
    if (next && !next.startsWith('--')) {
      opts[key] = next;
      i++;
    } else {
      opts[key] = true;
    }
  }
  return { command, opts };
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log([
      'Usage: node extract_design_tokens.js <command> [options]',
      '',
      'Commands:',
      '  status                         Verify Chrome binary and Node WebSocket runtime',
      '  inspect --url <url> [--out d]  Extract computed tokens from a non-gated URL into BC UI specs',
      '  synthesize-bc [--name n]       Generate Business Central Role Center / ListPage / FastTab tokens',
      '',
      'Options:',
      '  --url <url>                    Public http(s) reference URL (fail-closed on CAPTCHA/auth walls)',
      '  --out <dir>                    Output directory for design-tokens.json, tokens.css, UIUX_SPEC.md',
      '  --name <label>                 System/product title for generated specs',
      '  --accent <hex>                 Override primary accent hex color'
    ].join('\n'));
    return;
  }

  const { command, opts } = parseCliArgs(argv);

  if (command === 'status') {
    const chromeBin = findChromeBinary();
    console.log(JSON.stringify({
      chromeBinary: chromeBin,
      nodeVersion: process.version,
      webSocketReady: typeof WebSocket === 'function',
      fetchReady: typeof fetch === 'function'
    }, null, 2));
    return;
  }

  if (command === 'inspect') {
    if (!opts.url) {
      throw new Error('Missing --url <http(s)-url> for inspect.');
    }
    const raw = await extractRemoteTokens(String(opts.url));
    const label = opts.name || raw.sourceHost || 'Reference Design';
    const tokens = buildDesignSystem(label, raw, { accent: opts.accent });
    const outDir = opts.out || path.join(process.cwd(), '.design-forge', raw.sourceHost || 'output');
    const files = writeDeliverables(outDir, tokens);
    console.log(JSON.stringify({
      mode: 'inspect',
      sourceUrl: raw.sourceUrl,
      desktopLayout: raw.desktop.layout,
      mobileOverflowX: raw.mobile.overflowX,
      files
    }, null, 2));
    return;
  }

  if (command === 'synthesize-bc') {
    const label = opts.name || 'Business Central Web Shell';
    const tokens = buildDesignSystem(label, null, { accent: opts.accent });
    const outDir = opts.out || path.join(process.cwd(), '.design-forge', 'bc-shell');
    const files = writeDeliverables(outDir, tokens);
    console.log(JSON.stringify({
      mode: 'synthesize-bc',
      files
    }, null, 2));
    return;
  }

  throw new Error(`Unknown command '${command}'. Run with --help for usage.`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  normalizeHex,
  buildDesignSystem,
  renderTokensCss,
  renderBcUiuxSpec,
  extractRemoteTokens
};
