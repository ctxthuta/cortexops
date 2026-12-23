#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const TOKEN_CACHE_FILENAMES = [
  'TokenKeyCache.dat',
  'TenantMapCache.dat',
  'TokenCache.dat',
  'TokenCacheUnprotected.dat',
  'UserPasswordCache.dat'
];

/**
 * Strip UTF-8 BOM, JSONC comments, and trailing commas outside string literals.
 */
function parseJsonc(rawText, filePath) {
  const clean = String(rawText || '').replace(/^\uFEFF/, '');
  let out = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n') {
        out += ch;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    out += ch;
  }

  // Remove trailing commas before closing object/array braces outside strings.
  let withoutTrailing = '';
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      withoutTrailing += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      withoutTrailing += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) {
        j++;
      }
      if (out[j] === '}' || out[j] === ']') {
        continue;
      }
    }
    withoutTrailing += ch;
  }

  try {
    return JSON.parse(withoutTrailing);
  } catch (err) {
    throw new Error(`Invalid JSON in ${filePath}: ${err.message}`);
  }
}

function compareSemverParts(a, b) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/**
 * Locate newest Microsoft AL extension bin directory and matching .NET host.
 */
function discoverToolchain() {
  const home = os.homedir();
  const extRoots = [
    path.join(home, '.vscode', 'extensions'),
    path.join(home, '.vscode-server', 'extensions'),
    path.join(home, '.antigravity', 'extensions')
  ];

  const alBins = [];
  for (const root of extRoots) {
    if (!fs.existsSync(root)) {
      continue;
    }
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('ms-dynamics-smb.al-')) {
        continue;
      }
      const binDir = path.join(root, entry.name, 'bin');
      const altoolPath = path.join(binDir, 'altool.dll');
      const alcPath = path.join(binDir, 'alc.dll');
      if (fs.existsSync(altoolPath) && fs.existsSync(alcPath)) {
        const version = entry.name.replace(/^ms-dynamics-smb\.al-/, '').split('-')[0];
        alBins.push({ version, binDir, altoolPath, alcPath });
      }
    }
  }

  alBins.sort((a, b) => compareSemverParts(a.version, b.version));
  const selectedAl = alBins[0] || null;

  let requiredMajor = '10';
  if (selectedAl) {
    const rcPath = path.join(selectedAl.binDir, 'altool.runtimeconfig.json');
    if (fs.existsSync(rcPath)) {
      try {
        const rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
        const tfm = rc.runtimeOptions && rc.runtimeOptions.tfm;
        const m = String(tfm || '').match(/net(\d+)/);
        if (m) {
          requiredMajor = m[1];
        }
      } catch {
        // Fallback to major version inferred above when runtimeconfig cannot be parsed.
      }
    }
  }

  const dotnetCandidates = [];
  const vsDotnetRoot = path.join(
    home,
    '.config',
    'Code',
    'User',
    'globalStorage',
    'ms-dotnettools.vscode-dotnet-runtime',
    '.dotnet'
  );
  if (fs.existsSync(vsDotnetRoot)) {
    for (const entry of fs.readdirSync(vsDotnetRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }
      const candidate = path.join(vsDotnetRoot, entry.name, process.platform === 'win32' ? 'dotnet.exe' : 'dotnet');
      if (fs.existsSync(candidate)) {
        const verMatch = entry.name.match(/^(\d+\.\d+\.\d+)/);
        const majorMatch = entry.name.match(/^(\d+)\./);
        dotnetCandidates.push({
          path: candidate,
          version: verMatch ? verMatch[1] : '0.0.0',
          major: majorMatch ? majorMatch[1] : '0',
          hasAspNetCore: entry.name.includes('aspnetcore')
        });
      }
    }
  }

  const pathCheck = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['dotnet'], {
    encoding: 'utf8'
  });
  if (pathCheck.status === 0 && pathCheck.stdout.trim()) {
    const firstPath = pathCheck.stdout.trim().split(/\r?\n/)[0];
    dotnetCandidates.push({
      path: firstPath,
      version: '0.0.0',
      major: requiredMajor,
      hasAspNetCore: true
    });
  }

  dotnetCandidates.sort((a, b) => {
    const aMatch = a.major === requiredMajor ? 0 : 1;
    const bMatch = b.major === requiredMajor ? 0 : 1;
    if (aMatch !== bMatch) {
      return aMatch - bMatch;
    }
    const aAsp = a.hasAspNetCore ? 0 : 1;
    const bAsp = b.hasAspNetCore ? 0 : 1;
    if (aAsp !== bAsp) {
      return aAsp - bAsp;
    }
    return compareSemverParts(a.version, b.version);
  });

  const selectedDotnet = dotnetCandidates[0] || null;

  return {
    dotnetPath: selectedDotnet ? selectedDotnet.path : null,
    dotnetVersion: selectedDotnet ? selectedDotnet.version : null,
    alExtensionVersion: selectedAl ? selectedAl.version : null,
    alBinDir: selectedAl ? selectedAl.binDir : null,
    altoolPath: selectedAl ? selectedAl.altoolPath : null,
    alcPath: selectedAl ? selectedAl.alcPath : null,
    requiredMajor
  };
}

/**
 * Inspect AL workspace manifests, expected .app filename, launch configs, and .alpackages.
 */
function inspectWorkspace(projectDir) {
  const absDir = path.resolve(projectDir || process.cwd());
  const appJsonPath = path.join(absDir, 'app.json');
  if (!fs.existsSync(appJsonPath)) {
    throw new Error(`No app.json found in ${absDir}`);
  }

  const app = parseJsonc(fs.readFileSync(appJsonPath, 'utf8'), appJsonPath);
  const sanitizePart = (val) => String(val || '').replace(/[\\/:*?"<>|]/g, '_');
  const expectedAppName = `${sanitizePart(app.publisher)}_${sanitizePart(app.name)}_${sanitizePart(app.version)}.app`;
  const expectedAppPath = path.join(absDir, expectedAppName);

  const launchPath = path.join(absDir, '.vscode', 'launch.json');
  let configs = [];
  if (fs.existsSync(launchPath)) {
    const launchData = parseJsonc(fs.readFileSync(launchPath, 'utf8'), launchPath);
    const rawConfigs = Array.isArray(launchData.configurations) ? launchData.configurations : [];
    configs = rawConfigs
      .filter((c) => c && c.type === 'al')
      .map((c, idx) => ({
        index: idx,
        name: c.name || `config-${idx}`,
        tenant: c.tenant || null,
        environmentType: c.environmentType || null,
        environmentName: c.environmentName || null,
        applicationFamily: c.applicationFamily || null,
        environment: c.environment || null,
        server: c.server || null,
        serverInstance: c.serverInstance || null,
        port: c.port || null,
        authentication: c.authentication || null
      }));
  }

  const alpackagesDir = path.join(absDir, '.alpackages');
  const packageFiles = fs.existsSync(alpackagesDir)
    ? fs.readdirSync(alpackagesDir).filter((f) => f.toLowerCase().endsWith('.app'))
    : [];

  const missingDependencies = [];
  const deps = Array.isArray(app.dependencies) ? app.dependencies : [];
  for (const dep of deps) {
    const prefix = `${sanitizePart(dep.publisher)}_${sanitizePart(dep.name)}_`.toLowerCase();
    const matched = packageFiles.some((f) => f.toLowerCase().startsWith(prefix));
    if (!matched) {
      missingDependencies.push(`${dep.publisher} ${dep.name} (${dep.version})`);
    }
  }

  const hasRuleset = fs.existsSync(path.join(absDir, 'ruleset.json'));
  const gitignoreIssues = checkGitignoreSafety(absDir);

  return {
    projectDir: absDir,
    app: {
      id: app.id,
      publisher: app.publisher,
      name: app.name,
      version: app.version,
      runtime: app.runtime || null,
      application: app.application || null,
      platform: app.platform || null,
      idRanges: app.idRanges || []
    },
    expectedAppName,
    expectedAppPath,
    expectedAppExists: fs.existsSync(expectedAppPath),
    launchJsonExists: fs.existsSync(launchPath),
    configurations: configs,
    alpackagesExists: fs.existsSync(alpackagesDir),
    alpackagesCount: packageFiles.length,
    missingDependencies,
    hasRuleset,
    gitignoreIssues
  };
}

function checkGitignoreSafety(projectDir) {
  const giPath = path.join(projectDir, '.gitignore');
  if (!fs.existsSync(giPath)) {
    return [];
  }
  const text = fs.readFileSync(giPath, 'utf8');
  const issues = [];
  if (/^(<<<<<<<|=======|>>>>>>>)/m.test(text)) {
    issues.push('.gitignore contains unresolved merge conflict markers');
  }
  if (!/\.dat\b/.test(text) && !/TokenCache/i.test(text)) {
    issues.push('.gitignore does not ignore *.dat token cache files');
  }
  return issues;
}

/**
 * Resolve a single target configuration without guessing across ambiguous choices.
 */
function resolveTargetConfig(workspace, opts) {
  if (opts.tenant && opts.environmentname) {
    return {
      source: 'cli',
      name: 'CLI override',
      tenant: opts.tenant,
      environmentType: opts.environmenttype || 'Sandbox',
      environmentName: opts.environmentname,
      applicationFamily: opts.applicationfamily || null,
      environment: opts.environment || null
    };
  }

  const configs = workspace.configurations;
  if (!configs.length) {
    throw new Error(
      'No AL launch configuration found in .vscode/launch.json. Provide --tenant, --environmenttype, and --environmentname explicitly.'
    );
  }

  if (opts.config !== undefined) {
    const byIdx = /^\d+$/.test(String(opts.config)) ? configs[parseInt(opts.config, 10)] : null;
    const byName = configs.find((c) => c.name.toLowerCase() === String(opts.config).toLowerCase());
    const chosen = byIdx || byName;
    if (!chosen) {
      throw new Error(`Launch configuration '${opts.config}' not found in .vscode/launch.json`);
    }
    return applyCliOverrides(chosen, opts);
  }

  if (configs.length > 1) {
    const summary = configs
      .map((c) => `  [${c.index}] ${c.name} (tenant=${c.tenant}, type=${c.environmentType}, env=${c.environmentName})`)
      .join('\n');
    throw new Error(
      `Multiple AL launch configurations found in .vscode/launch.json. Re-run with --config <index|name>:\n${summary}`
    );
  }

  return applyCliOverrides(configs[0], opts);
}

function applyCliOverrides(baseCfg, opts) {
  const target = {
    source: `launch.json (${baseCfg.name})`,
    name: baseCfg.name,
    tenant: opts.tenant || baseCfg.tenant,
    environmentType: opts.environmenttype || baseCfg.environmentType || 'Sandbox',
    environmentName: opts.environmentname || baseCfg.environmentName,
    applicationFamily: opts.applicationfamily || baseCfg.applicationFamily || null,
    environment: opts.environment || baseCfg.environment || null,
    server: opts.server || baseCfg.server || null,
    serverInstance: opts.serverinstance || baseCfg.serverInstance || null,
    port: opts.port || baseCfg.port || null
  };

  if (!target.server && (!target.tenant || !target.environmentName)) {
    throw new Error(
      `Launch configuration '${target.name}' is missing required cloud target fields (tenant, environmentName).`
    );
  }

  return target;
}

/**
 * Check and tighten token cache file permissions to owner-only (0600) on POSIX hosts.
 */
function hardenTokenCaches(alBinDir) {
  const candidateDirs = [
    alBinDir,
    path.join(os.homedir(), '.local', 'share', 'Microsoft', 'BusinessCentral', 'DevTools')
  ].filter(Boolean);

  const report = [];
  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) {
      continue;
    }
    for (const file of TOKEN_CACHE_FILENAMES) {
      const fullPath = path.join(dir, file);
      if (!fs.existsSync(fullPath)) {
        continue;
      }
      const stat = fs.statSync(fullPath);
      const modeBefore = (stat.mode & 0o777).toString(8).padStart(4, '0');
      let hardened = false;
      if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
        fs.chmodSync(fullPath, 0o600);
        hardened = true;
      }
      report.push({
        file: fullPath,
        modeBefore,
        modeAfter: hardened ? '0600' : modeBefore,
        hardened
      });
    }
  }
  return report;
}

function assertToolchainReady(toolchain) {
  if (!toolchain.dotnetPath) {
    throw new Error(
      `Required .NET ${toolchain.requiredMajor} runtime not found on PATH or VS Code dotnet storage.`
    );
  }
  if (!toolchain.altoolPath) {
    throw new Error('Microsoft AL extension (ms-dynamics-smb.al-*) with altool.dll not found.');
  }
}

function runAltool(toolchain, args) {
  assertToolchainReady(toolchain);
  const res = spawnSync(toolchain.dotnetPath, [toolchain.altoolPath, ...args], {
    stdio: 'inherit'
  });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

const BOOLEAN_FLAGS = new Set([
  'warnaserror',
  'nocache',
  'confirm-production',
  'confirm-destructive-sync'
]);

function coerceFlagValue(key, rawValue) {
  if (!BOOLEAN_FLAGS.has(key)) {
    return rawValue;
  }
  const normalized = String(rawValue).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new Error(`Flag --${key} is boolean; do not pass non-boolean value '${rawValue}'.`);
}

function parseCliArgs(argv) {
  const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'status';
  const rest = argv[0] && !argv[0].startsWith('-') ? argv.slice(1) : argv;
  const opts = {};

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (!arg.startsWith('--')) {
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      const key = arg.slice(2, eq).toLowerCase();
      opts[key] = coerceFlagValue(key, arg.slice(eq + 1));
      continue;
    }
    const key = arg.slice(2).toLowerCase();
    const next = rest[i + 1];
    if (BOOLEAN_FLAGS.has(key)) {
      opts[key] = true;
      continue;
    }
    if (next && !next.startsWith('--')) {
      opts[key] = next;
      i++;
    } else {
      opts[key] = true;
    }
  }

  return { command, opts };
}

function printUsage() {
  console.log([
    'Usage: node bc_al_deploy.js <command> [options]',
    '',
    'Commands:',
    '  status                           Locate .NET runtime, altool.dll, alc.dll, and token cache permissions',
    '  inspect  --project <dir>         Inspect app.json, .vscode/launch.json, and .alpackages/',
    '  login    --project <dir>         Start device-code Entra ID login (phone-friendly link + code)',
    '  compile  --project <dir>         Compile AL workspace into <Publisher>_<Name>_<Version>.app',
    '  publish  --project <dir>         Deploy compiled .app package via altool publishapp',
    '  logout                           Clear cached Business Central Entra ID tokens',
    '',
    'Options:',
    '  --config <index|name>            Select configuration when launch.json defines multiple targets',
    '  --tenant <id>                    Override tenant ID or domain',
    '  --environmenttype <type>         Override Sandbox or Production',
    '  --environmentname <name>         Override cloud environment name',
    '  --app <file>                     Override explicit .app path for publish',
    '  --schemaupdatemode <mode>        Synchronize (default), ForceSync, or Recreate',
    '  --analyzers <paths>              Comma-separated analyzer DLL paths passed to compile',
    '  --ruleset <file>                 Explicit ruleset.json path passed to compile',
    '  --warnaserror                    Treat AL compiler warnings as errors',
    '  --nocache                        Force fresh device-code login bypassing cached tokens',
    '  --confirm-production             Required guard when environmentType is Production',
    '  --confirm-destructive-sync       Required guard when schemaupdatemode is ForceSync or Recreate'
  ].join('\n'));
}

function main() {
  const rawArgs = process.argv.slice(2);
  if (rawArgs.includes('--help') || rawArgs.includes('-h')) {
    printUsage();
    return;
  }

  const { command, opts } = parseCliArgs(rawArgs);
  const toolchain = discoverToolchain();

  if (command === 'status') {
    const cacheReport = hardenTokenCaches(toolchain.alBinDir);
    console.log(JSON.stringify({ toolchain, tokenCaches: cacheReport }, null, 2));
    return;
  }

  if (command === 'logout') {
    runAltool(toolchain, ['auth', 'logout']);
    return;
  }

  const workspace = inspectWorkspace(opts.project);

  if (command === 'inspect') {
    console.log(JSON.stringify({ toolchain, workspace }, null, 2));
    return;
  }

  if (command === 'login') {
    const target = resolveTargetConfig(workspace, opts);
    if (target.server) {
      throw new Error('Device-code auth applies only to Business Central cloud targets.');
    }
    const args = [
      'auth',
      'login',
      '--devicecode',
      '--tenant',
      target.tenant,
      '--environmenttype',
      target.environmentType,
      '--environmentname',
      target.environmentName
    ];
    if (target.applicationFamily) {
      args.push('--applicationfamily', target.applicationFamily);
    }
    if (target.environment) {
      args.push('--environment', target.environment);
    }
    if (opts.usernamehint) {
      args.push('--usernamehint', opts.usernamehint);
    }
    if (opts.nocache) {
      args.push('--nocache');
    }
    try {
      runAltool(toolchain, args);
    } finally {
      hardenTokenCaches(toolchain.alBinDir);
    }
    return;
  }

  if (command === 'compile') {
    if (!workspace.alpackagesExists || workspace.alpackagesCount === 0) {
      throw new Error(
        `Symbol cache missing or empty at ${path.join(workspace.projectDir, '.alpackages')}. Download symbols before compiling.`
      );
    }
    if (workspace.missingDependencies.length > 0) {
      throw new Error(
        `Missing dependency symbols in .alpackages/: ${workspace.missingDependencies.join(', ')}`
      );
    }
    const outPath = path.resolve(opts.out || workspace.expectedAppPath);
    const compileArgs = [
      'compile',
      '--',
      `-project:${workspace.projectDir}`,
      `-packagecachepath:${path.join(workspace.projectDir, '.alpackages')}`,
      `-out:${outPath}`
    ];
    const rulesetPath = opts.ruleset || (workspace.hasRuleset ? path.join(workspace.projectDir, 'ruleset.json') : null);
    if (rulesetPath) {
      compileArgs.push(`-ruleset:${path.resolve(rulesetPath)}`);
    }
    if (opts.analyzers) {
      compileArgs.push(`-analyzer:${opts.analyzers}`);
    }
    if (opts.warnaserror) {
      compileArgs.push('-warnaserror+');
    }
    runAltool(toolchain, compileArgs);
    return;
  }

  if (command === 'publish') {
    const target = resolveTargetConfig(workspace, opts);
    const appPath = path.resolve(opts.app || workspace.expectedAppPath);
    if (!fs.existsSync(appPath)) {
      throw new Error(`Compiled package not found at ${appPath}. Run compile first or pass --app <file>.`);
    }

    const schemaMode = opts.schemaupdatemode || 'Synchronize';
    if (!['Synchronize', 'ForceSync', 'Recreate'].includes(schemaMode)) {
      throw new Error(`Unsupported schemaupdatemode '${schemaMode}'. Use Synchronize, ForceSync, or Recreate.`);
    }

    if (String(target.environmentType).toLowerCase() === 'production' && !opts['confirm-production']) {
      throw new Error(
        `Refusing to publish '${appPath}' to Production (${target.environmentName}, tenant=${target.tenant}) without explicit --confirm-production confirmation.`
      );
    }

    if (schemaMode !== 'Synchronize' && !opts['confirm-destructive-sync']) {
      throw new Error(
        `Refusing to run schemaupdatemode=${schemaMode} without explicit --confirm-destructive-sync confirmation.`
      );
    }

    const args = [
      'publishapp',
      appPath,
      '--project',
      workspace.projectDir,
      '--schemaupdatemode',
      schemaMode
    ];

    if (!target.server) {
      args.push(
        '--tenant',
        target.tenant,
        '--environmenttype',
        target.environmentType,
        '--environmentname',
        target.environmentName
      );
      if (target.applicationFamily) {
        args.push('--applicationfamily', target.applicationFamily);
      }
      if (target.environment) {
        args.push('--environment', target.environment);
      }
    } else {
      args.push('--server', target.server);
      if (target.serverInstance) {
        args.push('--serverinstance', target.serverInstance);
      }
      if (target.port) {
        args.push('--port', String(target.port));
      }
    }

    hardenTokenCaches(toolchain.alBinDir);
    try {
      runAltool(toolchain, args);
    } finally {
      hardenTokenCaches(toolchain.alBinDir);
    }
    return;
  }

  throw new Error(`Unknown command '${command}'. Run with --help for usage.`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  parseJsonc,
  discoverToolchain,
  inspectWorkspace,
  resolveTargetConfig,
  hardenTokenCaches
};
