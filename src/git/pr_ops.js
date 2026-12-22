'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PLAIN_MODES = new Set(['100644', '000000']);
const DEFAULT_BASE_REFS = ['origin/main', 'main', 'origin/master', 'master'];
const MANDATORY_PR_SECTIONS = ['What and why', 'How it was checked'];

const SKIP_PATTERNS = [
  { label: '.skip', regex: /\b(?:describe|it|test|suite|bench)\s*\.\s*skip\s*[(.]/ },
  { label: '.only', regex: /\b(?:describe|it|test|suite|bench)\s*\.\s*only\s*[(.]/ },
  { label: 'chained .skip/.only', regex: /\b(?:describe|it|test)\s*\.\s*(?:concurrent|sequential|each)\s*\.\s*(?:skip|only)\b/ },
  { label: 'xdescribe/xit/xtest', regex: /\bx(?:describe|it|test)\s*\(/ },
  { label: 'fdescribe/fit/ftest', regex: /\bf(?:describe|it|test)\s*\(/ },
  { label: 'pytest/unittest skip', regex: /@(?:pytest\.mark|unittest)\.skip(?:If|Unless)?\b/ }
];

const SUPPRESSION_PATTERNS = [
  { label: '@ts-ignore', regex: /@ts-ignore\b/ },
  { label: '@ts-expect-error', regex: /@ts-expect-error\b/ },
  { label: 'eslint-disable', regex: /\beslint-disable(?:-next-line|-line)?\b/ },
  { label: 'biome-ignore', regex: /\bbiome-ignore\b/ },
  { label: '# type: ignore', regex: /#\s*type:\s*ignore\b/ },
  { label: '# noqa', regex: /#\s*noqa\b/ },
  { label: 'gitleaks:allow', regex: /gitleaks:allow\b/ }
];

const SECRET_PATTERNS = [
  { label: 'private key header', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/ },
  { label: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'GitHub token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/ },
  { label: 'OpenAI/generic sk key', regex: /\bsk-[A-Za-z0-9]{20,}\b/ }
];

const SENSITIVE_FILE_RE = /(?:^|\/)(?:\.env(?:\.[^/]+)?|.*\.(?:pem|key|p12|pfx)|id_rsa|id_ed25519)$/i;

class BaseHistoryUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BaseHistoryUnavailableError';
  }
}

class HeadBindingUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HeadBindingUnavailableError';
  }
}

class DuplicateSectionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DuplicateSectionError';
  }
}

function runGit(cwd, args) {
  return spawnSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
}

function refExists(cwd, ref) {
  return runGit(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).status === 0;
}

function candidateBaseRefs(explicitBase) {
  const ordered = [];
  if (explicitBase && typeof explicitBase === 'string' && explicitBase.trim()) {
    const clean = explicitBase.trim();
    ordered.push(clean);
    if (!clean.startsWith('origin/')) {
      ordered.push(`origin/${clean}`);
    }
  }
  const envBase = process.env.GITHUB_BASE_REF;
  if (envBase && envBase.trim()) {
    ordered.push(`origin/${envBase.trim()}`, envBase.trim());
  }
  for (const fallback of DEFAULT_BASE_REFS) {
    if (!ordered.includes(fallback)) {
      ordered.push(fallback);
    }
  }
  return ordered;
}

function resolveMergeBase(cwd, explicitBase = '') {
  const tried = [];
  for (const ref of candidateBaseRefs(explicitBase)) {
    tried.push(ref);
    if (!refExists(cwd, ref)) {
      continue;
    }
    const res = runGit(cwd, ['merge-base', 'HEAD', ref]);
    if (res.status === 0) {
      const sha = (res.stdout || '').trim();
      if (/^[0-9a-f]{40}$/i.test(sha)) {
        return { kind: 'resolved', ref, sha };
      }
    }
  }
  return { kind: 'unresolved', triedRefs: tried };
}

function headParents(cwd) {
  const res = runGit(cwd, ['rev-list', '--parents', '-n', '1', 'HEAD']);
  if (res.status !== 0) {
    throw new HeadBindingUnavailableError(
      `Could not read HEAD parents (git exited ${res.status}): ${(res.stderr || '').trim() || 'no output'}.`
    );
  }
  const parts = (res.stdout || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    throw new HeadBindingUnavailableError('HEAD returned no commit SHA.');
  }
  return { sha: parts[0], parents: parts.slice(1) };
}

function verifyHeadBinding(cwd, claimedHeadSha) {
  if (!/^[a-f0-9]{40}$/i.test(String(claimedHeadSha || ''))) {
    return { agrees: false, reason: 'Claimed head SHA must be a full 40-character hex commit.' };
  }
  const target = claimedHeadSha.toLowerCase();
  const { sha, parents } = headParents(cwd);
  if (parents.length > 2) {
    return { agrees: false, reason: `Unexpected ${parents.length}-parent octopus merge at HEAD.` };
  }
  const boundHead = (parents.length === 2 ? parents[1] : sha).toLowerCase();
  if (boundHead !== target) {
    return {
      agrees: false,
      reason: `Checked-out ${parents.length === 2 ? 'merge second parent' : 'HEAD'} (${boundHead}) does not match claimed head (${target}).`
    };
  }
  return { agrees: true, boundHead, isMergeRef: parents.length === 2 };
}

/**
 * Strips HTML comments in a single linear pass so `<!<!--x-->--` cannot
 * reconstitute a fresh `<!--` opener after deletion. Self-closing `<!-->` and
 * `<!--->` stay empty comments; unclosed `<!--` fails closed to EOF.
 */
function stripHtmlCommentsLinear(markdown) {
  const src = String(markdown || '');
  let out = '';
  let i = 0;

  while (i < src.length) {
    out += src[i];
    i += 1;
    if (!out.endsWith('<!--')) {
      continue;
    }
    if (src[i] === '>') {
      out = out.slice(0, -4);
      i += 1;
      continue;
    }
    if (src[i] === '-' && src[i + 1] === '>') {
      out = out.slice(0, -4);
      i += 2;
      continue;
    }
    out = out.slice(0, -4);
    const closeIdx = src.indexOf('-->', i);
    if (closeIdx === -1) {
      break;
    }
    i = closeIdx + 3;
  }

  return out;
}

function normaliseHeading(heading) {
  return String(heading || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parsePrSections(body) {
  const cleaned = stripHtmlCommentsLinear(body);
  const found = new Map();
  const lines = cleaned.split(/\r?\n/);
  let currentKey = null;
  let buffer = [];
  let inFence = false;

  function flush() {
    if (!currentKey) {
      return;
    }
    if (found.has(currentKey)) {
      throw new DuplicateSectionError(`Duplicate PR section heading: ## ${currentKey}`);
    }
    found.set(currentKey, buffer.join('\n').trim());
  }

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    }
    if (!inFence) {
      const m = /^##\s+(.+?)\s*$/.exec(line);
      if (m) {
        flush();
        currentKey = normaliseHeading(m[1]);
        buffer = [];
        continue;
      }
    }
    if (currentKey) {
      buffer.push(line);
    }
  }
  flush();
  return found;
}

function saysNotApplicable(value) {
  return /^(?:n\s*\/?\s*a|not\s+applicable|none|nothing|todo|tbd)\b/i.test(
    String(value || '').replace(/^[\s>*_`~-]+/, '')
  );
}

function validatePrBody(body, requiredSections = MANDATORY_PR_SECTIONS) {
  const raw = String(body || '');
  if (!raw.trim()) {
    return [{ section: 'pull request body', reason: 'PR body is empty.' }];
  }
  let found;
  try {
    found = parsePrSections(raw);
  } catch (err) {
    if (err instanceof DuplicateSectionError) {
      return [{ section: 'pull request body', reason: err.message }];
    }
    throw err;
  }

  const failures = [];
  for (const heading of requiredSections) {
    const key = normaliseHeading(heading);
    const content = found.get(key) || '';
    if (!content) {
      failures.push({
        section: `## ${heading}`,
        reason: 'Missing or empty after stripping comments.'
      });
    } else if (saysNotApplicable(content)) {
      failures.push({
        section: `## ${heading}`,
        reason: 'Placeholder assertion (N/A, none, TODO) is not accepted; describe actual outcome or checks.'
      });
    }
  }
  return failures;
}

function isDocsOrPolicyPath(relPath) {
  if (!relPath || relPath.includes('/../')) {
    return false;
  }
  const lower = relPath.toLowerCase();
  if (lower === 'agents.md' || lower === 'claude.md' || lower === 'readme.md') {
    return true;
  }
  return (lower.startsWith('docs/') || lower.startsWith('.github/')) && lower.endsWith('.md');
}

function classifyLandedCommits(cwd, baseSha, headSha = 'HEAD', isDocsFn = isDocsOrPolicyPath) {
  if (!baseSha) {
    return { scope: 'full', reason: 'missing base SHA (fail closed)', commitsCount: 0, touchedPaths: [] };
  }
  const revList = runGit(cwd, ['rev-list', '--parents', '--reverse', `${baseSha}..${headSha}`]);
  if (revList.status !== 0) {
    return {
      scope: 'full',
      reason: `git rev-list failed: ${(revList.stderr || '').trim()}`,
      commitsCount: 0,
      touchedPaths: []
    };
  }

  const lines = (revList.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) {
    return { scope: 'full', reason: 'empty commit range (fail closed)', commitsCount: 0, touchedPaths: [] };
  }

  const touched = new Set();
  for (const line of lines) {
    const [sha, ...parents] = line.split(/\s+/);
    if (parents.length === 0) {
      return { scope: 'full', reason: `root commit ${sha} encountered`, commitsCount: lines.length, touchedPaths: [] };
    }
    const diffRes = runGit(cwd, ['diff-tree', '--no-commit-id', '-m', '-r', '--raw', '--no-renames', sha]);
    if (diffRes.status !== 0) {
      return { scope: 'full', reason: `git diff-tree failed on ${sha}`, commitsCount: lines.length, touchedPaths: [] };
    }
    for (const row of (diffRes.stdout || '').split('\n')) {
      if (!row.trim()) {
        continue;
      }
      const tabIdx = row.indexOf('\t');
      if (tabIdx === -1) {
        return { scope: 'full', reason: `unparseable diff-tree entry on ${sha}`, commitsCount: lines.length, touchedPaths: [] };
      }
      const meta = row.slice(0, tabIdx).replace(/^:+/, '').trim().split(/\s+/);
      const oldMode = meta[0] || '';
      const newMode = meta[1] || '';
      const filePath = row.slice(tabIdx + 1).trim();
      touched.add(filePath);
      if (!PLAIN_MODES.has(oldMode) || !PLAIN_MODES.has(newMode)) {
        return {
          scope: 'full',
          reason: `non-plain file mode (${oldMode} -> ${newMode}) on ${filePath}`,
          commitsCount: lines.length,
          touchedPaths: Array.from(touched)
        };
      }
      if (!isDocsFn(filePath)) {
        return {
          scope: 'full',
          reason: `code or config path modified: ${filePath}`,
          commitsCount: lines.length,
          touchedPaths: Array.from(touched)
        };
      }
    }
  }

  return {
    scope: 'docs-only',
    reason: `all ${lines.length} landed commit(s) touch regular non-executable documentation files only`,
    commitsCount: lines.length,
    touchedPaths: Array.from(touched)
  };
}

function isTestFilePath(relPath) {
  const base = path.basename(relPath);
  return (
    /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(base) ||
    /(?:^|\/)test_[^/]+\.py$/i.test(relPath) ||
    /(?:^|\/)(?:tests|__tests__|e2e|playwright)\//i.test(relPath)
  );
}

function scanTestSkips(cwd, relPaths) {
  const findings = [];
  for (const rel of relPaths) {
    if (!isTestFilePath(rel)) {
      continue;
    }
    const abs = path.join(cwd, rel);
    if (!fs.existsSync(abs)) {
      continue;
    }
    let content = '';
    try {
      if (!fs.statSync(abs).isFile()) {
        continue;
      }
      content = fs.readFileSync(abs, 'utf8');
    } catch (_) {
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*(?:\/\/|#|\/\*|\*)/.test(line)) {
        continue;
      }
      for (const rule of SKIP_PATTERNS) {
        if (rule.regex.test(line)) {
          findings.push({ file: rel, line: i + 1, kind: rule.label });
        }
      }
    }
  }
  return findings;
}

function scanDiffHygiene(cwd, baseSha) {
  const diffArgs = baseSha
    ? ['diff', '--unified=0', '--no-renames', `${baseSha}`]
    : ['diff', '--cached', '--unified=0', '--no-renames'];
  const res = runGit(cwd, diffArgs);
  if (res.status !== 0) {
    return {
      sensitiveFiles: [],
      secrets: [],
      suppressions: [],
      error: (res.stderr || '').trim() || 'git diff failed'
    };
  }

  const sensitiveFiles = new Set();
  const secrets = [];
  const suppressions = [];
  let currentFile = '';
  let currentLine = 0;

  for (const rawLine of (res.stdout || '').split('\n')) {
    if (rawLine.startsWith('+++ b/')) {
      currentFile = rawLine.slice(6).trim();
      if (SENSITIVE_FILE_RE.test(currentFile) && currentFile !== '.env.example') {
        sensitiveFiles.add(currentFile);
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(rawLine);
    if (hunk) {
      currentLine = Number(hunk[1]) - 1;
      continue;
    }
    if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      currentLine += 1;
      const added = rawLine.slice(1);
      for (const sec of SECRET_PATTERNS) {
        if (sec.regex.test(added)) {
          secrets.push({ file: currentFile, line: currentLine, kind: sec.label });
        }
      }
      if (!currentFile.endsWith('.md') && !currentFile.endsWith('pr_ops.js') && !currentFile.includes('test_')) {
        for (const sup of SUPPRESSION_PATTERNS) {
          if (sup.regex.test(added)) {
            suppressions.push({ file: currentFile, line: currentLine, kind: sup.label });
          }
        }
      }
    }
  }

  return {
    sensitiveFiles: Array.from(sensitiveFiles),
    secrets,
    suppressions,
    error: null
  };
}

function getCurrentBranch(cwd) {
  const res = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return res.status === 0 ? (res.stdout || '').trim() : '';
}

function generatePrDraft(cwd, explicitBase = '') {
  const base = resolveMergeBase(cwd, explicitBase);
  if (base.kind !== 'resolved') {
    throw new BaseHistoryUnavailableError(
      `Cannot generate PR draft without merge base (tried: ${base.triedRefs.join(', ')}).`
    );
  }
  const branch = getCurrentBranch(cwd);
  const logRes = runGit(cwd, ['log', '--no-merges', '--pretty=format:- %s (%h)', `${base.sha}..HEAD`]);
  const statRes = runGit(cwd, ['diff', '--stat', `${base.sha}..HEAD`]);
  const classification = classifyLandedCommits(cwd, base.sha, 'HEAD');

  const commitsText = (logRes.stdout || '').trim() || '- No non-merge commits found ahead of base';
  const statText = (statRes.stdout || '').trim() || 'No file changes detected.';

  return [
    '## What and why',
    '',
    `Branch: \`${branch || 'HEAD'}\` against \`${base.ref}\` (\`${base.sha.slice(0, 10)}\`, scope: \`${classification.scope}\`)`,
    '',
    commitsText,
    '',
    '## How it was checked',
    '',
    '- [ ] Automated test suite (`npm test` / `cargo test` / `pytest`)',
    '- [ ] Static checks (`cxops git preflight`)',
    '',
    '### Diff summary',
    '```text',
    statText,
    '```',
    ''
  ].join('\n');
}

function runPreflight(cwd, options = {}) {
  const branch = getCurrentBranch(cwd);
  const base = resolveMergeBase(cwd, options.base || '');
  const blockers = [];
  const warnings = [];

  if (!options.allowMain && (branch === 'main' || branch === 'master')) {
    blockers.push(`Current branch is '${branch}'. Create a feature branch before opening a PR or merging.`);
  }

  let classification = null;
  let changedFiles = [];
  let skipFindings = [];
  let hygiene = { sensitiveFiles: [], secrets: [], suppressions: [], error: null };

  if (base.kind !== 'resolved') {
    blockers.push(
      `Merge base unresolved (tried: ${base.triedRefs.join(', ')}). Fetch full history (fetch-depth: 0) before gating.`
    );
  } else {
    classification = classifyLandedCommits(cwd, base.sha, 'HEAD');
    const diffNames = runGit(cwd, ['diff', '--name-only', '--no-renames', `${base.sha}..HEAD`]);
    if (diffNames.status === 0) {
      changedFiles = (diffNames.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean);
    }
    skipFindings = scanTestSkips(cwd, changedFiles);
    if (skipFindings.length > 0) {
      blockers.push(`Test skip/only directives found in changed tests: ${skipFindings.map((f) => `${f.file}:${f.line} (${f.kind})`).join(', ')}`);
    }
    hygiene = scanDiffHygiene(cwd, base.sha);
    if (hygiene.error) {
      blockers.push(`Diff hygiene scan failed: ${hygiene.error}`);
    }
    if (hygiene.sensitiveFiles.length > 0) {
      blockers.push(`Sensitive file(s) in branch diff: ${hygiene.sensitiveFiles.join(', ')}`);
    }
    if (hygiene.secrets.length > 0) {
      blockers.push(`Potential secret(s) detected in diff: ${hygiene.secrets.map((s) => `${s.file}:${s.line} (${s.kind})`).join(', ')}`);
    }
    if (hygiene.suppressions.length > 0) {
      warnings.push(`Lint/type suppression(s) added in diff: ${hygiene.suppressions.map((s) => `${s.file}:${s.line} (${s.kind})`).join(', ')}`);
      if (options.strict) {
        blockers.push('Strict mode rejects added lint/type suppressions.');
      }
    }
  }

  if (options.prBodyFile) {
    if (!fs.existsSync(options.prBodyFile)) {
      blockers.push(`PR body file not found: ${options.prBodyFile}`);
    } else {
      const prFailures = validatePrBody(fs.readFileSync(options.prBodyFile, 'utf8'));
      for (const f of prFailures) {
        blockers.push(`PR template check (${f.section}): ${f.reason}`);
      }
    }
  }

  return {
    ok: blockers.length === 0,
    branch,
    base,
    classification,
    changedFilesCount: changedFiles.length,
    skipFindings,
    hygiene,
    blockers,
    warnings
  };
}

function buildPreCommitHookScript() {
  return `#!/usr/bin/env sh
set -eu

# Inspect only staged files with core.quotePath disabled so non-ASCII paths are not skipped
# and unstaged scratch files never force developers into --no-verify bypasses.
staged=$(git -c core.quotePath=false diff --cached --name-only --diff-filter=ACM -z | tr '\\0' '\\n' | sed '/^$/d')
if [ -z "$staged" ]; then
  exit 0
fi

for file in $staged; do
  case "$file" in
    .env|.env.*|*.pem|*.key|*.p12|*.pfx|id_rsa|id_ed25519)
      if [ "$file" != ".env.example" ]; then
        echo "[pre-commit] Blocked sensitive file from staging: $file" >&2
        exit 1
      fi
      ;;
  esac
done

if git diff --cached -U0 | grep -E '^\\+.*(-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----|AKIA[0-9A-Z]{16}|(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36})' >/dev/null 2>&1; then
  echo "[pre-commit] Blocked potential credential or private key in staged diff." >&2
  exit 1
fi
`;
}

function buildCommitMsgHookScript() {
  return `#!/usr/bin/env sh
set -eu

msg_file="$1"
subject=$(head -n 1 "$msg_file" | tr -d '\\r')

if [ -z "$subject" ]; then
  echo "[commit-msg] Commit subject line cannot be empty." >&2
  exit 1
fi

case "$subject" in
  WIP*|wip*|fixup!*|squash!*)
    echo "[commit-msg] Blocked temporary commit subject ('$subject') before PR/merge." >&2
    exit 1
    ;;
esac
`;
}

function installGitHooks(cwd, options = {}) {
  const gitDirRes = runGit(cwd, ['rev-parse', '--git-dir']);
  if (gitDirRes.status !== 0) {
    throw new Error('Target directory is not a Git repository.');
  }
  const rawGitDir = (gitDirRes.stdout || '').trim();
  const gitDir = path.isAbsolute(rawGitDir) ? rawGitDir : path.resolve(cwd, rawGitDir);
  const hooksDir = path.join(gitDir, 'hooks');
  fs.mkdirSync(hooksDir, { recursive: true });

  const targets = [
    { name: 'pre-commit', content: buildPreCommitHookScript() },
    { name: 'commit-msg', content: buildCommitMsgHookScript() }
  ];

  const installed = [];
  const skipped = [];

  for (const hook of targets) {
    const dest = path.join(hooksDir, hook.name);
    if (fs.existsSync(dest) && !options.force) {
      skipped.push(hook.name);
      continue;
    }
    fs.writeFileSync(dest, hook.content, { encoding: 'utf8', mode: 0o755 });
    installed.push(hook.name);
  }

  return { hooksDir, installed, skipped };
}

module.exports = {
  MANDATORY_PR_SECTIONS,
  BaseHistoryUnavailableError,
  HeadBindingUnavailableError,
  DuplicateSectionError,
  resolveMergeBase,
  verifyHeadBinding,
  stripHtmlCommentsLinear,
  parsePrSections,
  validatePrBody,
  isDocsOrPolicyPath,
  classifyLandedCommits,
  scanTestSkips,
  scanDiffHygiene,
  generatePrDraft,
  runPreflight,
  installGitHooks
};
