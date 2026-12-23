/**
 * Git, Pull Request & Merge Governance Test Suite
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const PR_OPS = require(path.join(ROOT_DIR, 'src', 'git', 'pr_ops.js'));
const GITHUB_PR = require(path.join(ROOT_DIR, 'src', 'git', 'github_pr.js'));
const CXOPS_CLI = path.join(ROOT_DIR, 'bin', 'cxops.js');

function createTempRepo(prefix) {
  const dir = path.join(os.tmpdir(), `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {}
}

function git(cwd, args) {
  const res = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
  }
  return (res.stdout || '').trim();
}

function initGitRepo(dir) {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'ci@cortexops.local']);
  git(dir, ['config', 'user.name', 'CortexOps CI']);
  fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n');
  git(dir, ['add', 'README.md']);
  git(dir, ['commit', '-m', 'init main']);
  return git(dir, ['rev-parse', 'HEAD']);
}

function runTest(name, fn) {
  try {
    fn();
    console.log(`  [TEST] ${name.padEnd(66)} PASS`);
    return true;
  } catch (err) {
    console.error(`  [TEST] ${name.padEnd(66)} FAIL`);
    console.error(`         ${err.stack || err.message}`);
    return false;
  }
}

function main() {
  console.log('='.repeat(74));
  console.log('CORTEXOPS GIT, PR & MERGE GOVERNANCE TEST SUITE');
  console.log('='.repeat(74));

  let passed = 0;
  let failed = 0;

  const check = (name, fn) => {
    if (runTest(name, fn)) passed += 1;
    else failed += 1;
  };

  check('G01 Linear HTML Comment Stripper Resists Reconstitution & Self-Closers', () => {
    const reconstituted = PR_OPS.stripHtmlCommentsLinear('<!<!--x-->-- hidden');
    assert.strictEqual(reconstituted.includes('hidden'), false, 'Nested comment reconstitution must fail closed');
    assert.strictEqual(PR_OPS.stripHtmlCommentsLinear('<!-->visible text-->'), 'visible text-->');
    assert.strictEqual(PR_OPS.stripHtmlCommentsLinear('<!--->visible'), 'visible');
    assert.strictEqual(PR_OPS.stripHtmlCommentsLinear('before <!-- unclosed after'), 'before ');
  });

  check('G02 PR Body Validation Rejects Placeholders, Duplicates & Hidden Comments', () => {
    assert.ok(PR_OPS.validatePrBody('').length > 0, 'Empty PR body must fail');
    assert.ok(
      PR_OPS.validatePrBody('## What and why\nN/A\n## How it was checked\nnpm test').length > 0,
      'N/A placeholder must fail'
    );
    assert.ok(
      PR_OPS.validatePrBody('## What and why\nA\n## What and why\nB\n## How it was checked\nnpm test').length > 0,
      'Duplicate section must fail'
    );
    assert.ok(
      PR_OPS.validatePrBody('## What and why\n<!<!--x-->-- invisible\n## How it was checked\nnpm test').length > 0,
      'Reconstituted invisible comment section must fail'
    );
    assert.deepStrictEqual(
      PR_OPS.validatePrBody('## What and why\nAdded SEO Lighthouse gate.\n## How it was checked\nRan npm test (11/11 pass).'),
      []
    );
  });

  check('G03 Head Binding Verifies Single-Parent & Second-Parent Merge Refs', () => {
    const repo = createTempRepo('cxops_head_bind');
    const nonRepo = createTempRepo('cxops_non_git');
    try {
      const mainSha = initGitRepo(repo);
      assert.strictEqual(PR_OPS.verifyHeadBinding(repo, mainSha).agrees, true);
      assert.strictEqual(PR_OPS.verifyHeadBinding(repo, '0'.repeat(40)).agrees, false);

      git(repo, ['checkout', '-b', 'feat/branch']);
      fs.writeFileSync(path.join(repo, 'feature.txt'), 'hello\n');
      git(repo, ['add', 'feature.txt']);
      git(repo, ['commit', '-m', 'feat commit']);
      const featSha = git(repo, ['rev-parse', 'HEAD']);

      git(repo, ['checkout', 'main']);
      fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n');
      git(repo, ['add', 'base.txt']);
      git(repo, ['commit', '-m', 'base advance']);
      const baseTip = git(repo, ['rev-parse', 'HEAD']);

      git(repo, ['merge', '--no-ff', 'feat/branch', '-m', 'merge feat']);
      const boundFeat = PR_OPS.verifyHeadBinding(repo, featSha);
      assert.strictEqual(boundFeat.agrees, true, 'Merge ref must bind to second parent (PR head)');
      assert.strictEqual(boundFeat.isMergeRef, true);
      const boundBase = PR_OPS.verifyHeadBinding(repo, baseTip);
      assert.strictEqual(boundBase.agrees, false, 'Merge ref must reject base tip masquerading as head');

      assert.throws(() => PR_OPS.verifyHeadBinding(nonRepo, mainSha), PR_OPS.HeadBindingUnavailableError);
    } finally {
      removeDir(repo);
      removeDir(nonRepo);
    }
  });

  check('G04 Landed-Commit Scope Classifier Rejects Reverted Code & Executables', () => {
    const repo = createTempRepo('cxops_scope');
    try {
      const baseSha = initGitRepo(repo);
      git(repo, ['checkout', '-b', 'docs/only']);
      fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'docs', 'guide.md'), '# Guide\n');
      git(repo, ['add', 'docs/guide.md']);
      git(repo, ['commit', '-m', 'add guide']);
      assert.strictEqual(PR_OPS.classifyLandedCommits(repo, baseSha, 'HEAD').scope, 'docs-only');

      // Reverted code commit in landed history must still trigger full scope
      git(repo, ['checkout', '-b', 'feat/reverted', 'main']);
      fs.writeFileSync(path.join(repo, 'app.js'), 'console.log(1);\n');
      git(repo, ['add', 'app.js']);
      git(repo, ['commit', '-m', 'add app']);
      git(repo, ['rm', 'app.js']);
      git(repo, ['commit', '-m', 'revert app']);
      assert.strictEqual(PR_OPS.classifyLandedCommits(repo, baseSha, 'HEAD').scope, 'full');

      // Executable file mode under docs/ must trigger full scope
      git(repo, ['checkout', '-b', 'docs/exec', 'main']);
      fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
      const execDoc = path.join(repo, 'docs', 'run.md');
      fs.writeFileSync(execDoc, '# Run\n');
      fs.chmodSync(execDoc, 0o755);
      git(repo, ['add', 'docs/run.md']);
      git(repo, ['commit', '-m', 'exec doc']);
      assert.strictEqual(PR_OPS.classifyLandedCommits(repo, baseSha, 'HEAD').scope, 'full');
    } finally {
      removeDir(repo);
    }
  });

  check('G05 Preflight Gate, PR Draft & Safe Hook Installation', () => {
    const repo = createTempRepo('cxops_preflight');
    try {
      initGitRepo(repo);

      // Direct main branch work must be flagged
      const mainRes = PR_OPS.runPreflight(repo, { base: 'main' });
      assert.strictEqual(mainRes.ok, false, 'Preflight must fail on main branch');

      git(repo, ['checkout', '-b', 'feat/clean']);
      fs.mkdirSync(path.join(repo, 'tests'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'tests', 'sample.test.js'), 'test("ok", () => {});\n');
      git(repo, ['add', 'tests/sample.test.js']);
      git(repo, ['commit', '-m', 'add sample test']);

      const cleanRes = PR_OPS.runPreflight(repo, { base: 'main' });
      assert.strictEqual(cleanRes.ok, true, 'Clean feature branch must pass preflight');

      const draft = PR_OPS.generatePrDraft(repo, 'main');
      assert.ok(draft.includes('## What and why') && draft.includes('## How it was checked'));

      // Introducing a skip directive in a temp test file must fail preflight
      const skipFixture = ['test', '.skip("skipped", () => {});\n'].join('');
      fs.writeFileSync(path.join(repo, 'tests', 'sample.test.js'), skipFixture);
      git(repo, ['add', 'tests/sample.test.js']);
      git(repo, ['commit', '-m', 'skip test']);
      const skipRes = PR_OPS.runPreflight(repo, { base: 'main' });
      assert.strictEqual(skipRes.ok, false, 'Preflight must fail when test.skip is added');
      assert.ok(skipRes.skipFindings.length === 1);

      // CLI hook installation & preservation
      const hookRes = PR_OPS.installGitHooks(repo);
      assert.deepStrictEqual(hookRes.installed.sort(), ['commit-msg', 'pre-commit']);
      const secondInstall = PR_OPS.installGitHooks(repo);
      assert.deepStrictEqual(secondInstall.installed, []);
      assert.deepStrictEqual(secondInstall.skipped.sort(), ['commit-msg', 'pre-commit']);

      // CLI smoke check for cxops git scope
      const cliScope = spawnSync(process.execPath, [CXOPS_CLI, 'git', 'scope', '--repo', repo, '--base', 'main', '--json'], {
        encoding: 'utf8'
      });
      assert.strictEqual(cliScope.status, 0);
      assert.strictEqual(JSON.parse(cliScope.stdout).scope, 'full');
    } finally {
      removeDir(repo);
    }
  });

  check('G06 GitHub PR Branded Agent Threading, Self-Review Block & Merge Gate', () => {
    const sha = 'a'.repeat(40);
    const md = GITHUB_PR.formatAgentComment({
      agent: '@qa_engineer',
      to: '@code_reviewer',
      status: 'PASS',
      sha,
      prNumber: 7,
      body: 'Verified all 174 E2E tests.',
      checks: '- `npm test`: PASS',
      nextAction: 'Ready for code review.'
    });
    assert.ok(
      md.includes('https://raw.githubusercontent.com/ctxthuta/cortexops/main/assets/agents/qa_engineer.gif'),
      'Known role comment must resolve its dedicated animated GIF mascot logo URL'
    );
    const fallbackBadge = GITHUB_PR.renderAgentBadgeHtml({ agent: '@unknown_custom_agent', status: 'COMMENT' });
    assert.ok(fallbackBadge.includes('https://thutatun.dev/assets/Images/icon/icon-light.png'), 'Unknown handle must fall back to thutatun.dev light logo');
    assert.ok(fallbackBadge.includes('https://thutatun.dev/assets/Images/icon/icon-dark.png'), 'Unknown handle must fall back to thutatun.dev dark logo');
    const agentFiles = fs.readdirSync(path.join(ROOT_DIR, 'plugin', 'agents')).filter((f) => f.endsWith('.md'));
    assert.ok(md.includes('<strong>QA Engineer</strong> -&gt; <strong>Code Reviewer</strong>'), 'Badge must render human-readable role titles');
    assert.ok(md.includes('width="44" height="44" align="left"') && !md.includes('height="24"'), 'Badge image must preserve 1:1 aspect ratio without narrow table squishing');
    assert.strictEqual(GITHUB_PR.formatAgentDisplayName('@devops_engineer'), 'DevOps Engineer');
    assert.strictEqual(GITHUB_PR.formatAgentDisplayName('@seo_lighthouse_engineer'), 'SEO & Lighthouse Engineer');
    assert.strictEqual(GITHUB_PR.formatAgentDisplayName('@ai_ml_engineer'), 'AI/ML Engineer');
    for (const f of agentFiles) {
      const role = f.replace(/\.md$/, '');
      assert.ok(Object.prototype.hasOwnProperty.call(GITHUB_PR.AGENT_DISPLAY_NAMES, role), `Missing AGENT_DISPLAY_NAMES entry for ${role}`);
      assert.ok(fs.existsSync(path.join(ROOT_DIR, 'assets', 'agents', `${role}.gif`)), `Missing agent animated GIF: assets/agents/${role}.gif`);
      assert.ok(fs.existsSync(path.join(ROOT_DIR, 'plugin', 'assets', 'agents', `${role}.gif`)), `Missing plugin agent animated GIF: plugin/assets/agents/${role}.gif`);
      assert.ok(fs.existsSync(path.join(ROOT_DIR, 'assets', 'agents', `${role}.png`)), `Missing agent logo: assets/agents/${role}.png`);
      assert.ok(fs.existsSync(path.join(ROOT_DIR, 'plugin', 'assets', 'agents', `${role}.png`)), `Missing plugin agent logo: plugin/assets/agents/${role}.png`);
    }

    const parsed = GITHUB_PR.parseAgentMarkers([{ body: md }]);
    assert.strictEqual(parsed.length, 1);
    assert.strictEqual(parsed[0].status, 'PASS');
    assert.strictEqual(parsed[0].sha, sha);

    assert.throws(() => {
      GITHUB_PR.postAgentReview(ROOT_DIR, {
        agent: '@software_engineer',
        author: '@software_engineer',
        verdict: 'APPROVED',
        sha,
        body: 'Looks good'
      });
    }, /Independent review violation/);

    assert.throws(() => {
      GITHUB_PR.postAgentReview(ROOT_DIR, {
        agent: '@code_reviewer',
        verdict: 'APPROVED',
        sha,
        body: 'Missing author'
      });
    }, /Independent review requires --author/);

    assert.throws(() => {
      GITHUB_PR.postAgentComment(ROOT_DIR, {
        agent: '@software_engineer',
        status: 'APPROVED',
        sha,
        body: 'Sneaking approval via comment'
      });
    }, /must be submitted via postAgentReview/);

    assert.throws(() => GITHUB_PR.normalizePrRef('--repo=evil/repo'), /cannot start with '-'/);

    const escapedMarker = GITHUB_PR.buildAgentMarker({
      agent: '@evil-->injected',
      status: 'COMMENT',
      sha
    });
    assert.strictEqual(escapedMarker.slice(0, -4).includes('-->'), false, 'HTML comment terminator must be escaped');

    const emptyShaSummary = GITHUB_PR.summarizeThreadVerdict(
      [{ agent: '@code_reviewer', status: 'APPROVED', sha, author: '@software_engineer' }],
      ''
    );
    assert.strictEqual(emptyShaSummary.approvalsCount, 0, 'Empty headSha must fail closed');

    const selfAuthorSummary = GITHUB_PR.summarizeThreadVerdict(
      [{ agent: '@software_engineer', status: 'APPROVED', sha, author: '' }],
      sha,
      '@software_engineer'
    );
    assert.strictEqual(selfAuthorSummary.approvalsCount, 0, 'PR author agent self-approval must be rejected');

    const staleShaSummary = GITHUB_PR.summarizeThreadVerdict(
      [{ agent: '@code_reviewer', status: 'APPROVED', sha: 'b'.repeat(40), author: '@software_engineer' }],
      sha,
      '@software_engineer'
    );
    assert.strictEqual(staleShaSummary.approvalsCount, 0, 'Stale SHA approval must not count for new HEAD');

    const tmpMd = GITHUB_PR.writeTempMarkdown('hello', 'cxops_perm_test');
    try {
      const mode = fs.statSync(tmpMd).mode & 0o777;
      assert.strictEqual(mode, 0o600, 'Temp PR file must be 0o600');
    } finally {
      GITHUB_PR.safeUnlink(tmpMd);
      assert.strictEqual(fs.existsSync(tmpMd), false, 'Temp PR file must be removed');
    }

    const fallbackMockCalls = [];
    const mockRunner = (cmd, args) => {
      fallbackMockCalls.push([cmd, ...args]);
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'review') {
        return { status: 1, stdout: '', stderr: 'Can not approve your own pull request' };
      }
      if (cmd === 'gh' && args[0] === 'pr' && args[1] === 'comment') {
        return { status: 0, stdout: 'https://github.com/org/repo/pull/7#issuecomment-1', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    const rev = GITHUB_PR.postAgentReview(ROOT_DIR, {
      pr: 7,
      agent: '@code_reviewer',
      author: '@software_engineer',
      verdict: 'APPROVED',
      sha,
      body: 'Verified clean diff.'
    }, mockRunner);
    assert.strictEqual(rev.modeUsed, 'signed-comment-fallback');
    assert.strictEqual(fallbackMockCalls.length, 2);

    const makeThreadRunner = ({
      comments = [],
      mergeable = 'MERGEABLE',
      statusCheckRollup = [{ name: 'test', conclusion: 'SUCCESS' }],
      body = '<!-- cortexops-agent:{"agent":"@software_engineer","status":"OPENED","sha":"' + sha + '"} -->\n## What and why\nDemo\n## How it was checked\nnpm test'
    }) => (cmd, args) => {
      if (args[1] === 'view') {
        return {
          status: 0,
          stdout: JSON.stringify({
            number: 7,
            title: 'feat: demo',
            url: 'https://github.com/org/repo/pull/7',
            state: 'OPEN',
            mergeable,
            baseRefName: 'main',
            headRefName: 'feat/demo',
            headRefOid: sha,
            author: { login: 'ctxthuta' },
            body,
            comments,
            reviews: [],
            statusCheckRollup
          }),
          stderr: ''
        };
      }
      return { status: 0, stdout: 'Merged PR #7', stderr: '' };
    };

    assert.throws(
      () => GITHUB_PR.mergePullRequest(ROOT_DIR, { pr: 7 }, makeThreadRunner({ comments: [{ body: md }] })),
      /lacks an APPROVED CortexOps review/
    );

    const rejectedComment = GITHUB_PR.formatAgentComment({
      agent: '@code_reviewer',
      to: '@software_engineer',
      status: 'REQUEST_CHANGES',
      sha,
      body: 'Fix issue'
    });
    const approvedComment = GITHUB_PR.formatAgentComment({
      agent: '@code_reviewer',
      to: '@cxagents',
      status: 'APPROVED',
      sha,
      author: '@software_engineer',
      body: 'Approved.'
    });

    assert.throws(
      () => GITHUB_PR.mergePullRequest(ROOT_DIR, { pr: 7 }, makeThreadRunner({ comments: [{ body: approvedComment }, { body: rejectedComment }] })),
      /unresolved REQUEST_CHANGES/
    );
    assert.throws(
      () => GITHUB_PR.mergePullRequest(ROOT_DIR, { pr: 7 }, makeThreadRunner({
        comments: [{ body: approvedComment }],
        statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS', conclusion: null }]
      })),
      /failing or pending CI check/
    );
    assert.throws(
      () => GITHUB_PR.mergePullRequest(ROOT_DIR, { pr: 7 }, makeThreadRunner({
        comments: [{ body: approvedComment }],
        mergeable: 'CONFLICTING'
      })),
      /merge conflicts/
    );

    const mergeCalls = [];
    const approvedRunner = (cmd, args) => {
      mergeCalls.push([cmd, ...args]);
      return makeThreadRunner({ comments: [{ body: md }, { body: approvedComment }] })(cmd, args);
    };
    const merged = GITHUB_PR.mergePullRequest(ROOT_DIR, { pr: 7, method: 'squash' }, approvedRunner);
    assert.strictEqual(merged.merged, true);
    assert.strictEqual(mergeCalls.some((c) => c.includes('merge')), true);

    const tmpWs = createTempRepo('cxops_scaffold_pr');
    try {
      const scaffolded = GITHUB_PR.scaffoldGitHubPrFiles(tmpWs);
      assert.strictEqual(scaffolded.created.length, 2);
      assert.ok(fs.existsSync(path.join(tmpWs, '.github', 'pull_request_template.md')));
      assert.ok(fs.existsSync(path.join(tmpWs, '.github', 'workflows', 'cortexops-pr-gate.yml')));
    } finally {
      removeDir(tmpWs);
    }
  });

  console.log('='.repeat(74));
  console.log(`GIT GOVERNANCE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('='.repeat(74));

  if (failed > 0) {
    process.exit(1);
  }
}

main();
