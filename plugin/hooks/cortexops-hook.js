'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MAX_CACHED_CONVERSATIONS = 50;

function emitAndExit(payload) {
    process.stdout.write(JSON.stringify(payload) + '\n');
    process.exit(0);
}

function loadRouter() {
    const candidates = [
        path.join(__dirname, 'router.js'),
        path.resolve(__dirname, '..', '..', 'src', 'hooks', 'router.js')
    ];
    try {
        const realDir = fs.realpathSync(__dirname);
        candidates.push(path.join(realDir, 'router.js'));
        candidates.push(path.resolve(realDir, '..', '..', 'src', 'hooks', 'router.js'));
    } catch (_) {
        // Realpath resolution failure falls back to standard relative candidate.
    }

    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                return require(candidate);
            }
        } catch (_) {
            // Try next candidate path if load fails.
        }
    }
    return null;
}

function collectWorkspaceDirs(payload) {
    const dirs = [];
    if (Array.isArray(payload.workspacePaths)) {
        dirs.push(...payload.workspacePaths);
    }
    if (typeof payload.cwd === 'string' && payload.cwd.trim()) {
        dirs.push(payload.cwd);
    }
    return dirs;
}

function resolveStateFilePath(artifactDirectoryPath) {
    if (typeof artifactDirectoryPath === 'string' && artifactDirectoryPath.trim()) {
        const scratchDir = path.join(artifactDirectoryPath, 'scratch');
        try {
            fs.mkdirSync(scratchDir, { recursive: true, mode: 0o700 });
            return path.join(scratchDir, '.cortexops_hook_state.json');
        } catch (_) {
            // Fallback to user-private cache directory when scratch creation is disallowed.
        }
    }
    const userCacheDir = path.join(os.homedir(), '.cortexops', 'cache');
    try {
        fs.mkdirSync(userCacheDir, { recursive: true, mode: 0o700 });
        return path.join(userCacheDir, '.cortexops_hook_state.json');
    } catch (_) {
        const uid = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
        const scopedTmp = path.join(os.tmpdir(), `cortexops-hook-${uid}`);
        fs.mkdirSync(scopedTmp, { recursive: true, mode: 0o700 });
        return path.join(scopedTmp, '.cortexops_hook_state.json');
    }
}

function readHookState(stateFile) {
    try {
        if (!fs.existsSync(stateFile)) {
            return { conversations: {} };
        }
        const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.conversations && typeof parsed.conversations === 'object') {
            return parsed;
        }
    } catch (_) {
        // Corrupt or unreadable cache resets cleanly.
    }
    return { conversations: {} };
}

function writeHookState(stateFile, state) {
    const suffix = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
    const tempFile = `${stateFile}.${suffix}.tmp`;
    try {
        const entries = Object.entries(state.conversations || {});
        if (entries.length > MAX_CACHED_CONVERSATIONS) {
            entries.sort((a, b) => ((a[1] && a[1].updatedAt) || 0) - ((b[1] && b[1].updatedAt) || 0));
            const trimmed = entries.slice(entries.length - MAX_CACHED_CONVERSATIONS);
            state.conversations = Object.fromEntries(trimmed);
        }
        fs.writeFileSync(tempFile, JSON.stringify(state), { encoding: 'utf8', flag: 'wx', mode: 0o600 });
        fs.renameSync(tempFile, stateFile);
    } catch (_) {
        try {
            if (fs.existsSync(tempFile)) {
                fs.unlinkSync(tempFile);
            }
        } catch (_) {
            // Ignore temp cleanup failure on read-only paths.
        }
    }
}

function getAnnouncedProfiles(state, conversationId) {
    if (!conversationId) {
        return new Set();
    }
    const record = state.conversations[conversationId];
    if (!record || !Array.isArray(record.announcedProfiles)) {
        return new Set();
    }
    return new Set(record.announcedProfiles);
}

function recordAnnouncedProfiles(stateFile, state, conversationId, profileIds) {
    if (!conversationId || profileIds.length === 0) {
        return;
    }
    const existing = getAnnouncedProfiles(state, conversationId);
    let changed = false;
    for (const id of profileIds) {
        if (!existing.has(id)) {
            existing.add(id);
            changed = true;
        }
    }
    if (!changed) {
        return;
    }
    state.conversations[conversationId] = {
        announcedProfiles: Array.from(existing),
        updatedAt: Date.now()
    };
    writeHookState(stateFile, state);
}

function buildInjectStep(alert) {
    return {
        systemMessage: {
            systemMessage: alert.systemMessage,
            metadata: {
                user_markdown: alert.userMarkdown
            }
        }
    };
}

function handleSessionStart(payload, router) {
    const dirs = collectWorkspaceDirs(payload);
    const profiles = router.detectWorkspaceProfiles(dirs);
    if (!Array.isArray(profiles) || profiles.length === 0) {
        emitAndExit({});
    }

    const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : '';
    const stateFile = resolveStateFilePath(payload.artifactDirectoryPath);
    const state = readHookState(stateFile);
    recordAnnouncedProfiles(stateFile, state, conversationId, profiles.map((p) => p.id));

    const summary = router.summarizeRoutes(profiles, profiles);
    const alert = router.buildAlertMessage(summary, { mode: 'session' });
    if (!alert) {
        emitAndExit({});
    }

    emitAndExit({
        injectSteps: [buildInjectStep(alert)]
    });
}

function handlePreInvocation(payload, router) {
    const rawInv = payload.invocationNum;
    const invocationNum = rawInv === undefined || rawInv === null
        ? 0
        : (typeof rawInv === 'number'
            ? rawInv
            : (typeof rawInv === 'string' && rawInv.trim() !== '' ? Number(rawInv) : NaN));
    if (!Number.isFinite(invocationNum) || invocationNum !== 0) {
        emitAndExit({});
    }

    const dirs = collectWorkspaceDirs(payload);
    const promptText = typeof payload.lastUserInput === 'string' ? payload.lastUserInput : '';
    const routeResult = router.routePrompt(promptText, dirs);
    if (!routeResult || !routeResult.hasMatch) {
        emitAndExit({});
    }

    const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : '';
    const stateFile = resolveStateFilePath(payload.artifactDirectoryPath);
    const state = readHookState(stateFile);
    const announced = getAnnouncedProfiles(state, conversationId);

    const activeRoutes = routeResult.routes.filter((route) => {
        if (route.source === 'prompt' || route.source === 'both') {
            return true;
        }
        return !announced.has(route.id);
    });

    if (activeRoutes.length === 0) {
        emitAndExit({});
    }

    const newlyAnnouncedWorkspaceIds = activeRoutes
        .filter((route) => route.source === 'workspace' || route.source === 'both')
        .map((route) => route.id);
    recordAnnouncedProfiles(stateFile, state, conversationId, newlyAnnouncedWorkspaceIds);

    const filteredSummary = router.summarizeRoutes(activeRoutes, routeResult.workspaceProfiles);
    const alert = router.buildAlertMessage(filteredSummary, { mode: 'prompt' });
    if (!alert) {
        emitAndExit({});
    }

    emitAndExit({
        injectSteps: [buildInjectStep(alert)],
        terminationBehavior: ''
    });
}

function main() {
    let rawStdin = '';
    try {
        rawStdin = fs.readFileSync(0, 'utf8');
    } catch (_) {
        emitAndExit({});
    }

    let payload = {};
    try {
        payload = rawStdin.trim() ? JSON.parse(rawStdin) : {};
    } catch (_) {
        emitAndExit({});
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        emitAndExit({});
    }

    const router = loadRouter();
    if (!router) {
        emitAndExit({});
    }

    const eventName = typeof payload.hookEventName === 'string' ? payload.hookEventName : '';
    if (eventName === 'SessionStart') {
        handleSessionStart(payload, router);
        return;
    }
    if (eventName === 'PreInvocation') {
        handlePreInvocation(payload, router);
        return;
    }

    emitAndExit({});
}

try {
    main();
} catch (_) {
    emitAndExit({});
}
