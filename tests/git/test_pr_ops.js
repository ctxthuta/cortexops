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

      // Introducing .skip in test file must fail preflight
      fs.writeFileSync(path.join(repo, 'tests', 'sample.test.js'), 'test.skip("skipped", () => {});\n');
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

  console.log('='.repeat(74));
  console.log(`GIT GOVERNANCE SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('='.repeat(74));

  if (failed > 0) {
    process.exit(1);
  }
}

main();
