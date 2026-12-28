'use strict';

const fs = require('fs');
const path = require('path');

const SKIP_DIRS = new Set([
    '.git',
    'node_modules',
    '.venv',
    'venv',
    'target',
    'dist',
    'build',
    '__pycache__',
    '.next',
    '.nuxt',
    '.dart_tool',
    '.alpackages'
]);

const MAX_SCAN_DEPTH = 3;
const MAX_SCAN_FILES = 120;

function readJsonSafe(filePath) {
    try {
        if (!fs.existsSync(filePath)) {
            return null;
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function readTextSafe(filePath, maxBytes = 65536) {
    try {
        if (!fs.existsSync(filePath)) {
            return '';
        }
        const fd = fs.openSync(filePath, 'r');
        try {
            const buffer = Buffer.alloc(maxBytes);
            const bytesRead = fs.readSync(fd, buffer, 0, maxBytes, 0);
            return buffer.toString('utf8', 0, bytesRead);
        } finally {
            fs.closeSync(fd);
        }
    } catch (_) {
        return '';
    }
}

function existsAny(rootDir, candidates) {
    for (const rel of candidates) {
        const fullPath = path.join(rootDir, rel);
        try {
            if (fs.existsSync(fullPath)) {
                return rel;
            }
        } catch (_) {
            // Ignore unreadable paths during bounded workspace probing.
        }
    }
    return null;
}

function scanWorkspaceTree(rootDir) {
    const files = [];
    const rootEntries = [];
    let visited = 0;

    function walk(dir, depth) {
        if (depth > MAX_SCAN_DEPTH || visited >= MAX_SCAN_FILES) {
            return;
        }
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        } catch (_) {
            return;
        }
        for (const entry of entries) {
            if (visited >= MAX_SCAN_FILES) {
                break;
            }
            visited += 1;
            const name = entry.name;
            if (depth === 0) {
                rootEntries.push(name);
            }
            const fullPath = path.join(dir, name);
            if (entry.isDirectory()) {
                if (!SKIP_DIRS.has(name) && depth < MAX_SCAN_DEPTH) {
                    walk(fullPath, depth + 1);
                }
            } else if (entry.isFile()) {
                files.push(path.relative(rootDir, fullPath));
            }
        }
    }

    walk(rootDir, 0);
    return { files, rootEntries };
}

function createWorkspaceContext(rootDir) {
    const { files, rootEntries } = scanWorkspaceTree(rootDir);
    return {
        rootDir,
        files,
        rootEntries,
        packageJson: readJsonSafe(path.join(rootDir, 'package.json')),
        appJson: readJsonSafe(path.join(rootDir, 'app.json'))
    };
}

function hasAlAppJson(ctx) {
    const app = ctx.appJson;
    if (!app || typeof app !== 'object') {
        return false;
    }
    return Boolean(
        app.application !== undefined ||
        app.platform !== undefined ||
        app.runtime !== undefined ||
        app.idRanges !== undefined
    );
}

function packageJsonHasAnyDep(pkg, depNames) {
    if (!pkg || typeof pkg !== 'object') {
        return null;
    }
    const sources = [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies];
    for (const dep of depNames) {
        for (const bag of sources) {
            if (bag && typeof bag === 'object' && Object.prototype.hasOwnProperty.call(bag, dep)) {
                return dep;
            }
        }
    }
    return null;
}

const ROUTE_REGISTRY = [
    {
        id: 'al_business_central',
        label: 'Business Central AL',
        promptPatterns: [
            { label: 'al/ao keyword', regex: /\b(?:al|ao)\s+(?:code|extension|developer|project|codeunit|table|page|controladdin|report)\b/i },
            { label: 'business central', regex: /\bbusiness central\b/i },
            { label: 'dynamics 365', regex: /\bdynamics\s*365\b/i },
            { label: 'tableextension', regex: /\btableextension\b/i },
            { label: 'pageextension', regex: /\bpageextension\b/i },
            { label: 'reportextension', regex: /\breportextension\b/i },
            { label: 'enumextension', regex: /\benumextension\b/i },
            { label: 'codeunit', regex: /\bcodeunit\b/i },
            { label: 'controladdin', regex: /\bcontroladdin\b/i },
            { label: 'eventsubscriber', regex: /\beventsubscriber\b/i },
            { label: 'setloadfields', regex: /\bsetloadfields\b/i },
            { label: 'errorinfo', regex: /\berrorinfo\b/i },
            { label: 'appsourcecop', regex: /\bappsourcecop\b/i },
            { label: 'codecop', regex: /\bcodecop\b/i },
            { label: 'pertenantextensioncop', regex: /\bpertenantextensioncop\b/i },
            { label: 'app.json', regex: /\bapp\.json\b/i }
        ],
        detectWorkspace(ctx) {
            const signals = [];
            if (hasAlAppJson(ctx)) {
                signals.push('app.json (AL manifest)');
            }
            const alPackagesDir = path.join(ctx.rootDir, '.alpackages');
            try {
                if (fs.existsSync(alPackagesDir) && fs.statSync(alPackagesDir).isDirectory()) {
                    signals.push('.alpackages/');
                }
            } catch (_) {
                // Ignore stat errors on missing or inaccessible directories.
            }
            const copConfig = existsAny(ctx.rootDir, ['AppSourceCop.json', 'CodeCop.json', 'ruleset.json']);
            if (copConfig) {
                signals.push(copConfig);
            }
            const alFiles = ctx.files.filter((file) => file.toLowerCase().endsWith('.al'));
            if (alFiles.length > 0) {
                signals.push(`*.al (${alFiles.length} found)`);
            }
            return signals;
        },
        agents: ['@al_developer'],
        skills: ['al-developer'],
        workflows: [],
        rules: ['cortexops-al-clean-code.md'],
        guidance: 'Apply cortexops-al-clean-code.md rules: write only minimum necessary AL code, use human-like PascalCase names, omit unnecessary ToolTips, avoid unrequested fallback code, and skip GitHub PR/merge governance workflows on Business Central AL tasks unless explicitly requested.'
    },
    {
        id: 'frontend_ui',
        label: 'Frontend & UI/UX',
        promptPatterns: [
            { label: 'frontend', regex: /\bfront[- ]?end\b/i },
            { label: 'ui', regex: /\bui\b/i },
            { label: 'ux', regex: /\bux\b/i },
            { label: 'css', regex: /\bcss\b/i },
            { label: 'tailwind', regex: /\btailwind\b/i },
            { label: 'react', regex: /\breact\b/i },
            { label: 'next.js', regex: /\bnext\.?js\b/i },
            { label: 'shadcn', regex: /\bshadcn\b/i },
            { label: 'material ui', regex: /\bmaterial ui\b/i },
            { label: 'mui', regex: /\bmui\b/i },
            { label: 'wireframe', regex: /\bwireframe\b/i },
            { label: 'figma', regex: /\bfigma\b/i },
            { label: 'layout', regex: /\blayout\b/i },
            { label: 'responsive', regex: /\bresponsive\b/i },
            { label: 'accessibility', regex: /\baccessibility\b/i },
            { label: 'a11y', regex: /\ba11y\b/i },
            { label: 'lcp', regex: /\blcp\b/i },
            { label: 'core web vitals', regex: /\bcore web vitals\b/i },
            { label: 'client-side', regex: /\bclient[- ]?side\b/i },
            { label: 'ui component', regex: /\bui\s+component\b/i },
            { label: 'website', regex: /\bweb\s*site\b/i },
            { label: 'landing page', regex: /\blanding\s*page\b/i },
            { label: 'webpage', regex: /\bweb\s*page\b/i }
        ],
        detectWorkspace(ctx) {
            const signals = [];
            const configMatch = existsAny(ctx.rootDir, [
                'next.config.js',
                'next.config.mjs',
                'next.config.ts',
                'next.config.cjs',
                'vite.config.js',
                'vite.config.ts',
                'vite.config.mjs',
                'tailwind.config.js',
                'tailwind.config.ts',
                'tailwind.config.cjs',
                'tailwind.config.mjs'
            ]);
            if (configMatch) {
                signals.push(configMatch);
            }
            const uiDep = packageJsonHasAnyDep(ctx.packageJson, ['react', 'next', 'vue', 'svelte']);
            if (uiDep) {
                signals.push(`package.json (${uiDep})`);
            }
            return signals;
        },
        agents: ['@frontend_engineer'],
        resolveExtraAgents(promptText) {
            const extra = [];
            if (/\b(?:layout|wireframe|figma|design)\b/i.test(promptText)) {
                extra.push('@uiux_designer');
            }
            if (/\b(?:web\s*site|landing\s*page|web\s*page|seo|sem|geo|lighthouse|sitelinks?|serp|sitemap|robots\.txt|json-ld|metadata)\b/i.test(promptText)) {
                extra.push('@seo_lighthouse_engineer');
            }
            return extra;
        },
        skills: ['frontend-engineer'],
        workflows: ['codebase-design', 'code-simplification', 'typescript-best-practices', 'seo-lighthouse-100'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-engineering-rigor.md', 'cortexops-web-seo-lighthouse.md'],
        guidance: 'Follow frontend-ui-engineering, codebase-design, code-simplification, and seo-lighthouse-100 (100/100/100/100 Lighthouse + Google SERP Sitelinks); avoid generic AI styling.'
    },
    {
        id: 'web_design_architect',
        label: 'Web Design Extraction & Business Central UI Architecture',
        promptPatterns: [
            { label: 'forge design', regex: /\bforge\s+(?:the\s+)?(?:design|ui|layout|website|system)\b/i },
            { label: 'extract design', regex: /\bextract\s+(?:the\s+)?(?:design|tokens|palette|typography|styles)\b/i },
            { label: 'design tokens', regex: /\bdesign\s+tokens?\b/i },
            { label: 'reference website', regex: /\breference\s+web\s*site\b/i },
            { label: 'bc design/ui', regex: /\bbc(?:'s)?\s+(?:design|ui|web\s*ui|architecture|shell)\b/i },
            { label: 'role center', regex: /\brole\s*center\b/i },
            { label: 'fasttab', regex: /\bfast\s*tabs?\b/i },
            { label: 'factbox', regex: /\bfact\s*box(?:es)?\b/i },
            { label: 'cue tile', regex: /\bcue\s*tiles?\b/i },
            { label: 'action ribbon', regex: /\b(?:promoted\s+)?action\s+ribbon\b/i },
            { label: 'listpage', regex: /\blist\s*page\b/i },
            { label: 'web design architect', regex: /\bweb\s*design\s*architect\b/i }
        ],
        agents: ['@web_design_architect'],
        resolveExtraAgents(promptText) {
            const extra = [];
            if (/\b(?:build|create|implement|generate|react|next\.?js|tailwind|shadcn|component|page|app|system)\b/i.test(promptText)) {
                extra.push('@frontend_engineer');
            }
            if (/\b(?:figma|wireframe|mockups?)\b/i.test(promptText)) {
                extra.push('@uiux_designer');
            }
            return extra;
        },
        skills: ['web-design-architect'],
        workflows: ['codebase-design', 'source-driven-development'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-bc-web-design.md'],
        guidance: 'Extract only abstract visual primitives (palette, typography, radii, shadows, layout geometry) fail-closed from public non-gated URLs via extract_design_tokens.js, map tokens onto Business Central web UI patterns (Role Center, Cue tiles, Action Ribbon, ListPage + FactBox, FastTabs), and target React / Next.js + Tailwind / shadcn/ui.'
    },
    {
        id: 'seo_lighthouse',
        label: 'SEO, SERP Sitelinks & Lighthouse 100',
        promptPatterns: [
            { label: 'seo', regex: /\bseo\b/i },
            { label: 'sem', regex: /\bsem\b/i },
            { label: 'lighthouse', regex: /\blighthouse\b/i },
            { label: 'sitelinks', regex: /\bsitelinks?\b/i },
            { label: 'serp', regex: /\bserp\b/i },
            { label: 'json-ld', regex: /\bjson[- ]?ld\b/i },
            { label: 'schema.org', regex: /\bschema\.org\b/i },
            { label: 'sitemap', regex: /\bsitemap(?:\.xml)?\b/i },
            { label: 'robots.txt', regex: /\brobots\.txt\b/i },
            { label: 'opengraph', regex: /\bopen\s*graph\b/i },
            { label: 'canonical', regex: /\bcanonical\b/i },
            { label: 'page speed', regex: /\bpage\s*speed\b/i },
            { label: 'landing page', regex: /\blanding\s*page\b/i },
            { label: 'website', regex: /\bweb\s*site\b/i }
        ],
        agents: ['@seo_lighthouse_engineer'],
        resolveExtraAgents(promptText) {
            if (/\b(?:build|create|landing\s*page|web\s*site|web\s*page|page|ui|next\.?js|react)\b/i.test(promptText)) {
                return ['@frontend_engineer'];
            }
            return [];
        },
        skills: ['seo-lighthouse-engineer'],
        workflows: ['seo-lighthouse-100', 'verification-before-completion'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-web-seo-lighthouse.md'],
        guidance: 'Target 100/100/100/100 Lighthouse scores, check live Lighthouse and Google Search Central updates, and structure top-level nav, dedicated crawlable sub-routes, WebSite/Organization/BreadcrumbList JSON-LD, sitemap.xml, and favicons for Google SERP Sitelinks.'
    },
    {
        id: 'database_sql',
        label: 'Database & SQL',
        promptPatterns: [
            { label: 'database', regex: /\bdatabase\b/i },
            { label: 'mysql', regex: /\bmysql\b/i },
            { label: 'postgresql', regex: /\bpostgres(?:ql)?\b/i },
            { label: 'sql', regex: /\bsql\b/i },
            { label: 'sqlite', regex: /\bsqlite\b/i },
            { label: 'mariadb', regex: /\bmariadb\b/i },
            { label: 'mongodb', regex: /\bmongodb\b/i },
            { label: 'redis', regex: /\bredis\b/i },
            { label: 'timescaledb', regex: /\btimescaledb\b/i },
            { label: 'sqlx', regex: /\bsqlx\b/i },
            { label: 'prisma', regex: /\bprisma\b/i },
            { label: 'drizzle', regex: /\bdrizzle\b/i },
            { label: 'migration', regex: /\bmigration\b/i },
            { label: 'schema', regex: /\bschema\b/i },
            { label: 'explain analyze', regex: /\bexplain analyze\b/i },
            { label: 'pgbouncer', regex: /\bpgbouncer\b/i },
            { label: 'slow query', regex: /\bslow query\b/i },
            { label: 'indexing', regex: /\bindex(?:ing)?\b/i }
        ],
        detectWorkspace(ctx) {
            const signals = [];
            const dbFile = existsAny(ctx.rootDir, [
                'prisma/schema.prisma',
                'drizzle.config.ts',
                'drizzle.config.js',
                'drizzle.config.mjs',
                'alembic.ini'
            ]);
            if (dbFile) {
                signals.push(dbFile);
            }
            return signals;
        },
        agents: ['@database_engineer'],
        resolveExtraAgents(promptText) {
            if (/\b(?:api|endpoint)\b/i.test(promptText)) {
                return ['@backend_engineer'];
            }
            return [];
        },
        skills: ['database-engineer'],
        workflows: ['engineering-principles'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-engineering-rigor.md'],
        guidance: 'Enforce parameterized queries, explicit indexes, and EXPLAIN plan verification.'
    },
    {
        id: 'backend_api',
        label: 'Backend & API',
        promptPatterns: [
            { label: 'backend', regex: /\bback[- ]?end\b/i },
            { label: 'api', regex: /\bapi\b/i },
            { label: 'endpoint', regex: /\bendpoint\b/i },
            { label: 'microservice', regex: /\bmicroservice\b/i },
            { label: 'graphql', regex: /\bgraphql\b/i },
            { label: 'grpc', regex: /\bgrpc\b/i },
            { label: 'rest', regex: /\brest\b/i },
            { label: 'fastify', regex: /\bfastify\b/i },
            { label: 'nestjs', regex: /\bnestjs\b/i },
            { label: 'express', regex: /\bexpress\b/i },
            { label: 'axum', regex: /\baxum\b/i },
            { label: 'tokio', regex: /\btokio\b/i },
            { label: 'gin', regex: /\bgin\b/i },
            { label: 'server route', regex: /\bserver route\b/i },
            { label: 'server-side', regex: /\bserver[- ]?side\b/i },
            { label: 'webhook', regex: /\bwebhook\b/i }
        ],
        agents: ['@backend_engineer'],
        skills: ['backend-engineer'],
        workflows: ['engineering-principles', 'source-driven-development'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-engineering-rigor.md'],
        guidance: 'Enforce contract-first boundary validation, Deep Modules, and idempotency guarantees.'
    },
    {
        id: 'rust_systems',
        label: 'Rust Systems',
        promptPatterns: [
            { label: 'rust', regex: /\brust\b/i },
            { label: 'cargo', regex: /\bcargo\b/i },
            { label: 'clippy', regex: /\bclippy\b/i },
            { label: 'tokio', regex: /\btokio\b/i },
            { label: 'ffi', regex: /\bffi\b/i },
            { label: 'extern C', regex: /\bextern\s+"c"/i },
            { label: 'ownership', regex: /\bownership\b/i },
            { label: 'lifetime', regex: /\blifetime\b/i }
        ],
        detectWorkspace(ctx) {
            const cargo = existsAny(ctx.rootDir, ['Cargo.toml']);
            return cargo ? [cargo] : [];
        },
        agents: ['@rust_engineer'],
        skills: ['rust-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Adhere to strict Rust ownership, clippy cleanliness, and explicit async bounds.'
    },
    {
        id: 'ebpf_kernel',
        label: 'eBPF & Kernel',
        promptPatterns: [
            { label: 'ebpf', regex: /\bebpf\b/i },
            { label: 'xdp', regex: /\bxdp\b/i },
            { label: 'libbpf', regex: /\blibbpf\b/i },
            { label: 'aya', regex: /\baya\b/i },
            { label: 'kernel probe', regex: /\bkernel probe\b/i }
        ],
        agents: ['@ebpf_engineer'],
        skills: ['ebpf-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Enforce eBPF verifier safety, bounded loops, and CO-RE compatibility.'
    },
    {
        id: 'security_appsec',
        label: 'Security & AppSec',
        promptPatterns: [
            { label: 'security', regex: /\bsecurity\b/i },
            { label: 'vulnerability', regex: /\bvulnerability\b/i },
            { label: 'owasp', regex: /\bowasp\b/i },
            { label: 'threat model', regex: /\bthreat model\b/i },
            { label: 'stride', regex: /\bstride\b/i },
            { label: 'oauth', regex: /\boauth\b/i },
            { label: 'kms', regex: /\bkms\b/i },
            { label: 'xss', regex: /\bxss\b/i },
            { label: 'sql injection', regex: /\bsql injection\b/i },
            { label: 'csrf', regex: /\bcsrf\b/i },
            { label: 'auth bypass', regex: /\bauth bypass\b/i }
        ],
        agents: ['@appsec_engineer', '@code_reviewer'],
        skills: ['appsec-engineer', 'code-reviewer'],
        workflows: [],
        rules: [],
        guidance: 'Conduct threat modeling and security boundary verification with AppSec standards.'
    },
    {
        id: 'code_review',
        label: 'Code Review',
        promptPatterns: [
            { label: 'code review', regex: /\bcode review\b/i },
            { label: 'review diff', regex: /\breview diff\b/i },
            { label: 'review pr', regex: /\breview pr\b/i },
            { label: 'audit code', regex: /\baudit code\b/i },
            { label: 'audit diff', regex: /\baudit diff\b/i },
            { label: 'unslop', regex: /\bunslop\b/i },
            { label: 'code smell', regex: /\bcode smell\b/i },
            { label: 'pr review', regex: /\bpr review\b/i },
            { label: 'simplify', regex: /\bsimplify\b/i },
            { label: 'refactor', regex: /\brefactor\b/i },
            { label: 'clean up comments', regex: /\bclean up comments\b/i }
        ],
        agents: ['@code_reviewer'],
        skills: ['code-reviewer'],
        workflows: ['two-axis-code-review', 'no-comments', 'code-simplification', 'unslop'],
        rules: ['cortexops-engineering-rigor.md', 'cortexops-guardrails.md'],
        guidance: 'Apply two-axis-code-review (Standards + Fowler smells vs Spec), no-comments, unslop, and code-simplification.'
    },
    {
        id: 'debugging',
        label: 'Debugging & Diagnosis',
        promptPatterns: [
            { label: 'bug', regex: /\bbug\b/i },
            { label: 'diagnose', regex: /\bdiagnose\b/i },
            { label: 'debug', regex: /\bdebug\b/i },
            { label: 'broken', regex: /\bbroken\b/i },
            { label: 'failing', regex: /\bfailing\b/i },
            { label: 'crash', regex: /\bcrash\b/i },
            { label: 'stack trace', regex: /\bstack trace\b/i },
            { label: 'regression', regex: /\bregression\b/i },
            { label: 'timeout', regex: /\btimeout\b/i }
        ],
        agents: ['@qa_engineer', '@software_engineer'],
        skills: ['qa-engineer', 'software-engineer'],
        workflows: ['diagnosing-bugs'],
        rules: [],
        guidance: 'Execute the diagnosing-bugs tight red-capable feedback loop before applying fixes.'
    },
    {
        id: 'testing_qa',
        label: 'Testing & QA',
        promptPatterns: [
            { label: 'unit test', regex: /\bunit test\b/i },
            { label: 'e2e test', regex: /\be2e test\b/i },
            { label: 'integration test', regex: /\bintegration test\b/i },
            { label: 'tdd', regex: /\btdd\b/i },
            { label: 'test coverage', regex: /\btest coverage\b/i },
            { label: 'write tests', regex: /\bwrite tests\b/i },
            { label: 'run tests', regex: /\brun tests\b/i }
        ],
        agents: ['@qa_engineer'],
        skills: ['qa-engineer'],
        workflows: ['test-driven-development', 'constraint-driven-development'],
        rules: ['cortexops-guardrails.md', 'cortexops-engineering-rigor.md'],
        guidance: 'Follow test-driven-development, test behavior not implementation, and enforce constraint-driven-development quality floor.'
    },
    {
        id: 'architecture',
        label: 'System Architecture & DDD',
        promptPatterns: [
            { label: 'architecture', regex: /\barchitecture\b/i },
            { label: 'system design', regex: /\bsystem design\b/i },
            { label: 'ddd', regex: /\bddd\b/i },
            { label: 'deepen', regex: /\bdeepen\b/i },
            { label: 'refactor module', regex: /\brefactor module\b/i },
            { label: 'domain model', regex: /\bdomain model\b/i },
            { label: 'glossary', regex: /\bglossary\b/i },
            { label: 'adr', regex: /\badr\b/i },
            { label: 'seam', regex: /\bseam\b/i }
        ],
        agents: ['@system_architect'],
        skills: ['system-architect'],
        workflows: ['codebase-design', 'domain-modeling'],
        rules: [],
        guidance: 'Apply codebase-design and domain-modeling for bounded context seams and invariants.'
    },
    {
        id: 'devops_platform',
        label: 'DevOps & Platform',
        promptPatterns: [
            { label: 'docker', regex: /\bdocker\b/i },
            { label: 'kubernetes', regex: /\bkubernetes\b/i },
            { label: 'k8s', regex: /\bk8s\b/i },
            { label: 'ci/cd', regex: /\bci\/cd\b/i },
            { label: 'github actions', regex: /\bgithub actions\b/i },
            { label: 'terraform', regex: /\bterraform\b/i },
            { label: 'opentofu', regex: /\bopentofu\b/i },
            { label: 'argocd', regex: /\bargocd\b/i },
            { label: 'nginx', regex: /\bnginx\b/i },
            { label: 'cloudflare', regex: /\bcloudflare\b/i }
        ],
        detectWorkspace(ctx) {
            const infraFile = existsAny(ctx.rootDir, ['Dockerfile', 'docker-compose.yml', 'Chart.yaml']);
            return infraFile ? [infraFile] : [];
        },
        agents: ['@devops_engineer', '@platform_engineer'],
        skills: ['devops-engineer', 'platform-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Verify infrastructure manifests, least-privilege IAM, and reproducible CI/CD pipelines.'
    },
    {
        id: 'mobile_flutter',
        label: 'Mobile & Flutter',
        promptPatterns: [
            { label: 'flutter', regex: /\bflutter\b/i },
            { label: 'dart', regex: /\bdart\b/i },
            { label: 'isar', regex: /\bisar\b/i },
            { label: 'drift', regex: /\bdrift\b/i },
            { label: 'mobile app', regex: /\bmobile app\b/i }
        ],
        detectWorkspace(ctx) {
            const pubspecPath = path.join(ctx.rootDir, 'pubspec.yaml');
            const text = readTextSafe(pubspecPath, 16384);
            if (text && /\bflutter\s*:/i.test(text)) {
                return ['pubspec.yaml (flutter)'];
            }
            return [];
        },
        agents: ['@mobile_engineer'],
        skills: ['mobile-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Enforce Flutter widget immutability, offline-first persistence, and platform channel safety.'
    },
    {
        id: 'ai_ml',
        label: 'AI/ML & Red Team',
        promptPatterns: [
            { label: 'rag', regex: /\brag\b/i },
            { label: 'embedding', regex: /\bembedding\b/i },
            { label: 'vllm', regex: /\bvllm\b/i },
            { label: 'quantization', regex: /\bquantization\b/i },
            { label: 'fine-tune', regex: /\bfine[- ]?tune\b/i },
            { label: 'prompt contract', regex: /\bprompt contract\b/i },
            { label: 'red-team', regex: /\bred[- ]?team\b/i },
            { label: 'jailbreak', regex: /\bjailbreak\b/i }
        ],
        agents: ['@ai_ml_engineer', '@mlops_engineer', '@ai_redteam_engineer'],
        skills: ['ai-ml-engineer', 'mlops-engineer', 'ai-redteam-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Validate prompt contracts, retrieval grounding, and adversarial red-team resilience.'
    },
    {
        id: 'data_engineering',
        label: 'Data Engineering',
        promptPatterns: [
            { label: 'kafka', regex: /\bkafka\b/i },
            { label: 'flink', regex: /\bflink\b/i },
            { label: 'spark', regex: /\bspark\b/i },
            { label: 'datafusion', regex: /\bdatafusion\b/i },
            { label: 'polars', regex: /\bpolars\b/i },
            { label: 'arrow-rs', regex: /\barrow-rs\b/i },
            { label: 'iceberg', regex: /\biceberg\b/i },
            { label: 'parquet', regex: /\bparquet\b/i },
            { label: 'dbt', regex: /\bdbt\b/i }
        ],
        agents: ['@data_engineer'],
        skills: ['data-engineer'],
        workflows: [],
        rules: [],
        guidance: 'Ensure schema evolution compatibility, partitioned storage layouts, and idempotent pipelines.'
    },
    {
        id: 'research_academic',
        label: 'Research & Academic',
        promptPatterns: [
            { label: 'arxiv', regex: /\barxiv\b/i },
            { label: 'literature', regex: /\bliterature\b/i },
            { label: 'paper', regex: /\bpaper\b/i },
            { label: 'latex', regex: /\blatex\b/i },
            { label: 'manuscript', regex: /\bmanuscript\b/i },
            { label: 'ablation', regex: /\bablation\b/i },
            { label: 'thesis/advisor', regex: /\b(?:thesis|dissertation|advisor|peer[- ]?review)\b/i },
            { label: 'pdf revision', regex: /\b(?:highlighted?\s+pdf|pdf\s+revision|revision\s+changelog)\b/i }
        ],
        agents: ['@academic_researcher', '@rnd_researcher'],
        skills: ['academic-researcher', 'rnd-researcher'],
        workflows: [],
        rules: [],
        guidance: 'Cite primary sources faithfully and isolate ablation variables with reproducible baselines.'
    },
    {
        id: 'perf_reliability',
        label: 'Performance & Benchmarking',
        promptPatterns: [
            { label: 'benchmark', regex: /\bbenchmark\b/i },
            { label: 'p99', regex: /\bp99\b/i },
            { label: 'k6', regex: /\bk6\b/i },
            { label: 'criterion', regex: /\bcriterion\b/i },
            { label: 'flamegraph', regex: /\bflamegraph\b/i }
        ],
        agents: ['@perf_engineer'],
        skills: ['perf-engineer'],
        workflows: ['diagnosing-bugs', 'verification-before-completion'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-engineering-rigor.md'],
        guidance: 'Quantify p95/p99 tail latency and flamegraph hotspots before optimizing.'
    },
    {
        id: 'gpu_kernels',
        label: 'GPU Kernels & CUDA',
        promptPatterns: [
            { label: 'cuda', regex: /\bcuda\b/i },
            { label: 'triton', regex: /\btriton\b/i },
            { label: 'flashattention', regex: /\bflashattention\b/i }
        ],
        agents: ['@gpu_kernel_engineer'],
        skills: ['gpu-kernel-engineer'],
        workflows: ['engineering-principles', 'verification-before-completion'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-engineering-rigor.md'],
        guidance: 'Eliminate bank conflicts and validate numerical parity against PyTorch baselines.'
    },
    {
        id: 'git_pr_merge',
        label: 'Git, Pull Request & Merge Governance',
        promptPatterns: [
            { label: 'pull request', regex: /\bpull\s+request\b/i },
            { label: 'merge', regex: /\bmerge(?:\s+(?:base|conflict|branch|pr|queue))?\b/i },
            { label: 'rebase', regex: /\brebase\b/i },
            { label: 'cherry-pick', regex: /\bcherry[- ]?pick\b/i },
            { label: 'pr template', regex: /\bpr\s+template\b/i },
            { label: 'git hook', regex: /\bgit\s+hooks?\b/i },
            { label: 'pre-commit', regex: /\bpre[- ]?commit\b/i },
            { label: 'worktree', regex: /\bworktree\b/i },
            { label: 'branch protection', regex: /\bbranch\s+protection\b/i },
            { label: 'codeowners', regex: /\bcodeowners\b/i }
        ],
        agents: ['@code_reviewer', '@devops_engineer', '@software_engineer'],
        skills: ['code-reviewer', 'devops-engineer', 'software-engineer'],
        workflows: ['git-pr-merge-mastery', 'two-axis-code-review', 'verification-before-completion'],
        rules: ['cortexops-git-pr-governance.md', 'cortexops-guardrails.md'],
        guidance: 'Run cxops git preflight, resolve merge-base fail-closed, classify all landed commits, verify head binding, and enforce independent review before merging.'
    },
    {
        id: 'agent_tooling',
        label: 'Agent Architecture & Retro',
        promptPatterns: [
            { label: 'skill.md', regex: /\bskill\.md\b/i },
            { label: 'mcp schema', regex: /\bmcp schema\b/i },
            { label: 'eval suite', regex: /\beval suite\b/i },
            { label: 'retro', regex: /\bretro\b/i }
        ],
        agents: ['@agent_architect', '@systems_integrator'],
        skills: ['agent-architect', 'systems-integrator'],
        workflows: ['retro', 'hookify-guards'],
        rules: ['cortexops-auto-dispatch.md', 'cortexops-guardrails.md'],
        guidance: 'Keep SKILL.md playbooks concise, maintain Invariant Ledger parity, and encode lessons in deterministic checks.'
    }
];

function normalizeWorkspaceDirs(workspaceDirs) {
    const rawList = Array.isArray(workspaceDirs)
        ? workspaceDirs
        : (typeof workspaceDirs === 'string' && workspaceDirs.trim() ? [workspaceDirs] : []);
    const seen = new Set();
    const valid = [];
    for (const dir of rawList) {
        if (typeof dir !== 'string' || !dir.trim()) {
            continue;
        }
        const resolved = path.resolve(dir);
        if (seen.has(resolved)) {
            continue;
        }
        try {
            if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
                seen.add(resolved);
                valid.push(resolved);
            }
        } catch (_) {
            // Skip inaccessible directories cleanly.
        }
    }
    return valid;
}

function uniqueStrings(items) {
    const seen = new Set();
    const out = [];
    for (const item of items) {
        if (typeof item === 'string' && item.length > 0 && !seen.has(item)) {
            seen.add(item);
            out.push(item);
        }
    }
    return out;
}

function detectWorkspaceProfiles(workspaceDirs) {
    const dirs = normalizeWorkspaceDirs(workspaceDirs);
    if (dirs.length === 0) {
        return [];
    }

    const contexts = dirs.map(createWorkspaceContext);
    const profiles = [];

    for (const route of ROUTE_REGISTRY) {
        if (typeof route.detectWorkspace !== 'function') {
            continue;
        }
        const matchedSignals = [];
        for (const ctx of contexts) {
            try {
                const signals = route.detectWorkspace(ctx);
                if (Array.isArray(signals) && signals.length > 0) {
                    matchedSignals.push(...signals);
                }
            } catch (_) {
                // Fail open on unreadable workspace files.
            }
        }
        if (matchedSignals.length > 0) {
            profiles.push({
                id: route.id,
                label: route.label,
                source: 'workspace',
                matchedKeywords: [],
                matchedSignals: uniqueStrings(matchedSignals),
                agents: [...route.agents],
                skills: [...route.skills],
                workflows: [...route.workflows],
                rules: [...route.rules],
                guidance: route.guidance || ''
            });
        }
    }

    return profiles;
}

function routePrompt(promptText, workspaceDirs) {
    const text = typeof promptText === 'string' ? promptText : '';
    const workspaceProfiles = detectWorkspaceProfiles(workspaceDirs);
    const workspaceById = new Map(workspaceProfiles.map((profile) => [profile.id, profile]));
    const routeMap = new Map();

    for (const route of ROUTE_REGISTRY) {
        const matchedKeywords = [];
        if (text.trim().length > 0 && Array.isArray(route.promptPatterns)) {
            for (const pattern of route.promptPatterns) {
                if (pattern.regex.test(text)) {
                    matchedKeywords.push(pattern.label);
                }
            }
        }

        const wsMatch = workspaceById.get(route.id);
        if (matchedKeywords.length === 0 && !wsMatch) {
            continue;
        }

        const extraAgents = (matchedKeywords.length > 0 && typeof route.resolveExtraAgents === 'function')
            ? route.resolveExtraAgents(text)
            : [];

        const source = matchedKeywords.length > 0 && wsMatch
            ? 'both'
            : (matchedKeywords.length > 0 ? 'prompt' : 'workspace');

        routeMap.set(route.id, {
            id: route.id,
            label: route.label,
            source,
            matchedKeywords: uniqueStrings(matchedKeywords),
            matchedSignals: wsMatch ? wsMatch.matchedSignals : [],
            agents: uniqueStrings([...route.agents, ...extraAgents]),
            skills: [...route.skills],
            workflows: [...route.workflows],
            rules: [...route.rules],
            guidance: route.guidance || ''
        });
    }

    if (routeMap.has('al_business_central')) {
        routeMap.delete('git_pr_merge');
    }

    const routes = Array.from(routeMap.values());
    return summarizeRoutes(routes, workspaceProfiles);
}

function summarizeRoutes(routes, workspaceProfiles = []) {
    const promptRoutes = routes.filter((r) => r.source === 'prompt' || r.source === 'both');
    const agents = uniqueStrings(routes.flatMap((r) => r.agents));
    const skills = uniqueStrings(routes.flatMap((r) => r.skills));
    const workflows = uniqueStrings(routes.flatMap((r) => r.workflows));
    const rules = uniqueStrings(routes.flatMap((r) => r.rules));
    const guidance = uniqueStrings(routes.map((r) => r.guidance));

    return {
        hasMatch: routes.length > 0,
        routes,
        promptRoutes,
        workspaceProfiles,
        agents,
        skills,
        workflows,
        rules,
        guidance
    };
}

function buildAlertMessage(routeResult, options = {}) {
    if (!routeResult || !Array.isArray(routeResult.routes) || routeResult.routes.length === 0) {
        return null;
    }

    const mode = options.mode === 'session' ? 'session' : 'prompt';
    const domainLabels = uniqueStrings(routeResult.routes.map((r) => r.label));
    const agents = uniqueStrings(routeResult.agents || routeResult.routes.flatMap((r) => r.agents));
    const skills = uniqueStrings(routeResult.skills || routeResult.routes.flatMap((r) => r.skills));
    const workflows = uniqueStrings(routeResult.workflows || routeResult.routes.flatMap((r) => r.workflows));
    const rules = uniqueStrings(routeResult.rules || routeResult.routes.flatMap((r) => r.rules));
    const guidance = uniqueStrings(routeResult.guidance || routeResult.routes.map((r) => r.guidance));

    const playbooks = uniqueStrings([...skills, ...workflows]);
    const bannerParts = [
        `**[CortexOps Auto-Router]**`,
        `${mode === 'session' ? 'Workspace' : 'Detected'}: ${domainLabels.join(', ')}`
    ];
    if (agents.length > 0) {
        bannerParts.push(`Agents: ${agents.join(', ')}`);
    }
    if (playbooks.length > 0) {
        bannerParts.push(`Playbooks: ${playbooks.join(', ')}`);
    }
    if (rules.length > 0) {
        bannerParts.push(`Rules: ${rules.join(', ')}`);
    }
    const userMarkdown = bannerParts.join(' | ');

    const triggerSummaries = routeResult.routes.map((route) => {
        const reasons = [];
        if (route.matchedKeywords && route.matchedKeywords.length > 0) {
            reasons.push(`keywords=[${route.matchedKeywords.join(', ')}]`);
        }
        if (route.matchedSignals && route.matchedSignals.length > 0) {
            reasons.push(`workspace=[${route.matchedSignals.join(', ')}]`);
        }
        return `${route.label} (${reasons.join('; ')})`;
    });

    const directiveLines = [
        `[CortexOps Auto-Router] ${mode === 'session' ? 'Workspace profile detection' : 'Turn routing'} matched: ${triggerSummaries.join('; ')}.`,
        agents.length > 0
            ? `Active specialist agents: ${agents.join(', ')}. Automatically wake up and dispatch matched specialist subagent(s) via invoke_subagent without requiring explicit @agent mentions in the prompt, and apply their engineering standards.`
            : '',
        playbooks.length > 0
            ? `Applicable skills and workflows: ${playbooks.join(', ')}.`
            : '',
        rules.length > 0
            ? `Required modular rules: ${rules.join(', ')}.`
            : '',
        guidance.length > 0
            ? `Domain constraints: ${guidance.join(' ')}`
            : ''
    ].filter(Boolean);

    return {
        userMarkdown,
        systemMessage: directiveLines.join(' ')
    };
}

function parseCliArgs(argv) {
    const args = {
        json: false,
        claudeHook: false,
        prompt: '',
        workspaces: []
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--json') {
            args.json = true;
        } else if (arg === '--claude-hook') {
            args.claudeHook = true;
        } else if (arg === '--prompt' && i + 1 < argv.length) {
            i += 1;
            args.prompt = argv[i];
        } else if (arg === '--workspace' && i + 1 < argv.length) {
            i += 1;
            args.workspaces.push(argv[i]);
        }
    }
    return args;
}

function readStdinSync() {
    try {
        return fs.readFileSync(0, 'utf8');
    } catch (_) {
        return '';
    }
}

function runCli() {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.claudeHook) {
        try {
            const raw = readStdinSync();
            const payload = raw.trim() ? JSON.parse(raw) : {};
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
                process.stdout.write('{}\n');
                return;
            }
            const candidatePrompt = payload.prompt ?? payload.user_prompt ?? payload.lastUserInput;
            const promptText = typeof candidatePrompt === 'string' ? candidatePrompt : '';
            const workspaces = [];
            if (Array.isArray(payload.workspacePaths)) {
                workspaces.push(...payload.workspacePaths);
            }
            if (payload.cwd) {
                workspaces.push(payload.cwd);
            }
            if (payload.workspace_dir) {
                workspaces.push(payload.workspace_dir);
            }
            const routeResult = routePrompt(promptText, workspaces.length > 0 ? workspaces : [process.cwd()]);
            if (!routeResult.hasMatch || routeResult.promptRoutes.length === 0) {
                process.stdout.write('{}\n');
                return;
            }
            const promptOnlyResult = summarizeRoutes(routeResult.promptRoutes, routeResult.workspaceProfiles);
            const alert = buildAlertMessage(promptOnlyResult, { mode: 'prompt' });
            if (!alert) {
                process.stdout.write('{}\n');
                return;
            }
            const output = {
                hookSpecificOutput: {
                    hookEventName: 'UserPromptSubmit',
                    additionalContext: alert.systemMessage
                }
            };
            process.stdout.write(JSON.stringify(output) + '\n');
        } catch (_) {
            process.stdout.write('{}\n');
        }
        return;
    }

    if (args.json) {
        const workspaces = args.workspaces.length > 0 ? args.workspaces : [process.cwd()];
        let promptText = args.prompt;
        if (!promptText && !process.stdin.isTTY) {
            const raw = readStdinSync();
            if (raw.trim().startsWith('{')) {
                try {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        const candidate = parsed.prompt ?? parsed.lastUserInput;
                        promptText = typeof candidate === 'string' ? candidate : '';
                    } else {
                        promptText = '';
                    }
                } catch (_) {
                    promptText = raw;
                }
            } else {
                promptText = raw;
            }
        }
        const routeResult = routePrompt(promptText, workspaces);
        const alert = buildAlertMessage(routeResult, { mode: promptText.trim() ? 'prompt' : 'session' });
        process.stdout.write(JSON.stringify({ routeResult, alert }, null, 2) + '\n');
    }
}

if (require.main === module) {
    runCli();
}

module.exports = {
    ROUTE_REGISTRY,
    detectWorkspaceProfiles,
    routePrompt,
    summarizeRoutes,
    buildAlertMessage
};
