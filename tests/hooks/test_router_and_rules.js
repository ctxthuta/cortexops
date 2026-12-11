/**
 * Global Prompt Router, Workspace Auto-Detector, Hook Envelope & Rule-Linking Test Suite
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const ROUTER = require(path.join(ROOT_DIR, 'src', 'hooks', 'router.js'));
const CXOPS = require(path.join(ROOT_DIR, 'bin', 'cxops.js'));
const HOOK_SCRIPT = path.join(ROOT_DIR, 'plugin', 'hooks', 'cortexops-hook.js');
const PLUGIN_ROUTER = path.join(ROOT_DIR, 'plugin', 'hooks', 'router.js');
const CLAUDE_HOOK = path.join(ROOT_DIR, 'hooks', 'user-prompt-submit');

function createTempDir(prefix) {
  const dir = path.join(os.tmpdir(), `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function removeTempDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {}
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
  console.log('CORTEXOPS AUTO-ROUTER, HOOKS & MODULAR RULES TEST SUITE');
  console.log('='.repeat(74));

  let passed = 0;
  let failed = 0;

  const check = (name, fn) => {
    if (runTest(name, fn)) passed += 1;
    else failed += 1;
  };

  check('R01 Prompt Keyword Routing: Frontend & UI/UX Triggers', () => {
    const res1 = ROUTER.routePrompt('fix the front end button alignment', []);
    assert.ok(res1.hasMatch, 'Frontend prompt must match');
    assert.ok(res1.agents.includes('@frontend_engineer'), 'Must activate @frontend_engineer');
    assert.ok(res1.workflows.includes('code-simplification'), 'Must attach code-simplification workflow');

    const res2 = ROUTER.routePrompt('fix the UI layout wireframe', []);
    assert.ok(res2.agents.includes('@frontend_engineer'), 'Must activate @frontend_engineer');
    assert.ok(res2.agents.includes('@uiux_designer'), 'Must activate @uiux_designer for layout/wireframe');
  });

  check('R02 Prompt Keyword Routing: Backend & MySQL/Database Triggers', () => {
    const resDb = ROUTER.routePrompt('optimize the MySQL database query and indexes', []);
    assert.ok(resDb.hasMatch, 'Database prompt must match');
    assert.ok(resDb.agents.includes('@database_engineer'), 'Must activate @database_engineer');

    const resFull = ROUTER.routePrompt('fix the back end API endpoint querying postgres database', []);
    assert.ok(resFull.agents.includes('@backend_engineer'), 'Must activate @backend_engineer');
    assert.ok(resFull.agents.includes('@database_engineer'), 'Must activate @database_engineer');
  });

  check('R03 Prompt Keyword Routing: AL & AO Extension Voice-Typo Recognition', () => {
    const resAl = ROUTER.routePrompt('build an AL extension codeunit for invoicing', []);
    assert.ok(resAl.agents.includes('@al_developer'), 'Must activate @al_developer on AL keyword');
    assert.ok(resAl.rules.includes('cortexops-al-clean-code.md'), 'Must attach AL clean-code rule');

    const resAo = ROUTER.routePrompt('help with AO extension in Business Central AO project', []);
    assert.ok(resAo.agents.includes('@al_developer'), 'Must activate @al_developer on AO typo');
    assert.ok(resAo.rules.includes('cortexops-al-clean-code.md'), 'Must attach AL clean-code rule on AO typo');
  });

  check('R04 Workspace Auto-Detection: Business Central AL & Polyglot Stacks', () => {
    const alWs = createTempDir('cxops_al_ws');
    const rustWs = createTempDir('cxops_rust_ws');
    const uiWs = createTempDir('cxops_ui_ws');
    const dbWs = createTempDir('cxops_db_ws');
    try {
      fs.writeFileSync(path.join(alWs, 'app.json'), JSON.stringify({
        id: '11111111-1111-1111-1111-111111111111',
        name: 'CleanExtension',
        publisher: 'Contoso',
        application: '25.0.0.0',
        idRanges: [{ from: 50100, to: 50149 }]
      }));
      fs.writeFileSync(path.join(alWs, 'SalesOrderExt.al'), 'pageextension 50100 SalesOrderExt extends "Sales Order" {}');

      const alProfiles = ROUTER.detectWorkspaceProfiles([alWs]);
      assert.ok(alProfiles.some(p => p.id === 'al_business_central'), 'Must detect AL project from app.json and *.al');
      assert.ok(alProfiles.some(p => p.agents.includes('@al_developer')), 'AL project must activate @al_developer');

      fs.writeFileSync(path.join(rustWs, 'Cargo.toml'), '[package]\nname = "demo"\n');
      const rustProfiles = ROUTER.detectWorkspaceProfiles([rustWs]);
      assert.ok(rustProfiles.some(p => p.id === 'rust_systems' && p.agents.includes('@rust_engineer')));

      fs.writeFileSync(path.join(uiWs, 'package.json'), JSON.stringify({ dependencies: { next: '15.0.0', react: '19.0.0' } }));
      const uiProfiles = ROUTER.detectWorkspaceProfiles([uiWs]);
      assert.ok(uiProfiles.some(p => p.id === 'frontend_ui' && p.agents.includes('@frontend_engineer')));

      fs.mkdirSync(path.join(dbWs, 'prisma'));
      fs.writeFileSync(path.join(dbWs, 'prisma', 'schema.prisma'), 'datasource db { provider = "mysql" }');
      const dbProfiles = ROUTER.detectWorkspaceProfiles([dbWs]);
      assert.ok(dbProfiles.some(p => p.id === 'database_sql' && p.agents.includes('@database_engineer')));
    } finally {
      removeTempDir(alWs);
      removeTempDir(rustWs);
      removeTempDir(uiWs);
      removeTempDir(dbWs);
    }
  });

  check('R05 Antigravity Hook Contract: SessionStart & PreInvocation Debounce', () => {
    const alWs = createTempDir('cxops_hook_al');
    const artifactDir = createTempDir('cxops_hook_art');
    try {
      fs.writeFileSync(path.join(alWs, 'app.json'), JSON.stringify({ application: '25.0.0.0', idRanges: [{ from: 50100, to: 50199 }] }));

      const sessionRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
        input: JSON.stringify({
          hookEventName: 'SessionStart',
          conversationId: 'conv-hook-01',
          workspacePaths: [alWs],
          artifactDirectoryPath: artifactDir,
          cwd: alWs
        }),
        encoding: 'utf8'
      });
      assert.strictEqual(sessionRes.status, 0, 'SessionStart hook must exit 0');
      const sessionJson = JSON.parse(sessionRes.stdout);
      assert.ok(Array.isArray(sessionJson.injectSteps) && sessionJson.injectSteps.length === 1, 'SessionStart must inject AL notice');
      assert.ok(sessionJson.injectSteps[0].systemMessage.metadata.user_markdown.includes('@al_developer'));

      // Neutral follow-up turn inside already-announced AL workspace should stay debounced
      const neutralRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
        input: JSON.stringify({
          hookEventName: 'PreInvocation',
          invocationNum: 0,
          conversationId: 'conv-hook-01',
          lastUserInput: 'thanks continue',
          workspacePaths: [alWs],
          artifactDirectoryPath: artifactDir,
          cwd: alWs
        }),
        encoding: 'utf8'
      });
      assert.strictEqual(neutralRes.status, 0);
      assert.deepStrictEqual(JSON.parse(neutralRes.stdout), {}, 'Already announced workspace-only profile must debounce on neutral prompt');

      // Keyword turn invocationNum=0 must trigger and emit terminationBehavior: ""
      const promptRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
        input: JSON.stringify({
          hookEventName: 'PreInvocation',
          invocationNum: 0,
          conversationId: 'conv-hook-01',
          lastUserInput: 'fix the MySQL query and UI table',
          workspacePaths: [alWs],
          artifactDirectoryPath: artifactDir,
          cwd: alWs
        }),
        encoding: 'utf8'
      });
      assert.strictEqual(promptRes.status, 0);
      const promptJson = JSON.parse(promptRes.stdout);
      assert.strictEqual(promptJson.terminationBehavior, '', 'PreInvocation must preserve empty terminationBehavior');
      assert.ok(promptJson.injectSteps[0].systemMessage.metadata.user_markdown.includes('@database_engineer'));
      assert.ok(promptJson.injectSteps[0].systemMessage.metadata.user_markdown.includes('@frontend_engineer'));

      // Follow-up model call invocationNum=1 must emit empty {}
      const followupRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
        input: JSON.stringify({
          hookEventName: 'PreInvocation',
          invocationNum: 1,
          conversationId: 'conv-hook-01',
          lastUserInput: 'fix the MySQL query',
          workspacePaths: [alWs],
          artifactDirectoryPath: artifactDir,
          cwd: alWs
        }),
        encoding: 'utf8'
      });
      assert.strictEqual(followupRes.status, 0);
      assert.deepStrictEqual(JSON.parse(followupRes.stdout), {}, 'PreInvocation must skip injection when invocationNum > 0');

      // Malformed JSON and non-object JSON must fail open with exit 0
      for (const badInput of ['{broken-json', 'null', '[]']) {
        const malformedRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
          input: badInput,
          encoding: 'utf8'
        });
        assert.strictEqual(malformedRes.status, 0);
        assert.deepStrictEqual(JSON.parse(malformedRes.stdout), {}, `Hook input ${badInput} must fail open`);
      }

      // Non-numeric invocationNum (empty string or false) must not coerce to 0
      for (const badInv of ['', false]) {
        const badInvRes = spawnSync(process.execPath, [HOOK_SCRIPT], {
          input: JSON.stringify({
            hookEventName: 'PreInvocation',
            invocationNum: badInv,
            lastUserInput: 'fix the MySQL query'
          }),
          encoding: 'utf8'
        });
        assert.strictEqual(badInvRes.status, 0);
        assert.deepStrictEqual(JSON.parse(badInvRes.stdout), {}, `Non-numeric invocationNum (${String(badInv)}) must fail open`);
      }
    } finally {
      removeTempDir(alWs);
      removeTempDir(artifactDir);
    }
  });

  check('R06 Standalone Plugin Bundle & Claude UserPromptSubmit Compatibility', () => {
    assert.ok(fs.existsSync(PLUGIN_ROUTER), 'plugin/hooks/router.js must exist for standalone plugin installs');
    assert.strictEqual(
      fs.readFileSync(path.join(ROOT_DIR, 'src', 'hooks', 'router.js'), 'utf8'),
      fs.readFileSync(PLUGIN_ROUTER, 'utf8'),
      'plugin/hooks/router.js must stay synchronized with src/hooks/router.js'
    );

    const claudeRes = spawnSync(CLAUDE_HOOK, [], {
      input: JSON.stringify({ prompt: 'fix the database migration' }),
      encoding: 'utf8'
    });
    assert.strictEqual(claudeRes.status, 0, 'Claude UserPromptSubmit hook must exit 0');
    const parsed = JSON.parse(claudeRes.stdout);
    assert.strictEqual(parsed.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.ok(parsed.hookSpecificOutput.additionalContext.includes('@database_engineer'));
  });

  check('R07 Modular Rules Linking & Safe Unlinking Preserves Personal Rules', () => {
    const tmpRules = createTempDir('cxops_rules_target');
    try {
      const userRule = path.join(tmpRules, 'thutacortex-shortcut.md');
      fs.writeFileSync(userRule, '# Personal User Rule\n');

      const expectedRules = CXOPS.getModularRuleFiles();
      assert.ok(expectedRules.length >= 4, 'Must ship at least 4 modular rule files in rules/');

      const linkedCount = CXOPS.linkRulesToDir(tmpRules, null);
      assert.strictEqual(linkedCount, expectedRules.length);
      for (const rf of expectedRules) {
        assert.ok(fs.existsSync(path.join(tmpRules, rf.name)), `Linked rule must exist: ${rf.name}`);
      }
      assert.ok(fs.existsSync(userRule), 'Personal user rule must remain intact after link');

      const removedCount = CXOPS.unlinkRulesFromDir(tmpRules, null);
      assert.strictEqual(removedCount, expectedRules.length);
      for (const rf of expectedRules) {
        assert.strictEqual(fs.existsSync(path.join(tmpRules, rf.name)), false, `Unlinked rule must be removed: ${rf.name}`);
      }
      assert.ok(fs.existsSync(userRule), 'Personal user rule must NEVER be deleted by unlink');
    } finally {
      removeTempDir(tmpRules);
    }
  });

  check('R08 Clean AL Policy & Incorporated Workflows Presence', () => {
    const alAgent = fs.readFileSync(path.join(ROOT_DIR, 'plugin', 'agents', 'al_developer.md'), 'utf8').toLowerCase();
    const alRule = fs.readFileSync(path.join(ROOT_DIR, 'rules', 'cortexops-al-clean-code.md'), 'utf8').toLowerCase();
    assert.ok(alAgent.includes('tooltip') && (alAgent.includes('prohibit') || alAgent.includes('do not')), 'al_developer must prohibit unnecessary ToolTips');
    assert.ok(alAgent.includes('fallback'), 'al_developer must prohibit unrequested fallbacks');
    assert.ok(alRule.includes('tooltip') && alRule.includes('fallback'), 'AL clean-code rule must cover ToolTips and fallbacks');

    const incorporatedWorkflows = [
      'constraint-driven-development',
      'doubt-driven-development',
      'source-driven-development',
      'code-simplification',
      'codebase-design',
      'domain-modeling',
      'two-axis-code-review',
      'diagnosing-bugs',
      'retro',
      'engineering-principles',
      'unslop',
      'no-comments',
      'typescript-best-practices',
      'hookify-guards'
    ];
    for (const wf of incorporatedWorkflows) {
      const wfPath = path.join(ROOT_DIR, 'plugin', 'workflows', wf, 'SKILL.md');
      assert.ok(fs.existsSync(wfPath), `Missing incorporated workflow playbook: ${wf}`);
    }
  });

  console.log('='.repeat(74));
  console.log(`ROUTER & RULES SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('='.repeat(74));
  if (failed > 0) {
    process.exit(1);
  }
}

main();
