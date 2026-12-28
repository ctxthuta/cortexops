'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const prOps = require('./pr_ops');

const AGENT_LOGO_LIGHT = 'https://thutatun.dev/assets/Images/icon/icon-light.png';
const AGENT_LOGO_DARK = 'https://thutatun.dev/assets/Images/icon/icon-dark.png';
const AGENT_LOGO_CDN_BASE = 'https://raw.githubusercontent.com/ctxthuta/cortexops/main/assets/agents';
const ASSETS_AGENTS_DIR = path.resolve(__dirname, '..', '..', 'assets', 'agents');

const AGENT_DISPLAY_NAMES = {
  academic_researcher: 'Academic Researcher',
  agent_architect: 'Agent Architect',
  ai_ml_engineer: 'AI/ML Engineer',
  ai_redteam_engineer: 'AI Red Team Engineer',
  al_developer: 'Business Central AL Developer',
  appsec_engineer: 'AppSec Engineer',
  backend_engineer: 'Backend Engineer',
  chaos_engineer: 'Chaos Engineer',
  code_reviewer: 'Code Reviewer',
  compiler_engineer: 'Compiler Engineer',
  compliance_engineer: 'Compliance Engineer',
  consensus_engineer: 'Consensus Engineer',
  cryptography_engineer: 'Cryptography Engineer',
  cxagents: 'CortexOps Orchestrator',
  data_engineer: 'Data Platform Engineer',
  database_engineer: 'Database Engineer',
  devops_engineer: 'DevOps Engineer',
  ebpf_engineer: 'eBPF Kernel Engineer',
  embedded_systems_engineer: 'Embedded Systems Engineer',
  finops_engineer: 'FinOps Engineer',
  frontend_engineer: 'Frontend Engineer',
  gpu_kernel_engineer: 'GPU Kernel Engineer',
  mlops_engineer: 'MLOps Engineer',
  mobile_engineer: 'Mobile Engineer',
  network_protocol_engineer: 'Network Protocol Engineer',
  perf_engineer: 'Performance Engineer',
  platform_engineer: 'Platform Engineer',
  qa_engineer: 'QA Engineer',
  rnd_researcher: 'R&D Researcher',
  rust_engineer: 'Rust Systems Engineer',
  search_retrieval_engineer: 'Search & Retrieval Engineer',
  seo_lighthouse_engineer: 'SEO & Lighthouse Engineer',
  software_engineer: 'Software Engineer',
  synthetic_data_engineer: 'Synthetic Data Engineer',
  system_architect: 'System Architect',
  systems_integrator: 'Systems Integrator',
  uiux_designer: 'UI/UX Designer',
  web_design_architect: 'Web Design Architect'
};

const VALID_STATUSES = new Set([
  'OPENED',
  'HANDOFF',
  'PASS',
  'FAIL',
  'BLOCKED',
  'APPROVED',
  'REQUEST_CHANGES',
  'COMMENT',
  'MERGED'
]);

function defaultRunCmd(cmd, args, cwd) {
  return spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024
  });
}

function normalizeHandle(name, fallback = '@cxagents') {
  const raw = String(name || fallback).trim();
  if (!raw) {
    return fallback;
  }
  return raw.startsWith('@') ? raw : `@${raw}`;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAgentDisplayName(agentHandle) {
  const raw = String(agentHandle || '').trim();
  const slug = raw.replace(/^@/, '').toLowerCase();
  if (slug && Object.prototype.hasOwnProperty.call(AGENT_DISPLAY_NAMES, slug)) {
    return AGENT_DISPLAY_NAMES[slug];
  }
  if (!slug) {
    return 'CortexOps Orchestrator';
  }
  return slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function resolveAgentLogoUrls(agentHandle) {
  const slug = String(agentHandle || '').trim().replace(/^@/, '').toLowerCase();
  if (/^[a-z0-9_]+$/.test(slug)) {
    if (fs.existsSync(path.join(ASSETS_AGENTS_DIR, `${slug}.gif`))) {
      const roleGif = `${AGENT_LOGO_CDN_BASE}/${slug}.gif`;
      return { light: roleGif, dark: roleGif };
    }
    if (fs.existsSync(path.join(ASSETS_AGENTS_DIR, `${slug}.png`))) {
      const roleLogo = `${AGENT_LOGO_CDN_BASE}/${slug}.png`;
      return { light: roleLogo, dark: roleLogo };
    }
  }
  return { light: AGENT_LOGO_LIGHT, dark: AGENT_LOGO_DARK };
}

function renderAgentBadgeHtml({ agent, to = '', status = 'COMMENT', sha = '', prNumber = '' }) {
  const fromHandle = normalizeHandle(agent, '@cxagents');
  const toHandle = to ? normalizeHandle(to, '') : '';
  const fromName = formatAgentDisplayName(fromHandle);
  const toName = toHandle ? formatAgentDisplayName(toHandle) : '';
  const cleanStatus = String(status || 'COMMENT').toUpperCase();
  const shortSha = sha ? String(sha).slice(0, 10) : '';
  const logoUrls = resolveAgentLogoUrls(fromHandle);

  const routeLine = toName
    ? `<strong>${escapeHtml(fromName)}</strong> -&gt; <strong>${escapeHtml(toName)}</strong>`
    : `<strong>${escapeHtml(fromName)}</strong>`;

  const metaParts = [`Status: <code>${escapeHtml(cleanStatus)}</code>`];
  if (shortSha) {
    metaParts.push(`Commit: <code>${escapeHtml(shortSha)}</code>`);
  }
  if (prNumber) {
    metaParts.push(`PR #${escapeHtml(String(prNumber))}`);
  }

  return [
    '<p>',
    '  <picture>',
    `    <source media="(prefers-color-scheme: dark)" srcset="${logoUrls.dark}">`,
    `    <img src="${logoUrls.light}" width="44" height="44" align="left" alt="${escapeHtml(fromName)}" />`,
    '  </picture>',
    `  ${routeLine}<br/>`,
    `  <sub>${metaParts.join(' | ')}</sub>`,
    '</p>',
    '<br clear="left" />'
  ].join('\n');
}

function normalizePrRef(prRef) {
  const ref = String(prRef || '').trim();
  if (ref && ref.startsWith('-')) {
    throw new Error(`Invalid PR reference '${ref}': cannot start with '-'.`);
  }
  return ref;
}

function buildAgentMarker({ agent, to = '', status = 'COMMENT', sha = '', author = '' }) {
  const payload = {
    agent: normalizeHandle(agent, '@cxagents'),
    to: to ? normalizeHandle(to, '') : '',
    status: String(status || 'COMMENT').toUpperCase(),
    sha: String(sha || '').toLowerCase(),
    author: author ? normalizeHandle(author, '') : '',
    timestamp: new Date().toISOString()
  };
  const safeJson = JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e');
  return `<!-- cortexops-agent:${safeJson} -->`;
}

function formatAgentComment({ agent, to = '', status = 'COMMENT', sha = '', prNumber = '', body = '', checks = '', nextAction = '', author = '' }) {
  const cleanStatus = VALID_STATUSES.has(String(status || '').toUpperCase())
    ? String(status).toUpperCase()
    : 'COMMENT';

  const parts = [
    buildAgentMarker({ agent, to, status: cleanStatus, sha, author }),
    renderAgentBadgeHtml({ agent, to, status: cleanStatus, sha, prNumber }),
    ''
  ];

  if (body && body.trim()) {
    parts.push(body.trim(), '');
  }
  if (checks && checks.trim()) {
    parts.push('### Verification', '', checks.trim(), '');
  }
  if (nextAction && nextAction.trim()) {
    parts.push(`**Next:** ${nextAction.trim()}`, '');
  }

  return parts.join('\n');
}

function parseAgentMarkers(entries = []) {
  const events = [];
  const markerRe = /<!--\s*cortexops-agent:(\{[\s\S]*?\})\s*-->/g;

  for (const entry of entries) {
    const text = typeof entry === 'string' ? entry : String(entry?.body || '');
    const createdAt = typeof entry === 'object' ? (entry.createdAt || entry.submittedAt || '') : '';
    let match;
    while ((match = markerRe.exec(text)) !== null) {
      try {
        const parsed = JSON.parse(match[1]);
        if (parsed && typeof parsed === 'object' && parsed.agent) {
          events.push({
            agent: String(parsed.agent),
            to: String(parsed.to || ''),
            status: String(parsed.status || 'COMMENT').toUpperCase(),
            sha: String(parsed.sha || '').toLowerCase(),
            author: String(parsed.author || ''),
            timestamp: String(parsed.timestamp || createdAt || '')
          });
        }
      } catch (_) {
        // Ignore malformed marker blocks rather than crashing PR thread reads.
      }
    }
  }
  return events;
}

function summarizeThreadVerdict(events, headSha, prAuthorAgent = '') {
  const targetSha = String(headSha || '').toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(targetSha)) {
    return {
      headSha: targetSha,
      state: 'PENDING',
      approvalsCount: 0,
      rejectionsCount: 0,
      totalEventsForHead: 0,
      events: []
    };
  }

  const boundEvents = events.filter((e) => e.sha === targetSha);
  const blockedAuthor = prAuthorAgent ? prAuthorAgent.toLowerCase() : '';

  const approvals = boundEvents.filter((e) => {
    if (e.status !== 'APPROVED') {
      return false;
    }
    const evAuthor = String(e.author || '').toLowerCase();
    const evAgent = e.agent.toLowerCase();
    if (evAuthor && evAuthor === evAgent) {
      return false;
    }
    if (blockedAuthor && evAgent === blockedAuthor) {
      return false;
    }
    return true;
  });
  const rejections = boundEvents.filter((e) => e.status === 'REQUEST_CHANGES' || e.status === 'BLOCKED');

  let state = 'PENDING';
  if (rejections.length > 0) {
    state = rejections[rejections.length - 1].status;
  } else if (approvals.length > 0) {
    state = 'APPROVED';
  }

  return {
    headSha: targetSha,
    state,
    approvalsCount: approvals.length,
    rejectionsCount: rejections.length,
    totalEventsForHead: boundEvents.length,
    events: boundEvents
  };
}

function writeTempMarkdown(content, prefix = 'cxops_pr') {
  const token = crypto.randomBytes(12).toString('hex');
  const file = path.join(os.tmpdir(), `${prefix}_${process.pid}_${token}.md`);
  fs.writeFileSync(file, content, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  return file;
}

function safeUnlink(filePath) {
  if (!filePath) {
    return;
  }
  fs.rmSync(filePath, { force: true });
}

function readHeadSha(cwd, runCmd = defaultRunCmd) {
  const res = runCmd('git', ['-C', cwd, 'rev-parse', 'HEAD'], cwd);
  if (res.status !== 0) {
    throw new Error(`Failed to resolve HEAD SHA: ${(res.stderr || '').trim()}`);
  }
  return (res.stdout || '').trim();
}

function readCurrentBranch(cwd, runCmd = defaultRunCmd) {
  const res = runCmd('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], cwd);
  if (res.status !== 0) {
    throw new Error(`Failed to resolve current branch: ${(res.stderr || '').trim()}`);
  }
  return (res.stdout || '').trim();
}

function readPullRequestThread(cwd, prRef = '', runCmd = defaultRunCmd) {
  const cleanPrRef = normalizePrRef(prRef);
  const args = [
    'pr',
    'view',
    ...(cleanPrRef ? [cleanPrRef] : []),
    '--json',
    'number,title,url,state,mergeable,baseRefName,headRefName,headRefOid,author,body,comments,reviews,statusCheckRollup'
  ];
  const res = runCmd('gh', args, cwd);
  if (res.status !== 0) {
    throw new Error(`gh pr view failed: ${(res.stderr || res.stdout || '').trim()}`);
  }
  const pr = JSON.parse(res.stdout);
  const bodyEvents = parseAgentMarkers([{ body: pr.body || '' }]);
  const openerEvent = bodyEvents.find((e) => e.status === 'OPENED') || bodyEvents[0] || null;
  const prAuthorAgent = openerEvent ? openerEvent.agent : '';

  const allEntries = [
    ...(Array.isArray(pr.comments) ? pr.comments : []),
    ...(Array.isArray(pr.reviews) ? pr.reviews : [])
  ];
  const agentEvents = parseAgentMarkers(allEntries);
  const verdict = summarizeThreadVerdict(agentEvents, pr.headRefOid, prAuthorAgent);

  const checks = Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [];
  const blockingChecks = checks.filter((c) => {
    const conclusion = String(c.conclusion || '').toUpperCase();
    const state = String(c.state || '').toUpperCase();
    const status = String(c.status || '').toUpperCase();
    if (['FAILURE', 'FAILED', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(conclusion || state)) {
      return true;
    }
    if (['PENDING', 'EXPECTED'].includes(state) || (status && status !== 'COMPLETED')) {
      return true;
    }
    return false;
  });

  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    mergeable: pr.mergeable,
    baseRefName: pr.baseRefName,
    headRefName: pr.headRefName,
    headRefOid: pr.headRefOid,
    author: pr.author?.login || '',
    prAuthorAgent,
    body: pr.body || '',
    agentEvents,
    verdict,
    failedChecksCount: blockingChecks.length,
    failedChecks: blockingChecks.map((c) => c.name || c.context || 'check')
  };
}

function openPullRequest(cwd, options = {}, runCmd = defaultRunCmd) {
  const preflight = prOps.runPreflight(cwd, {
    base: options.base || '',
    allowMain: false,
    strict: Boolean(options.strict)
  });
  if (!preflight.ok) {
    throw new Error(`Preflight failed before opening PR:\n- ${preflight.blockers.join('\n- ')}`);
  }

  const branch = preflight.branch || readCurrentBranch(cwd, runCmd);
  const baseBranch = (options.base || preflight.base?.ref || 'main').replace(/^origin\//, '');
  const headSha = readHeadSha(cwd, runCmd);

  if (!options.noPush) {
    const pushRes = runCmd('git', ['-C', cwd, 'push', '-u', 'origin', branch], cwd);
    if (pushRes.status !== 0) {
      throw new Error(`git push failed: ${(pushRes.stderr || pushRes.stdout || '').trim()}`);
    }
  }

  let bodyText = '';
  if (options.bodyFile) {
    bodyText = fs.readFileSync(options.bodyFile, 'utf8');
  } else {
    const draft = prOps.generatePrDraft(cwd, baseBranch);
    const agentHeader = formatAgentComment({
      agent: options.agent || '@cxagents',
      to: options.to || '@code_reviewer',
      status: 'OPENED',
      sha: headSha,
      body: options.summary || `Pull request opened from \`${branch}\` targeting \`${baseBranch}\`.`,
      checks: '- [x] `cxops git preflight` passed',
      nextAction: options.nextAction || '@qa_engineer verify tests and @code_reviewer audit diff.'
    });
    bodyText = `${agentHeader}\n${draft}`;
  }

  const bodyFailures = prOps.validatePrBody(bodyText);
  if (bodyFailures.length > 0) {
    throw new Error(`PR body failed validation: ${bodyFailures.map((f) => `${f.section}: ${f.reason}`).join('; ')}`);
  }

  const title = (options.title || '').trim() || branch.replace(/[-_/]+/g, ' ').trim();
  const tempFile = writeTempMarkdown(bodyText, 'cxops_pr_open');
  try {
    const ghArgs = [
      'pr',
      'create',
      '--base',
      baseBranch,
      '--head',
      branch,
      '--title',
      title,
      '--body-file',
      tempFile
    ];
    if (options.draft) {
      ghArgs.push('--draft');
    }
    const res = runCmd('gh', ghArgs, cwd);
    if (res.status !== 0) {
      throw new Error(`gh pr create failed: ${(res.stderr || res.stdout || '').trim()}`);
    }
    return {
      url: (res.stdout || '').trim(),
      branch,
      baseBranch,
      headSha,
      title
    };
  } finally {
    safeUnlink(tempFile);
  }
}

function postAgentComment(cwd, options = {}, runCmd = defaultRunCmd) {
  const cleanPrRef = normalizePrRef(options.pr);
  const status = String(options.status || 'COMMENT').toUpperCase();
  if (status === 'APPROVED' || status === 'REQUEST_CHANGES') {
    throw new Error(`Verdict status '${status}' must be submitted via postAgentReview (pr-review), not postAgentComment.`);
  }
  const sha = options.sha || readHeadSha(cwd, runCmd);
  const body = options.bodyFile ? fs.readFileSync(options.bodyFile, 'utf8') : (options.body || '');
  if (!body.trim() && !options.checks) {
    throw new Error('Either --body, --body-file, or --checks is required to post an agent PR comment.');
  }

  const markdown = formatAgentComment({
    agent: options.agent || '@cxagents',
    to: options.to || '',
    status,
    sha,
    prNumber: cleanPrRef,
    body,
    checks: options.checks || '',
    nextAction: options.nextAction || '',
    author: options.author || ''
  });

  const tempFile = writeTempMarkdown(markdown, 'cxops_pr_comment');
  try {
    const ghArgs = ['pr', 'comment', ...(cleanPrRef ? [cleanPrRef] : []), '--body-file', tempFile];
    const res = runCmd('gh', ghArgs, cwd);
    if (res.status !== 0) {
      throw new Error(`gh pr comment failed: ${(res.stderr || res.stdout || '').trim()}`);
    }
    return {
      agent: normalizeHandle(options.agent || '@cxagents'),
      to: options.to ? normalizeHandle(options.to) : '',
      status,
      sha,
      output: (res.stdout || '').trim()
    };
  } finally {
    safeUnlink(tempFile);
  }
}

function postAgentReview(cwd, options = {}, runCmd = defaultRunCmd) {
  const cleanPrRef = normalizePrRef(options.pr);
  const reviewer = normalizeHandle(options.agent || '@code_reviewer', '@code_reviewer');
  let author = options.author ? normalizeHandle(options.author, '') : '';
  if (!author && cleanPrRef) {
    try {
      const thread = readPullRequestThread(cwd, cleanPrRef, runCmd);
      if (thread.prAuthorAgent) {
        author = normalizeHandle(thread.prAuthorAgent, '');
      }
    } catch (_) {
      // Non-PR mock or unreachable metadata falls back to explicit --author requirement below.
    }
  }
  if (!author) {
    throw new Error('Independent review requires --author <implementer-role> or a PR with an OPENED agent marker.');
  }
  if (author.toLowerCase() === reviewer.toLowerCase()) {
    throw new Error(`Independent review violation: ${reviewer} cannot review its own authored changes.`);
  }

  const verdict = String(options.verdict || 'APPROVED').toUpperCase();
  if (!['APPROVED', 'REQUEST_CHANGES', 'COMMENT'].includes(verdict)) {
    throw new Error(`Unsupported review verdict '${verdict}'. Use APPROVED, REQUEST_CHANGES, or COMMENT.`);
  }

  const sha = options.sha || readHeadSha(cwd, runCmd);
  const body = options.bodyFile ? fs.readFileSync(options.bodyFile, 'utf8') : (options.body || '');
  if (!body.trim()) {
    throw new Error('Review body (--body or --body-file) is required.');
  }

  const markdown = formatAgentComment({
    agent: reviewer,
    to: options.to || author || '@cxagents',
    status: verdict,
    sha,
    prNumber: cleanPrRef,
    body,
    checks: options.checks || '',
    nextAction: options.nextAction || (verdict === 'APPROVED' ? 'Ready to merge after CI passes.' : 'Resolve findings and re-verify on updated commit.'),
    author
  });

  const tempFile = writeTempMarkdown(markdown, 'cxops_pr_review');
  try {
    const modeFlag = verdict === 'APPROVED' ? '--approve' : (verdict === 'REQUEST_CHANGES' ? '--request-changes' : '--comment');
    const reviewArgs = ['pr', 'review', ...(cleanPrRef ? [cleanPrRef] : []), modeFlag, '--body-file', tempFile];
    let res = runCmd('gh', reviewArgs, cwd);
    let modeUsed = modeFlag.replace('--', '');

    if (res.status !== 0) {
      const errText = `${res.stderr || ''} ${res.stdout || ''}`.toLowerCase();
      const selfPrError = errText.includes('own pull request') || errText.includes('can not approve') || errText.includes('can not request changes');
      if (selfPrError) {
        const commentArgs = ['pr', 'comment', ...(cleanPrRef ? [cleanPrRef] : []), '--body-file', tempFile];
        res = runCmd('gh', commentArgs, cwd);
        modeUsed = 'signed-comment-fallback';
      }
    }

    if (res.status !== 0) {
      throw new Error(`gh pr review failed: ${(res.stderr || res.stdout || '').trim()}`);
    }

    return {
      reviewer,
      verdict,
      sha,
      modeUsed,
      output: (res.stdout || '').trim()
    };
  } finally {
    safeUnlink(tempFile);
  }
}

function mergePullRequest(cwd, options = {}, runCmd = defaultRunCmd) {
  const cleanPrRef = normalizePrRef(options.pr);
  const thread = readPullRequestThread(cwd, cleanPrRef, runCmd);
  if (thread.state !== 'OPEN') {
    throw new Error(`PR #${thread.number} is not OPEN (current state: ${thread.state}).`);
  }
  if (String(thread.mergeable || '').toUpperCase() === 'CONFLICTING') {
    throw new Error(`PR #${thread.number} has merge conflicts and cannot be merged.`);
  }
  if (thread.failedChecksCount > 0) {
    throw new Error(`PR #${thread.number} has failing or pending CI check(s): ${thread.failedChecks.join(', ')}`);
  }
  if (thread.verdict.rejectionsCount > 0) {
    throw new Error(`PR #${thread.number} has unresolved ${thread.verdict.state} verdict on commit ${thread.headRefOid.slice(0, 10)}.`);
  }
  if (thread.verdict.approvalsCount === 0) {
    throw new Error(`PR #${thread.number} lacks an APPROVED CortexOps review bound to head commit ${thread.headRefOid.slice(0, 10)}.`);
  }

  const method = ['squash', 'merge', 'rebase'].includes(options.method) ? options.method : 'squash';
  const mergeArgs = [
    'pr',
    'merge',
    String(thread.number),
    `--${method}`,
    ...(options.deleteBranch === false ? [] : ['--delete-branch'])
  ];
  const res = runCmd('gh', mergeArgs, cwd);
  if (res.status !== 0) {
    throw new Error(`gh pr merge failed: ${(res.stderr || res.stdout || '').trim()}`);
  }

  return {
    merged: true,
    number: thread.number,
    headSha: thread.headRefOid,
    method,
    output: (res.stdout || '').trim()
  };
}

function scaffoldGitHubPrFiles(cwd, options = {}) {
  const ghDir = path.join(cwd, '.github');
  const wfDir = path.join(ghDir, 'workflows');
  fs.mkdirSync(wfDir, { recursive: true });

  const templatePath = path.join(ghDir, 'pull_request_template.md');
  const workflowPath = path.join(wfDir, 'cortexops-pr-gate.yml');

  const templateContent = `<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${AGENT_LOGO_DARK}">
    <img src="${AGENT_LOGO_LIGHT}" width="40" align="left" alt="CortexOps" />
  </picture>
  <strong>CortexOps Pull Request</strong><br/>
  <sub>Multi-Agent Implementation, Verification &amp; Independent Review</sub>
</p>
<br clear="left" />

## What and why

<!-- Describe the visible outcome and scope of this pull request. -->

## How it was checked

<!-- List exact local commands, compiler/test outputs, and Lighthouse or browser checks run. -->

## Agent Handoff & Review

- Implementer: \`@software_engineer\`
- Verifier: \`@qa_engineer\`
- Reviewer: \`@code_reviewer\`
`;

  const workflowContent = `name: CortexOps PR Gate

on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, edited]

permissions:
  contents: read
  pull-requests: read

concurrency:
  group: cortexops-pr-\${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true

jobs:
  pr-governance:
    name: PR Governance & Preflight
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - name: Verify PR body
        env:
          PR_BODY: \${{ github.event.pull_request.body }}
        run: |
          PR_BODY_FILE="$(mktemp)"
          trap 'rm -f "$PR_BODY_FILE"' EXIT
          printf '%s' "$PR_BODY" > "$PR_BODY_FILE"
          npx --yes @ctxthuta/cxops@^1.5.0 git verify-pr --body "$PR_BODY_FILE"
      - name: Verify head binding & preflight
        env:
          PR_HEAD_SHA: \${{ github.event.pull_request.head.sha }}
          GITHUB_BASE_REF: \${{ github.base_ref }}
        run: |
          npx --yes @ctxthuta/cxops@^1.5.0 git verify-head "$PR_HEAD_SHA"
          npx --yes @ctxthuta/cxops@^1.5.0 git preflight --base "$GITHUB_BASE_REF"
`;

  const created = [];
  const skipped = [];

  for (const target of [
    { file: templatePath, content: templateContent },
    { file: workflowPath, content: workflowContent }
  ]) {
    if (fs.existsSync(target.file) && !options.force) {
      skipped.push(path.relative(cwd, target.file));
    } else {
      fs.writeFileSync(target.file, target.content, 'utf8');
      created.push(path.relative(cwd, target.file));
    }
  }

  return { created, skipped };
}

module.exports = {
  AGENT_LOGO_LIGHT,
  AGENT_LOGO_DARK,
  AGENT_LOGO_CDN_BASE,
  AGENT_DISPLAY_NAMES,
  formatAgentDisplayName,
  resolveAgentLogoUrls,
  normalizePrRef,
  renderAgentBadgeHtml,
  buildAgentMarker,
  formatAgentComment,
  parseAgentMarkers,
  summarizeThreadVerdict,
  writeTempMarkdown,
  safeUnlink,
  readPullRequestThread,
  openPullRequest,
  postAgentComment,
  postAgentReview,
  mergePullRequest,
  scaffoldGitHubPrFiles
};
