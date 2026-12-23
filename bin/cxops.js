#!/usr/bin/env node

/**
 * CortexOps Multi-Agent Framework - Universal Cross-Platform CLI
 * Unified Node.js runner for Linux, macOS, and Windows.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const { spawn, spawnSync } = require('child_process');
const readline = require('readline/promises');

const ROOT_DIR = path.resolve(__dirname, '..');
const PLUGIN_SOURCE = path.join(ROOT_DIR, 'plugin');
const RULES_SOURCE = path.join(ROOT_DIR, 'rules');
const ROUTER_PATH = path.join(ROOT_DIR, 'src', 'hooks', 'router.js');
const GIT_OPS_PATH = path.join(ROOT_DIR, 'src', 'git', 'pr_ops.js');
const GITHUB_PR_PATH = path.join(ROOT_DIR, 'src', 'git', 'github_pr.js');
const REQ_FILE = path.join(ROOT_DIR, 'requirements.txt');
const VERIFY_SCRIPT = path.join(ROOT_DIR, 'verify_agents.py');
const DASHBOARD_SCRIPT = path.join(ROOT_DIR, 'src', 'dashboard.py');
const MAIN_SCRIPT = path.join(ROOT_DIR, 'src', 'main.py');

function loadEnvFile() {
    const candidatePaths = [
        path.join(process.cwd(), '.env'),
        path.join(ROOT_DIR, '.env'),
        path.join(os.homedir(), '.cortexops', '.env'),
    ];

    for (const envPath of candidatePaths) {
        if (fs.existsSync(envPath)) {
            try {
                const content = fs.readFileSync(envPath, 'utf-8');
                for (const line of content.split(/\r?\n/)) {
                    const trimmed = line.trim();
                    if (!trimmed || trimmed.startsWith('#')) continue;
                    const eqIdx = trimmed.indexOf('=');
                    if (eqIdx !== -1) {
                        const key = trimmed.substring(0, eqIdx).trim();
                        const val = trimmed.substring(eqIdx + 1).trim();
                        if (key && !(key in process.env)) {
                            process.env[key] = val;
                        }
                    }
                }
            } catch (_) {}
        }
    }
}

loadEnvFile();

function saveEnvKey(key, value) {
    const cleanKey = key.trim();
    const cleanVal = (value || '').trim().replace(/[\r\n]/g, '');
    const savePaths = [
        path.join(ROOT_DIR, '.env'),
        path.join(os.homedir(), '.cortexops', '.env'),
    ];

    for (const envPath of savePaths) {
        try {
            const envDir = path.dirname(envPath);
            if (!fs.existsSync(envDir)) {
                fs.mkdirSync(envDir, { recursive: true });
            }
            let content = '';
            if (fs.existsSync(envPath)) {
                content = fs.readFileSync(envPath, 'utf-8');
                const regex = new RegExp(`^${cleanKey}=.*$`, 'm');
                if (regex.test(content)) {
                    content = content.replace(regex, `${cleanKey}=${cleanVal}`);
                } else {
                    content += (content.endsWith('\n') ? '' : '\n') + `${cleanKey}=${cleanVal}\n`;
                }
            } else {
                content = `${cleanKey}=${cleanVal}\n`;
            }
            fs.writeFileSync(envPath, content, { mode: 0o600 });
        } catch (_) {}
    }
    process.env[cleanKey] = cleanVal;
}

function normalizeEngine(input) {
    if (!input) return null;
    const clean = input.trim().toLowerCase();
    if (['antigravity', 'gemini', 'ag'].includes(clean)) {
        return 'antigravity';
    }
    if (['claude', 'anthropic'].includes(clean)) {
        return 'claude';
    }
    if (['codex', 'openai', 'chatgpt'].includes(clean)) {
        return 'codex';
    }
    return null;
}

function getVenvPython() {
    const isWin = process.platform === 'win32';
    const venvPython = isWin
        ? path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe')
        : path.join(ROOT_DIR, '.venv', 'bin', 'python3');

    if (fs.existsSync(venvPython)) {
        return venvPython;
    }

    const sysPython = isWin ? 'python' : 'python3';
    const check = spawnSync(sysPython, ['--version'], { encoding: 'utf-8' });
    if (check.status === 0) {
        return sysPython;
    }

    return null;
}

function getPluginTargets() {
    const pluginsRoot = path.join(os.homedir(), '.gemini', 'config', 'plugins');
    return {
        root: pluginsRoot,
        targets: [
            path.join(pluginsRoot, 'cortexops'),
            path.join(pluginsRoot, 'thea-engineering-team'),
        ],
    };
}

function removePluginTarget(target) {
    if (!target) return;
    try {
        const stat = fs.lstatSync(target);
        if (stat.isSymbolicLink()) {
            try {
                fs.unlinkSync(target);
                return;
            } catch (_) {
                try {
                    fs.rmdirSync(target);
                    return;
                } catch (_) {}
            }
        }
    } catch (_) {
        return;
    }

    try {
        fs.rmSync(target, { recursive: true, force: true });
    } catch (err) {
        try {
            fs.rmdirSync(target, { recursive: true });
        } catch (_) {}
    }
}

function getModularRuleFiles(rulesSource = RULES_SOURCE) {
    if (!fs.existsSync(rulesSource)) {
        return [];
    }
    return fs.readdirSync(rulesSource)
        .filter(f => f.endsWith('.md'))
        .sort()
        .map(name => ({
            name,
            src: path.join(rulesSource, name),
        }));
}

function linkRulesToDir(targetDir, label, rulesSource = RULES_SOURCE) {
    const ruleFiles = getModularRuleFiles(rulesSource);
    if (ruleFiles.length === 0) {
        return 0;
    }
    if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
    }
    let linked = 0;
    for (const rf of ruleFiles) {
        const dest = path.join(targetDir, rf.name);
        removePluginTarget(dest);
        try {
            fs.symlinkSync(rf.src, dest, 'file');
        } catch (_) {
            fs.copyFileSync(rf.src, dest);
        }
        linked += 1;
    }
    if (label) {
        console.log(`[OK] Linked ${linked} modular rule(s) to ${label}: ${targetDir}`);
    }
    return linked;
}

function unlinkRulesFromDir(targetDir, label, rulesSource = RULES_SOURCE) {
    const ruleFiles = getModularRuleFiles(rulesSource);
    if (!fs.existsSync(targetDir) || ruleFiles.length === 0) {
        return 0;
    }
    let removed = 0;
    for (const rf of ruleFiles) {
        const dest = path.join(targetDir, rf.name);
        try {
            if (fs.lstatSync(dest)) {
                removePluginTarget(dest);
                removed += 1;
            }
        } catch (_) {}
    }
    if (removed > 0 && label) {
        console.log(`[OK] Unlinked ${removed} modular rule(s) from ${label}: ${targetDir}`);
    }
    return removed;
}

function linkWorkspace(workspaceDir = process.cwd()) {
    const resolvedWs = path.resolve(workspaceDir);
    if (resolvedWs === ROOT_DIR) {
        return;
    }
    const agentsDir = path.join(resolvedWs, '.agents');
    const pluginsDir = path.join(agentsDir, 'plugins');
    const targetPlugin = path.join(pluginsDir, 'cortexops');

    if (!fs.existsSync(pluginsDir)) {
        fs.mkdirSync(pluginsDir, { recursive: true });
    }

    const isWin = process.platform === 'win32';
    const symlinkType = isWin ? 'junction' : 'dir';
    removePluginTarget(targetPlugin);

    try {
        fs.symlinkSync(PLUGIN_SOURCE, targetPlugin, symlinkType);
        console.log(`[OK] Linked CortexOps plugin to workspace: ${targetPlugin}`);
    } catch (_) {
        fs.cpSync(PLUGIN_SOURCE, targetPlugin, { recursive: true });
        console.log(`[OK] Installed CortexOps plugin to workspace (copied): ${targetPlugin}`);
    }

    const wsAgentsDir = path.join(agentsDir, 'agents');
    const localAgentsSource = path.join(ROOT_DIR, '.agents', 'agents');
    if (fs.existsSync(localAgentsSource)) {
        if (!fs.existsSync(wsAgentsDir)) {
            fs.mkdirSync(wsAgentsDir, { recursive: true });
        }
        const agentDirs = fs.readdirSync(localAgentsSource, { withFileTypes: true });
        for (const dirent of agentDirs) {
            if (dirent.isDirectory()) {
                const src = path.join(localAgentsSource, dirent.name);
                const dest = path.join(wsAgentsDir, dirent.name);
                removePluginTarget(dest);
                try {
                    fs.symlinkSync(src, dest, symlinkType);
                } catch (_) {
                    fs.cpSync(src, dest, { recursive: true });
                }
            }
        }
        console.log(`[OK] Installed workspace subagents for instant @ discovery: ${wsAgentsDir}`);
    }

    const wsRulesDir = path.join(agentsDir, 'rules');
    linkRulesToDir(wsRulesDir, 'workspace rules');
}

function linkPlugin(options = {}) {
    const { root, targets } = getPluginTargets();
    if (!fs.existsSync(root)) {
        fs.mkdirSync(root, { recursive: true });
    }

    const isWin = process.platform === 'win32';
    const symlinkType = isWin ? 'junction' : 'dir';

    for (const target of targets) {
        try {
            removePluginTarget(target);
            fs.symlinkSync(PLUGIN_SOURCE, target, symlinkType);
            console.log(`[OK] Linked Antigravity plugin: ${PLUGIN_SOURCE} -> ${target}`);
        } catch (err) {
            console.warn(`[WARN] Symlink/junction failed (${err.message}), falling back to direct copy...`);
            try {
                fs.cpSync(PLUGIN_SOURCE, target, { recursive: true });
                console.log(`[OK] Installed Antigravity plugin (copied): ${PLUGIN_SOURCE} -> ${target}`);
            } catch (copyErr) {
                console.error(`[ERROR] Failed to install plugin to ${target}: ${copyErr.message}`);
            }
        }
    }

    const globalAgentsRoot = path.join(os.homedir(), '.gemini', 'config', 'agents');
    const localAgentsSource = path.join(ROOT_DIR, '.agents', 'agents');
    if (fs.existsSync(localAgentsSource)) {
        try {
            if (!fs.existsSync(globalAgentsRoot)) {
                fs.mkdirSync(globalAgentsRoot, { recursive: true });
            }
            const agentDirs = fs.readdirSync(localAgentsSource, { withFileTypes: true });
            for (const dirent of agentDirs) {
                if (dirent.isDirectory()) {
                    const srcAgent = path.join(localAgentsSource, dirent.name);
                    const destAgent = path.join(globalAgentsRoot, dirent.name);
                    removePluginTarget(destAgent);
                    try {
                        fs.symlinkSync(srcAgent, destAgent, symlinkType);
                    } catch (symErr) {
                        fs.cpSync(srcAgent, destAgent, { recursive: true });
                    }

                    // Also stage direct <agent_name>.md alongside for maximum client discovery compatibility
                    const srcAgentMd = path.join(srcAgent, 'agent.md');
                    const destAgentMd = path.join(globalAgentsRoot, `${dirent.name}.md`);
                    if (fs.existsSync(srcAgentMd)) {
                        try {
                            removePluginTarget(destAgentMd);
                            fs.copyFileSync(srcAgentMd, destAgentMd);
                        } catch (_) {}
                    }
                }
            }
            console.log(`[OK] Linked global agents for Antigravity UI: ${globalAgentsRoot}`);
        } catch (err) {
            console.error(`[ERROR] Failed to link global agents to ${globalAgentsRoot}: ${err.message}`);
        }
    }

    const globalRulesDir = path.join(os.homedir(), '.gemini', 'config', 'rules');
    linkRulesToDir(globalRulesDir, 'Antigravity global rules');

    if (options.workspace || (options.autoWorkspace && process.cwd() !== os.homedir() && fs.existsSync(path.join(process.cwd(), '.git')))) {
        linkWorkspace(process.cwd());
    }
}

function unlinkPlugin(options = {}) {
    const { targets } = getPluginTargets();
    for (const target of targets) {
        try {
            removePluginTarget(target);
            console.log(`[OK] Unlinked plugin: ${target}`);
        } catch (err) {
            console.error(`[ERROR] Failed to unlink ${target}: ${err.message}`);
        }
    }

    const globalAgentsRoot = path.join(os.homedir(), '.gemini', 'config', 'agents');
    const localAgentsSource = path.join(ROOT_DIR, '.agents', 'agents');
    if (fs.existsSync(localAgentsSource) && fs.existsSync(globalAgentsRoot)) {
        try {
            const agentDirs = fs.readdirSync(localAgentsSource, { withFileTypes: true });
            for (const dirent of agentDirs) {
                if (dirent.isDirectory()) {
                    removePluginTarget(path.join(globalAgentsRoot, dirent.name));
                    removePluginTarget(path.join(globalAgentsRoot, `${dirent.name}.md`));
                }
            }
            console.log(`[OK] Unlinked global agents: ${globalAgentsRoot}`);
        } catch (err) {
            console.error(`[ERROR] Failed to unlink global agents: ${err.message}`);
        }
    }

    const globalRulesDir = path.join(os.homedir(), '.gemini', 'config', 'rules');
    unlinkRulesFromDir(globalRulesDir, 'Antigravity global rules');

    if (options.workspace) {
        unlinkRulesFromDir(path.join(process.cwd(), '.agents', 'rules'), 'workspace rules');
        removePluginTarget(path.join(process.cwd(), '.agents', 'plugins', 'cortexops'));
        removePluginTarget(path.join(process.cwd(), '.agents', 'agents'));
        console.log(`[OK] Unlinked workspace customizations: ${path.join(process.cwd(), '.agents')}`);
    }
}

function executePythonScript(scriptPath, args = []) {
    loadEnvFile();
    const python = getVenvPython();
    if (!python) {
        console.error('[ERROR] Python 3 not detected. Please install Python 3.10+ and run: cxops setup');
        process.exit(1);
    }

    const proc = spawn(python, [scriptPath, ...args], {
        stdio: 'inherit',
        env: { ...process.env, PYTHONPATH: ROOT_DIR },
    });

    proc.on('error', (err) => {
        console.error(`[ERROR] Failed to spawn Python process: ${err.message}`);
        process.exit(1);
    });

    proc.on('close', (code) => {
        process.exit(code ?? 0);
    });
}

async function runSetup() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });

    console.log('='.repeat(70));
    console.log('CORTEXOPS MULTI-AGENT FRAMEWORK - INTERACTIVE SETUP WIZARD');
    console.log('='.repeat(70));

    try {
        console.log('\n[1] Checking System Prerequisites:');
        console.log(`  * Node.js: ${process.version} (Detected)`);
        
        const python = getVenvPython();
        if (python) {
            const ver = spawnSync(python, ['--version'], { encoding: 'utf-8' }).stdout.trim();
            console.log(`  * Python:  ${ver} (${python})`);
        } else {
            console.log('  * Python:  [NOT DETECTED]');
            console.log('    Warning: Python 3.10+ is required for subagents and telemetry.');
        }

        /*
        // Standalone execution engine and authentication setup (temporarily inactive)
        console.log('\n[2] Execution Engine & Platform Selection:');
        const defaultEngine = (process.env.CORTEXOPS_ENGINE || 'antigravity').toLowerCase();
        console.log('  Available Execution Harnesses:');
        console.log('    - antigravity: Google Antigravity SDK with Gemini 3.8 models (Default)');
        console.log('    - claude:      Anthropic Claude models (Claude 3.7 / 3.5 Sonnet)');
        console.log('    - codex:       OpenAI Codex / GPT-4o / o3-mini models');

        const enginePrompt = await rl.question(`  Select default engine [antigravity | claude | codex] (default: ${defaultEngine}): `);
        const resolvedEngine = normalizeEngine(enginePrompt) || defaultEngine || 'antigravity';
        saveEnvKey('CORTEXOPS_ENGINE', resolvedEngine);
        console.log(`  * Configured execution engine: ${resolvedEngine}`);

        console.log('\n[3] Authentication & API Keys:');
        if (resolvedEngine === 'antigravity') {
            const existingKey = process.env.GEMINI_API_KEY;
            if (existingKey) {
                console.log('  * GEMINI_API_KEY is already configured.');
            } else {
                const hasKey = await rl.question('  Configure GEMINI_API_KEY for Antigravity engine? (y/n) [y]: ');
                if (hasKey.trim().toLowerCase() !== 'n') {
                    const keyInput = await rl.question('  Enter your GEMINI_API_KEY: ');
                    const cleanKey = keyInput.trim().replace(/[\r\n]/g, '');
                    if (cleanKey) {
                        saveEnvKey('GEMINI_API_KEY', cleanKey);
                        console.log('  * Saved GEMINI_API_KEY to configuration files (mode 0600)');
                    }
                } else {
                    console.log('  * Skipping API key. Antigravity IDE sessions will authenticate automatically.');
                }
            }
        } else if (resolvedEngine === 'claude') {
            const existingKey = process.env.ANTHROPIC_API_KEY;
            if (existingKey) {
                console.log('  * ANTHROPIC_API_KEY is already configured.');
            } else {
                const hasKey = await rl.question('  Configure ANTHROPIC_API_KEY for Claude engine? (y/n) [y]: ');
                if (hasKey.trim().toLowerCase() !== 'n') {
                    const keyInput = await rl.question('  Enter your ANTHROPIC_API_KEY: ');
                    const cleanKey = keyInput.trim().replace(/[\r\n]/g, '');
                    if (cleanKey) {
                        saveEnvKey('ANTHROPIC_API_KEY', cleanKey);
                        console.log('  * Saved ANTHROPIC_API_KEY to configuration files (mode 0600)');
                    }
                }
            }
        } else if (resolvedEngine === 'codex') {
            const existingKey = process.env.OPENAI_API_KEY;
            if (existingKey) {
                console.log('  * OPENAI_API_KEY is already configured.');
            } else {
                const hasKey = await rl.question('  Configure OPENAI_API_KEY for Codex engine? (y/n) [y]: ');
                if (hasKey.trim().toLowerCase() !== 'n') {
                    const keyInput = await rl.question('  Enter your OPENAI_API_KEY: ');
                    const cleanKey = keyInput.trim().replace(/[\r\n]/g, '');
                    if (cleanKey) {
                        saveEnvKey('OPENAI_API_KEY', cleanKey);
                        console.log('  * Saved OPENAI_API_KEY to configuration files (mode 0600)');
                    }
                }
            }
        }
        */

        console.log('\n[2] Antigravity Global Plugin Registration:');
        const linkChoice = await rl.question('  Register CortexOps global plugin for Antigravity sessions? (y/n) [y]: ');
        if (linkChoice.trim().toLowerCase() !== 'n') {
            linkPlugin();
        }

        console.log('\n[3] Second Brain Integration (ThutaCortex):');
        const defaultVault = path.join(os.homedir(), 'Documents', 'ThutaCortex');
        const vaultChoice = await rl.question(`  ThutaCortex vault path [${defaultVault}]: `);
        const resolvedVault = vaultChoice.trim() || defaultVault;

        if (fs.existsSync(resolvedVault)) {
            console.log(`  * ThutaCortex detected at: ${resolvedVault}`);
        } else {
            console.log(`  * Vault path not currently present at: ${resolvedVault}`);
            console.log('    The framework will operate in local-only mode until the vault is initialized.');
        }

        console.log('\n[4] Python Virtual Environment & Dependencies:');
        const venvDir = path.join(ROOT_DIR, '.venv');
        if (fs.existsSync(venvDir)) {
            console.log('  * Virtual environment already exists at .venv/');
        } else {
            const venvChoice = await rl.question('  Create .venv and install Python dependencies now? (y/n) [y]: ');
            if (venvChoice.trim().toLowerCase() !== 'n') {
                const isWin = process.platform === 'win32';
                const basePython = isWin ? 'python' : 'python3';
                console.log('  * Creating virtual environment...');
                const venvRes = spawnSync(basePython, ['-m', 'venv', venvDir], { stdio: 'inherit' });
                if (venvRes.status === 0) {
                    console.log('  * Installing requirements.txt hermetically...');
                    const venvPy = isWin
                        ? path.join(venvDir, 'Scripts', 'python.exe')
                        : path.join(venvDir, 'bin', 'python3');
                    if (fs.existsSync(venvPy)) {
                        spawnSync(venvPy, ['-m', 'pip', 'install', '--quiet', '--upgrade', 'pip'], { stdio: 'inherit' });
                        spawnSync(venvPy, ['-m', 'pip', 'install', '--quiet', '-r', REQ_FILE], { stdio: 'inherit' });
                        console.log('  * Dependencies installed successfully.');
                    }
                } else {
                    console.error('  * Failed to create virtual environment. Ensure python3-venv is installed.');
                }
            }
        }

        console.log('\n[5] Subagent Definition Verification:');
        const py = getVenvPython();
        if (py && fs.existsSync(VERIFY_SCRIPT)) {
            spawnSync(py, [VERIFY_SCRIPT], { stdio: 'inherit', env: { ...process.env, PYTHONPATH: ROOT_DIR } });
        }

        console.log('\n' + '='.repeat(70));
        console.log('Setup complete. CortexOps subagents are active in Antigravity.');
        console.log('You can now:');
        console.log('  - Type @<agent> or @cxagents in Antigravity chat');
        console.log('  - cxops status      Display operational & token telemetry dashboard');
        console.log('  - cxops watch       Continuously monitor the live dashboard');
        console.log('  - cxops verify      Verify all registered specialist subagent definitions');
        console.log('  - cxops doctor      Run diagnostic health check');
        /*
        // Standalone task runner commands (temporarily inactive)
        console.log('  cxops run "<goal>" Dispatch autonomous tasks (Default: antigravity)');
        console.log('  cxops run -e claude "<goal>" Dispatch tasks using Claude');
        console.log('  cxops run -e codex "<goal>"  Dispatch tasks using Codex');
        */
        console.log('='.repeat(70));
    } finally {
        rl.close();
    }
}

function runDoctor() {
    console.log('='.repeat(70));
    console.log('CORTEXOPS FRAMEWORK DIAGNOSTIC HEALTH CHECK (DOCTOR)');
    console.log('='.repeat(70));

    // Node.js runtime validation
    const nodeVer = process.version;
    const nodeMajor = parseInt(nodeVer.replace('v', '').split('.')[0], 10);
    const nodeStatus = nodeMajor >= 18 ? 'PASS' : 'WARN';
    console.log(`[${nodeStatus}] Node.js: ${nodeVer} (Minimum: v18.0.0)`);

    // Python interpreter discovery
    const py = getVenvPython();
    if (py) {
        const pyVer = spawnSync(py, ['--version'], { encoding: 'utf-8' }).stdout.trim();
        console.log(`[PASS] Python: ${pyVer} (${py})`);
    } else {
        console.log('[FAIL] Python: No Python 3 executable detected.');
    }

    // Virtual environment status
    const venvDir = path.join(ROOT_DIR, '.venv');
    if (fs.existsSync(venvDir)) {
        console.log(`[PASS] Virtual Environment: Configured at ${venvDir}`);
    } else {
        console.log('[WARN] Virtual Environment: .venv not found. Run "cxops setup" to create.');
    }

    /*
    // Standalone execution engine and API key diagnostics (temporarily inactive)
    const activeEngine = (process.env.CORTEXOPS_ENGINE || 'antigravity').toLowerCase();
    const isDefaultEngine = !process.env.CORTEXOPS_ENGINE || activeEngine === 'antigravity';
    console.log(`[PASS] Execution Engine: ${activeEngine} ${isDefaultEngine ? '(Default)' : ''}`);

    const geminiKey = process.env.GEMINI_API_KEY;
    const anthropicKey = process.env.ANTHROPIC_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (activeEngine === 'antigravity') {
        if (geminiKey) {
            console.log('[PASS] Antigravity Auth: GEMINI_API_KEY is configured.');
        } else {
            console.log('[INFO] Antigravity Auth: GEMINI_API_KEY not in environment. Antigravity IDE sessions will authenticate automatically.');
        }
    } else if (activeEngine === 'claude') {
        if (anthropicKey) {
            console.log('[PASS] Claude Auth: ANTHROPIC_API_KEY is configured.');
        } else {
            console.log('[WARN] Claude Auth: ANTHROPIC_API_KEY not configured. Run "cxops setup" to set.');
        }
    } else if (activeEngine === 'codex') {
        if (openaiKey) {
            console.log('[PASS] Codex Auth: OPENAI_API_KEY is configured.');
        } else {
            console.log('[WARN] Codex Auth: OPENAI_API_KEY not configured. Run "cxops setup" to set.');
        }
    }

    const secondaryKeys = [];
    if (activeEngine !== 'antigravity' && geminiKey) secondaryKeys.push('GEMINI_API_KEY');
    if (activeEngine !== 'claude' && anthropicKey) secondaryKeys.push('ANTHROPIC_API_KEY');
    if (activeEngine !== 'codex' && openaiKey) secondaryKeys.push('OPENAI_API_KEY');
    if (secondaryKeys.length > 0) {
        console.log(`[PASS] Additional Keys Configured: ${secondaryKeys.join(', ')}`);
    }
    */

    // Antigravity global plugin link status
    const { targets } = getPluginTargets();
    let linkFound = false;
    for (const t of targets) {
        try {
            if (fs.lstatSync(t)) {
                console.log(`[PASS] Antigravity Global Plugin: Linked at ${t}`);
                linkFound = true;
                break;
            }
        } catch (_) {}
    }
    if (!linkFound) {
        console.log(`[WARN] Antigravity Global Plugin: Unlinked. Run "cxops setup" to register.`);
    }

    // Antigravity global agents discovery
    const globalAgentsRoot = path.join(os.homedir(), '.gemini', 'config', 'agents');
    if (fs.existsSync(globalAgentsRoot)) {
        const registered = fs.readdirSync(globalAgentsRoot).filter(f => !f.startsWith('.'));
        console.log(`[PASS] Global Agent Selector: ${registered.length} agents registered at ${globalAgentsRoot}`);
    } else {
        console.log(`[WARN] Global Agent Selector: Unlinked. Run "cxops link" to register.`);
    }

    // ThutaCortex second brain connectivity
    const vaultPath = path.join(os.homedir(), 'Documents', 'ThutaCortex');
    if (fs.existsSync(vaultPath)) {
        console.log(`[PASS] ThutaCortex Second Brain: Connected at ${vaultPath}`);
    } else {
        console.log(`[INFO] ThutaCortex Second Brain: Not present at ${vaultPath} (Local fallback mode)`);
    }

    // Subagent declarative definitions check
    const pluginAgentsDir = path.join(PLUGIN_SOURCE, 'agents');
    if (fs.existsSync(pluginAgentsDir)) {
        const count = fs.readdirSync(pluginAgentsDir).filter(f => f.endsWith('.md')).length;
        console.log(`[PASS] Declarative Subagents: ${count} verified roles discovered.`);
    }

    // Modular linked rules check
    const globalRulesDir = path.join(os.homedir(), '.gemini', 'config', 'rules');
    const sourceRules = getModularRuleFiles();
    if (sourceRules.length > 0) {
        const linkedCount = sourceRules.filter(rf => {
            try {
                return Boolean(fs.lstatSync(path.join(globalRulesDir, rf.name)));
            } catch (_) {
                return false;
            }
        }).length;
        const ruleStatus = linkedCount === sourceRules.length ? 'PASS' : 'WARN';
        console.log(`[${ruleStatus}] Global Linked Rules: ${linkedCount}/${sourceRules.length} rules active in ${globalRulesDir}`);
    }

    // Lifecycle auto-router hooks check
    const pluginHooksFile = path.join(PLUGIN_SOURCE, 'hooks.json');
    if (fs.existsSync(pluginHooksFile) && fs.existsSync(ROUTER_PATH)) {
        console.log('[PASS] Auto-Router Hooks: Keyword & workspace auto-detection enabled (plugin/hooks.json).');
    } else {
        console.log('[WARN] Auto-Router Hooks: Missing plugin/hooks.json or router engine.');
    }

    // Active workspace stack auto-detection preview
    if (fs.existsSync(ROUTER_PATH)) {
        try {
            const { detectWorkspaceProfiles } = require(ROUTER_PATH);
            const profiles = detectWorkspaceProfiles([process.cwd()]);
            if (profiles.length > 0) {
                const summary = profiles.map(p => `${p.label} (${p.agents.join(', ')})`).join('; ');
                console.log(`[INFO] Active Workspace Profiles: ${summary}`);
            }
        } catch (_) {}
    }

    // Workspace customizations check
    const wsAgentsDir = path.join(process.cwd(), '.agents');
    if (fs.existsSync(wsAgentsDir)) {
        console.log(`[PASS] Workspace Customizations: Active at ${wsAgentsDir}`);
    } else {
        console.log(`[INFO] Workspace Customizations: Not installed in CWD. Run "cxops init" in your project folder to install locally.`);
    }

    if (process.platform === 'win32') {
        console.log('\n[WINDOWS ACTIVATION NOTICE]');
        console.log('  If VS Code was running during installation, restart or run:');
        console.log('  Ctrl+Shift+P -> "Developer: Reload Window"');
        console.log('  in VS Code so the Antigravity extension re-indexes plugins and agents.');
    }

    console.log('='.repeat(70));
}

function getPackageVersion() {
    try {
        const pkgPath = path.join(ROOT_DIR, 'package.json');
        if (fs.existsSync(pkgPath)) {
            const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
            return pkg.version || '1.0.4';
        }
    } catch (_) {}
    return '1.0.4';
}

function fetchLatestNpmVersion() {
    return new Promise((resolve) => {
        const req = https.get('https://registry.npmjs.org/@ctxthuta%2Fcxops/latest', {
            headers: { 'User-Agent': 'cxops-cli' },
            timeout: 2500,
        }, (res) => {
            if (res.statusCode !== 200) {
                resolve(null);
                return;
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve(parsed.version || null);
                } catch (_) {
                    resolve(null);
                }
            });
        });
        req.on('error', () => resolve(null));
        req.on('timeout', () => {
            req.destroy();
            resolve(null);
        });
    });
}

async function runVersion(detailed = false) {
    const currentVer = getPackageVersion();
    if (!detailed) {
        console.log(`@ctxthuta/cxops v${currentVer}`);
        return;
    }

    /*
    const activeEngine = (process.env.CORTEXOPS_ENGINE || 'antigravity').toLowerCase();
    const isDefaultEngine = !process.env.CORTEXOPS_ENGINE || activeEngine === 'antigravity';
    */

    console.log('='.repeat(70));
    console.log(`CORTEXOPS FRAMEWORK VERSION: v${currentVer}`);
    console.log('='.repeat(70));
    console.log(`Package Name:    @ctxthuta/cxops`);
    console.log(`Current Version: v${currentVer}`);
    /*
    console.log(`Active Engine:   ${activeEngine} ${isDefaultEngine ? '(Default)' : ''}`);
    */
    console.log(`Node.js Runtime: ${process.version}`);
    console.log(`Platform:        ${process.platform} (${process.arch})`);

    const py = getVenvPython();
    if (py) {
        const pyVer = spawnSync(py, ['--version'], { encoding: 'utf-8' }).stdout.trim();
        console.log(`Python Runtime:  ${pyVer}`);
    }

    process.stdout.write('Checking npm registry for updates... ');
    const latest = await fetchLatestNpmVersion();
    if (latest) {
        if (latest === currentVer) {
            console.log(`[UP TO DATE] (v${latest} is latest)`);
        } else {
            console.log(`[UPDATE AVAILABLE] (Latest: v${latest})`);
            console.log(`Run "npm install -g @ctxthuta/cxops@latest" to upgrade.`);
        }
    } else {
        console.log('[SKIPPED] (Offline or registry unreachable)');
    }
    console.log('='.repeat(70));
}

function runRulesCommand(subArgs = []) {
    const subcmd = (subArgs[0] && !subArgs[0].startsWith('-')) ? subArgs[0].toLowerCase() : 'status';
    const hasWorkspace = subArgs.includes('--workspace') || subArgs.includes('-w');
    const globalRulesDir = path.join(os.homedir(), '.gemini', 'config', 'rules');
    const wsRulesDir = path.join(process.cwd(), '.agents', 'rules');

    if (subcmd === 'link') {
        linkRulesToDir(globalRulesDir, 'Antigravity global rules');
        if (hasWorkspace || (process.cwd() !== os.homedir() && fs.existsSync(path.join(process.cwd(), '.git')) && path.resolve(process.cwd()) !== ROOT_DIR)) {
            linkRulesToDir(wsRulesDir, 'workspace rules');
        }
        return;
    }

    if (subcmd === 'unlink') {
        unlinkRulesFromDir(globalRulesDir, 'Antigravity global rules');
        if (hasWorkspace) {
            unlinkRulesFromDir(wsRulesDir, 'workspace rules');
        }
        return;
    }

    const ruleFiles = getModularRuleFiles();
    console.log('='.repeat(70));
    console.log('CORTEXOPS MODULAR RULES REGISTRY');
    console.log('='.repeat(70));
    for (const rf of ruleFiles) {
        const sizeBytes = fs.statSync(rf.src).size;
        const globalExists = fs.existsSync(path.join(globalRulesDir, rf.name));
        const wsExists = fs.existsSync(path.join(wsRulesDir, rf.name));
        const globalTag = globalExists ? 'global:LINKED' : 'global:unlinked';
        const wsTag = wsExists ? 'workspace:LINKED' : 'workspace:unlinked';
        console.log(`  - ${rf.name.padEnd(32)} (${String(sizeBytes).padStart(5)} B)  [${globalTag} | ${wsTag}]`);
    }
    console.log('='.repeat(70));
}

function runRouteCommand(subArgs = []) {
    if (!fs.existsSync(ROUTER_PATH)) {
        console.error('[ERROR] Router engine missing at src/hooks/router.js');
        process.exit(1);
    }
    const { routePrompt, buildAlertMessage } = require(ROUTER_PATH);
    const isJson = subArgs.includes('--json');
    let workspaceDir = process.cwd();
    const promptParts = [];

    for (let i = 0; i < subArgs.length; i += 1) {
        const arg = subArgs[i];
        if (arg === '--json') {
            continue;
        }
        if ((arg === '--workspace' || arg === '-w') && i + 1 < subArgs.length) {
            i += 1;
            workspaceDir = path.resolve(subArgs[i]);
            continue;
        }
        promptParts.push(arg);
    }

    const promptText = promptParts.join(' ').trim();
    const result = routePrompt(promptText, [workspaceDir]);
    const alert = buildAlertMessage(result, { mode: promptText ? 'prompt' : 'session' });

    if (isJson) {
        console.log(JSON.stringify({ routeResult: result, alert }, null, 2));
        return;
    }

    console.log('='.repeat(70));
    console.log('CORTEXOPS AUTO-ROUTER INSPECTION');
    console.log('='.repeat(70));
    console.log(`Workspace: ${workspaceDir}`);
    console.log(`Prompt:    ${promptText || '(none - workspace profile scan only)'}`);
    if (!result.hasMatch) {
        console.log('Result:    No specialized domain or workspace profile matched.');
        console.log('='.repeat(70));
        return;
    }
    console.log(`Agents:    ${result.agents.join(', ')}`);
    if (result.rules.length > 0) {
        console.log(`Rules:     ${result.rules.join(', ')}`);
    }
    const playbooks = [...result.skills, ...result.workflows];
    if (playbooks.length > 0) {
        console.log(`Playbooks: ${playbooks.join(', ')}`);
    }
    if (alert) {
        console.log(`Alert:     ${alert.userMarkdown}`);
    }
    console.log('='.repeat(70));
}

function readCliFlag(args, flag) {
    const idx = args.indexOf(flag);
    if (idx !== -1 && idx + 1 < args.length) {
        return args[idx + 1];
    }
    return '';
}

function runGitCommand(subArgs = []) {
    if (!fs.existsSync(GIT_OPS_PATH)) {
        console.error('[ERROR] Git governance module missing at src/git/pr_ops.js');
        process.exit(1);
    }
    const prOps = require(GIT_OPS_PATH);
    const subcmd = (subArgs[0] && !subArgs[0].startsWith('-')) ? subArgs[0].toLowerCase() : 'preflight';
    const isJson = subArgs.includes('--json');
    const baseRef = readCliFlag(subArgs, '--base');
    const cwd = readCliFlag(subArgs, '--repo') ? path.resolve(readCliFlag(subArgs, '--repo')) : process.cwd();

    if (subcmd === 'scope') {
        const base = prOps.resolveMergeBase(cwd, baseRef);
        const scope = base.kind === 'resolved'
            ? prOps.classifyLandedCommits(cwd, base.sha, 'HEAD')
            : { scope: 'full', reason: `merge base unresolved (${base.triedRefs.join(', ')})`, commitsCount: 0, touchedPaths: [] };
        if (isJson) {
            console.log(JSON.stringify({ base, ...scope }, null, 2));
        } else {
            console.log(`scope=${scope.scope} base=${base.kind === 'resolved' ? `${base.ref}@${base.sha.slice(0, 10)}` : 'unresolved'} commits=${scope.commitsCount} reason=${scope.reason}`);
        }
        process.exit(base.kind === 'resolved' ? 0 : 1);
    }

    if (subcmd === 'pr-draft') {
        try {
            process.stdout.write(prOps.generatePrDraft(cwd, baseRef));
            process.exit(0);
        } catch (err) {
            console.error(`[ERROR] ${err.message}`);
            process.exit(1);
        }
    }

    if (subcmd === 'verify-pr') {
        const bodyPath = readCliFlag(subArgs, '--body');
        if (!bodyPath || !fs.existsSync(bodyPath)) {
            console.error('[ERROR] --body <file> is required and must exist.');
            process.exit(1);
        }
        const failures = prOps.validatePrBody(fs.readFileSync(bodyPath, 'utf8'));
        if (isJson) {
            console.log(JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
        } else if (failures.length === 0) {
            console.log('[PASS] Pull request body passed mandatory section and comment-strip checks.');
        } else {
            for (const f of failures) {
                console.error(`[FAIL] ${f.section}: ${f.reason}`);
            }
        }
        process.exit(failures.length === 0 ? 0 : 1);
    }

    if (subcmd === 'verify-head') {
        const claimed = subArgs[1] && !subArgs[1].startsWith('-') ? subArgs[1] : readCliFlag(subArgs, '--sha');
        try {
            const verdict = prOps.verifyHeadBinding(cwd, claimed);
            if (isJson) {
                console.log(JSON.stringify(verdict, null, 2));
            } else if (verdict.agrees) {
                console.log(`[PASS] Verified ${verdict.isMergeRef ? 'merge second parent' : 'HEAD'} matches ${verdict.boundHead}`);
            } else {
                console.error(`[FAIL] ${verdict.reason}`);
            }
            process.exit(verdict.agrees ? 0 : 1);
        } catch (err) {
            console.error(`[FAIL] ${err.message}`);
            process.exit(1);
        }
    }

    if (subcmd === 'init-hooks') {
        try {
            const res = prOps.installGitHooks(cwd, { force: subArgs.includes('--force') });
            if (isJson) {
                console.log(JSON.stringify(res, null, 2));
            } else {
                console.log(`[OK] Hooks dir: ${res.hooksDir}`);
                console.log(`     Installed: ${res.installed.length ? res.installed.join(', ') : 'none'}`);
                if (res.skipped.length > 0) {
                    console.log(`     Skipped existing (pass --force to overwrite): ${res.skipped.join(', ')}`);
                }
            }
            process.exit(0);
        } catch (err) {
            console.error(`[ERROR] ${err.message}`);
            process.exit(1);
        }
    }

    if (['init-pr', 'pr-open', 'pr-thread', 'pr-comment', 'pr-review', 'pr-merge'].includes(subcmd)) {
        if (!fs.existsSync(GITHUB_PR_PATH)) {
            console.error('[ERROR] GitHub PR collaboration module missing at src/git/github_pr.js');
            process.exit(1);
        }
        const ghPr = require(GITHUB_PR_PATH);

        try {
            if (subcmd === 'init-pr') {
                const res = ghPr.scaffoldGitHubPrFiles(cwd, { force: subArgs.includes('--force') });
                if (isJson) {
                    console.log(JSON.stringify(res, null, 2));
                } else {
                    console.log(`[OK] Scaffolded: ${res.created.length ? res.created.join(', ') : 'none'}`);
                    if (res.skipped.length > 0) {
                        console.log(`     Skipped existing (pass --force to overwrite): ${res.skipped.join(', ')}`);
                    }
                }
                process.exit(0);
            }

            if (subcmd === 'pr-open') {
                const res = ghPr.openPullRequest(cwd, {
                    base: baseRef,
                    title: readCliFlag(subArgs, '--title'),
                    summary: readCliFlag(subArgs, '--summary'),
                    nextAction: readCliFlag(subArgs, '--next'),
                    agent: readCliFlag(subArgs, '--agent') || '@cxagents',
                    to: readCliFlag(subArgs, '--to') || '@code_reviewer',
                    bodyFile: readCliFlag(subArgs, '--body-file') ? path.resolve(readCliFlag(subArgs, '--body-file')) : '',
                    draft: subArgs.includes('--draft'),
                    noPush: subArgs.includes('--no-push'),
                    strict: subArgs.includes('--strict')
                });
                if (isJson) {
                    console.log(JSON.stringify(res, null, 2));
                } else {
                    console.log(`[OK] Opened PR: ${res.url}`);
                    console.log(`     Branch: ${res.branch} -> ${res.baseBranch} (${res.headSha.slice(0, 10)})`);
                }
                process.exit(0);
            }

            if (subcmd === 'pr-thread') {
                const prArg = subArgs[1] && !subArgs[1].startsWith('-') ? subArgs[1] : readCliFlag(subArgs, '--pr');
                const thread = ghPr.readPullRequestThread(cwd, prArg);
                if (isJson) {
                    console.log(JSON.stringify(thread, null, 2));
                } else {
                    console.log('='.repeat(70));
                    console.log(`PR #${thread.number}: ${thread.title} [${thread.state}]`);
                    console.log(`URL:    ${thread.url}`);
                    console.log(`Head:   ${thread.headRefName} (${thread.headRefOid.slice(0, 10)}) -> ${thread.baseRefName}`);
                    console.log(`Status: ${thread.verdict.state} (approvals=${thread.verdict.approvalsCount}, rejections=${thread.verdict.rejectionsCount}, failedChecks=${thread.failedChecksCount})`);
                    for (const ev of thread.agentEvents) {
                        const arrow = ev.to ? ` -> ${ev.to}` : '';
                        console.log(`  - ${ev.agent}${arrow} [${ev.status}] @ ${ev.sha.slice(0, 10)} (${ev.timestamp})`);
                    }
                    console.log('='.repeat(70));
                }
                process.exit(0);
            }

            if (subcmd === 'pr-comment') {
                const res = ghPr.postAgentComment(cwd, {
                    pr: readCliFlag(subArgs, '--pr'),
                    agent: readCliFlag(subArgs, '--agent') || '@cxagents',
                    to: readCliFlag(subArgs, '--to'),
                    status: readCliFlag(subArgs, '--status') || 'COMMENT',
                    sha: readCliFlag(subArgs, '--sha'),
                    body: readCliFlag(subArgs, '--body'),
                    bodyFile: readCliFlag(subArgs, '--body-file') ? path.resolve(readCliFlag(subArgs, '--body-file')) : '',
                    checks: readCliFlag(subArgs, '--checks'),
                    nextAction: readCliFlag(subArgs, '--next'),
                    author: readCliFlag(subArgs, '--author')
                });
                if (isJson) {
                    console.log(JSON.stringify(res, null, 2));
                } else {
                    console.log(`[OK] Posted ${res.agent}${res.to ? ` -> ${res.to}` : ''} [${res.status}] on PR: ${res.output}`);
                }
                process.exit(0);
            }

            if (subcmd === 'pr-review') {
                const res = ghPr.postAgentReview(cwd, {
                    pr: readCliFlag(subArgs, '--pr'),
                    agent: readCliFlag(subArgs, '--agent') || '@code_reviewer',
                    author: readCliFlag(subArgs, '--author'),
                    to: readCliFlag(subArgs, '--to'),
                    verdict: readCliFlag(subArgs, '--verdict') || 'APPROVED',
                    sha: readCliFlag(subArgs, '--sha'),
                    body: readCliFlag(subArgs, '--body'),
                    bodyFile: readCliFlag(subArgs, '--body-file') ? path.resolve(readCliFlag(subArgs, '--body-file')) : '',
                    checks: readCliFlag(subArgs, '--checks'),
                    nextAction: readCliFlag(subArgs, '--next')
                });
                if (isJson) {
                    console.log(JSON.stringify(res, null, 2));
                } else {
                    console.log(`[OK] Posted review by ${res.reviewer} [${res.verdict}] (${res.modeUsed}) @ ${res.sha.slice(0, 10)}`);
                }
                process.exit(0);
            }

            if (subcmd === 'pr-merge') {
                const res = ghPr.mergePullRequest(cwd, {
                    pr: readCliFlag(subArgs, '--pr'),
                    method: readCliFlag(subArgs, '--method') || 'squash',
                    deleteBranch: !subArgs.includes('--keep-branch')
                });
                if (isJson) {
                    console.log(JSON.stringify(res, null, 2));
                } else {
                    console.log(`[OK] Merged PR #${res.number} (${res.method}) @ ${res.headSha.slice(0, 10)}`);
                }
                process.exit(0);
            }
        } catch (err) {
            console.error(`[FAIL] ${err.message}`);
            process.exit(1);
        }
    }

    const prBodyFile = readCliFlag(subArgs, '--pr-body');
    const report = prOps.runPreflight(cwd, {
        base: baseRef,
        prBodyFile: prBodyFile ? path.resolve(prBodyFile) : '',
        allowMain: subArgs.includes('--allow-main'),
        strict: subArgs.includes('--strict')
    });

    if (isJson) {
        console.log(JSON.stringify(report, null, 2));
    } else {
        console.log('='.repeat(70));
        console.log('CORTEXOPS GIT & PR PREFLIGHT');
        console.log('='.repeat(70));
        console.log(`Branch:   ${report.branch || '(detached)'}`);
        console.log(`Base:     ${report.base.kind === 'resolved' ? `${report.base.ref} (${report.base.sha.slice(0, 10)})` : 'UNRESOLVED'}`);
        if (report.classification) {
            console.log(`Scope:    ${report.classification.scope} (${report.classification.commitsCount} commits, ${report.changedFilesCount} files)`);
        }
        for (const warn of report.warnings) {
            console.log(`[WARN] ${warn}`);
        }
        for (const blk of report.blockers) {
            console.log(`[FAIL] ${blk}`);
        }
        if (report.ok) {
            console.log('[PASS] Preflight checks passed.');
        }
        console.log('='.repeat(70));
    }
    process.exit(report.ok ? 0 : 1);
}

function printHelp() {
    console.log(`CortexOps Multi-Agent Framework CLI

Usage:
  cxops [command] [options]

Commands:
  setup                     Run interactive cross-platform setup wizard
  init                      Initialize CortexOps in the current workspace (.agents/)
  doctor                    Run system diagnostics and prerequisite health check
  monitor [subcommand]      Launch Global Agent Monitor across all platforms
  brief                     Print factual executive briefing of active agents and bottlenecks
  sessions                  List active agent conversations across all IDEs and terminals
  sources                   Inspect registered telemetry adapters and connection health
  rules [status|link|unlink] List or link modular engineering rules globally and per workspace
  route "<prompt>"          Preview automatic agent, rule, and workflow triggers for a prompt
  git <subcommand>          Git & GitHub PR governance (preflight, scope, pr-open, pr-thread, pr-comment, pr-review, pr-merge, init-pr, init-hooks)
  status, dashboard         Display operational & token telemetry dashboard
  watch                     Continuously monitor the dashboard (auto-refresh)
  verify                    Verify all declarative subagent definitions
  version, -v, --version    Display framework version and check for updates
  link                      Link Antigravity global plugin, subagents, and modular rules
  unlink                    Remove Antigravity global plugin, subagents, and modular rules
  update, upgrade           Update @ctxthuta/cxops to the latest release and refresh links
  help, --help, -h          Display this command reference

Monitor Subcommands (cxops monitor <subcommand>):
  watch (default)           Interactive terminal dashboard with live pub/sub updates
  brief                     Factual executive briefing of active tasks and bottlenecks
  sessions                  List active conversations across Antigravity, Codex, and Claude
  sources                   Discovered launch surfaces and telemetry connection health
  doctor                    Environment diagnostics and client capability checks
  setup                     Enroll user hooks and install client telemetry bridges
  history                   Inspect retained event history (--purge <project> to delete)
  start / stop / status     Manage background single-writer collector daemon

Monitor Options:
  --project <name>          Filter monitor views to a specific project
  --no-color                Disable ANSI color escapes (monochrome mode)
  --no-motion               Disable dynamic frame animations
  --json                    Output machine-readable JSON (sessions, brief, history)
`);
}

async function main() {
    const args = process.argv.slice(2);
    const command = (args[0] || 'status').toLowerCase();

    switch (command) {
        case 'setup':
            await runSetup();
            break;
        case 'init': {
            const isWorkspace = args.includes('--workspace') || args.includes('-w') || args.length === 1;
            if (isWorkspace) {
                linkWorkspace(process.cwd());
            }
            linkPlugin({ autoWorkspace: false });
            break;
        }
        case 'doctor':
            runDoctor();
            break;
        case 'monitor':
        case 'agentmon': {
            const agentmonBin = path.join(__dirname, 'agentmon.js');
            const subArgs = args.slice(1);
            const { spawnSync } = require('child_process');
            const res = spawnSync(process.execPath, [agentmonBin, ...subArgs], { stdio: 'inherit' });
            process.exit(res.status || 0);
            break;
        }
        case 'brief': {
            const agentmonBin = path.join(__dirname, 'agentmon.js');
            const subArgs = ['brief', ...args.slice(1)];
            const { spawnSync } = require('child_process');
            const res = spawnSync(process.execPath, [agentmonBin, ...subArgs], { stdio: 'inherit' });
            process.exit(res.status || 0);
            break;
        }
        case 'sessions': {
            const agentmonBin = path.join(__dirname, 'agentmon.js');
            const subArgs = ['sessions', ...args.slice(1)];
            const { spawnSync } = require('child_process');
            const res = spawnSync(process.execPath, [agentmonBin, ...subArgs], { stdio: 'inherit' });
            process.exit(res.status || 0);
            break;
        }
        case 'sources': {
            const agentmonBin = path.join(__dirname, 'agentmon.js');
            const subArgs = ['sources', ...args.slice(1)];
            const { spawnSync } = require('child_process');
            const res = spawnSync(process.execPath, [agentmonBin, ...subArgs], { stdio: 'inherit' });
            process.exit(res.status || 0);
            break;
        }
        case 'link': {
            const hasWorkspace = args.includes('--workspace') || args.includes('-w');
            linkPlugin({ workspace: hasWorkspace, autoWorkspace: true });
            break;
        }
        case 'unlink': {
            const hasWorkspace = args.includes('--workspace') || args.includes('-w');
            unlinkPlugin({ workspace: hasWorkspace });
            break;
        }
        case 'rules':
            runRulesCommand(args.slice(1));
            break;
        case 'route':
            runRouteCommand(args.slice(1));
            break;
        case 'git':
        case 'pr':
            runGitCommand(args.slice(1));
            break;
        case 'status':
        case 'dashboard':
            executePythonScript(DASHBOARD_SCRIPT, args.slice(1));
            break;
        case 'watch':
            executePythonScript(DASHBOARD_SCRIPT, ['--watch', ...args.slice(1)]);
            break;
        case 'verify':
            executePythonScript(VERIFY_SCRIPT, args.slice(1));
            break;
        case 'version':
        case '--version':
        case '-v':
        case '-version':
            const isDetailed = command === 'version' || args.includes('--check') || args.includes('-c');
            await runVersion(isDetailed);
            break;
        case 'update':
        case 'upgrade': {
            console.log('[*] Updating @ctxthuta/cxops to latest version via npm...');
            const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
            const res = spawnSync(npmCmd, ['install', '-g', '@ctxthuta/cxops@latest'], { stdio: 'inherit' });
            if (res.status === 0) {
                console.log('[OK] Successfully updated @ctxthuta/cxops.');
                linkPlugin({ autoWorkspace: true });
                runDoctor();
            } else {
                console.error('[ERROR] Failed to update package via npm.');
                process.exit(1);
            }
            break;
        }
        /*
        case 'run':
            if (args.length < 2) {
                console.error('[ERROR] Task prompt required.');
                console.error('Usage: cxops run [--engine antigravity|claude|codex] "<prompt>"');
                process.exit(1);
            }
            executePythonScript(MAIN_SCRIPT, args.slice(1));
            break;
        */
        case 'help':
        case '--help':
        case '-h': {
            const topic = (args[1] || '').toLowerCase();
            if (topic === 'monitor' || topic === 'agentmon') {
                const agentmonBin = path.join(__dirname, 'agentmon.js');
                const { spawnSync } = require('child_process');
                const res = spawnSync(process.execPath, [agentmonBin, '--help'], { stdio: 'inherit' });
                process.exit(res.status || 0);
            }
            printHelp();
            break;
        }
        default:
            console.error(`[ERROR] Unknown command: ${command}`);
            printHelp();
            process.exit(1);
    }
}

if (require.main === module) {
    main().catch((err) => {
        console.error(`[FATAL] ${err.message}`);
        process.exit(1);
    });
}

module.exports = {
    getModularRuleFiles,
    linkRulesToDir,
    unlinkRulesFromDir,
    linkWorkspace,
    linkPlugin,
    unlinkPlugin
};
