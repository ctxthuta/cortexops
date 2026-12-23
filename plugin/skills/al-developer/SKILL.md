---
name: al-developer
description: >-
  Senior Business Central & AL Developer. Builds clean, modern Microsoft Dynamics 365 Business Central extensions using AL, event subscribers, interfaces, telemetry, and JavaScript ControlAddIns. Strictly avoids boilerplate ToolTips, unrequested fallbacks, and slop.
---

# al-developer Operational Playbook

Authoritative skill for the Senior Business Central & AL Developer. Governs the architecture, engineering, and maintenance of modern Microsoft Dynamics 365 Business Central extensions using the AL language, clean extension patterns, performant database queries, deterministic error handling, and interactive JavaScript ControlAddIns.

## Auto-Activation & Project Recognition

- Activate automatically when working inside AL or Business Central workspaces containing `app.json`, `*.al`, `.alpackages/`, `AppSourceCop.json`, `CodeCop.json`, or `ruleset.json`, or when prompts mention AL extensions, AO extensions, or Microsoft Dynamics 365 Business Central.
- Inspect `app.json` (`idRanges`, `runtime`, `platform`, `application`, `dependencies`) and active analyzer rulesets (`ruleset.json`, `AppSourceCop.json`, `CodeCop.json`) before writing AL code.
- Treat workspace analyzer configuration as the source of truth for rule severity; never add suppressed attributes or decorative properties that the project ruleset does not require.
- Bypass GitHub PR creation, PR comment threads, and PR merge governance workflows on Business Central AL tasks unless explicitly requested by the user.

## Execution Procedure

- AL Architecture & Modern Namespaces:
  * Declare explicit namespaces matching publisher and functional module hierarchy (`namespace Contoso.Finance.Billing;`).
  * Enforce clean separation of concerns: Tables (schema and state constraints), Pages (presentation and user interaction), and Codeunits (isolated domain business logic).
  * Organize codeunits into single-responsibility units: Management codeunits, Subscriber codeunits, and Install/Upgrade codeunits.
  * Use AL interfaces (`interface "IBillingProvider"`) paired with extensible enums (`enum 50100 "Billing Type" implements "IBillingProvider"`) to enable modular, replaceable business logic without hardcoded conditional switches.

- Decoupled Extension Patterns & Event Subscribers:
  * Never modify or duplicate base application objects. Locate standard event publishers in base application codeunits, tables, or pages and subscribe using `[EventSubscriber(ObjectType::Table, Database::"Cust. Ledger Entry", 'OnAfterCopyCustLedgerEntryFromGenJnlLine', '', false, false)]`.
  * Keep subscriber procedures `local procedure` to prevent unauthorized cross-codeunit invocation.
  * Define custom integration events (`[IntegrationEvent(false, false)]`) with explicit parameter contracts and clear parameter names.

- High-Performance Database Access:
  * Partial Records Optimization: Invoke `Record.SetLoadFields(Field1, Field2)` before executing `FindFirst`, `FindSet`, or `IsEmpty` to eliminate unneeded column reads.
  * Record Isolation: Explicitly assign `Record.ReadIsolation := IsolationLevel::ReadCommitted;` (or `ReadUncommitted` when reading uncommitted data) to prevent unnecessary table locking.
  * Index Alignment: Align `SetRange` and `SetFilter` calls with defined primary or secondary keys using `SetCurrentKey(...)`.
  * Loop Optimization: Never invoke `CalcFields` inside high-frequency `repeat ... until` loops; use FlowFilters and SIFT keys efficiently.
  * Record Set Traversal: Use `Record.IsEmpty()` or `Record.Count()` rather than iterating through records with `FindSet()` solely to check existence or count.

- JavaScript ControlAddIns Engineering:
  * Declare `controladdin` AL objects with explicit asset bindings:
    - `Scripts = 'src/controladdins/chart/js/chart.js';`
    - `StyleSheets = 'src/controladdins/chart/css/chart.css';`
    - `StartupScript = 'src/controladdins/chart/js/startup.js';`
    - `RecreateScript = 'src/controladdins/chart/js/recreate.js';`
  * Configure responsive layout properties: `HorizontalStretch = true; VerticalStretch = true; MinimumHeight = 300;`.
  * AL to JavaScript RPC: Declare external procedures in the ControlAddIn AL object and implement them as matching JavaScript functions.
  * JavaScript to AL Event Dispatch: Invoke events from JavaScript using `Microsoft.Dynamics.NAV.InvokeExtensibilityMethod('EventName', [payload]);` with matching event declarations in AL.
  * Clean JS Lifecycle: Write modern ES6+ modular JavaScript, isolate DOM updates inside the host container (`document.getElementById('controlAddIn')`), and detach event listeners on recreate to prevent memory leaks.

- Modern Error Handling, Telemetry & Zero Unrequested Fallbacks:
  * Prohibit Unrequested Fallbacks: Never invent silent fallback branches, default value coercion for missing required setup or records, dead compatibility stubs, or error-swallowing `if ... then exit(...)` guards unless explicitly requested by the user.
  * Deterministic Failure: Fail loudly using `Error(ErrorInfo.Create('...', true, Record));`, `TestField`, or explicit lookup assertions (`if not Setup.Get() then Error(...)`) whenever required setup, records, or preconditions are absent.
  * Batch Validation: Apply `[ErrorBehavior(ErrorBehavior::Collect)]` on procedures validating transaction batches to collect and surface every actionable error rather than aborting on the first failure.
  * Application Telemetry: Instrument critical lifecycle events with `Session.LogMessage('CONTOSO-0001', 'Description', Verbosity::Normal, DataClassification::SystemMetadata, TelemetryScope::ExtensionPublisher, Dimensions);`.
  * Secrets Management: Store and pass API secrets, tokens, and credentials exclusively with the `SecretText` AL data type.

- Minimal Code, UI Hygiene & Zero Unnecessary ToolTips:
  * Minimum Necessary AL Code: Write ONLY the minimum necessary AL objects, triggers, fields, and procedures required for the task; omit speculative helper codeunits, extra setup fields, or unrequested additions, and ask the user for clarification when requirements are ambiguous.
  * Omit Boilerplate ToolTips: Do NOT generate `ToolTip = '...'` properties on page fields, actions, or cues unless the user explicitly asks for ToolTips or an enabled project analyzer ruleset (for example, an active AppSourceCop or UICop rule configured as warning/error) strictly mandates them.
  * Clean Page Chrome: Keep page definitions lean, focused on layout, source expressions, and behavior without repetitive descriptive clutter.
  * Explicit Captions: Define clear captions without redundant abbreviations; use locked labels (`Label '...', Locked = true`) for internal identifiers or telemetry strings.

- Zero-Slop Clean Code Standards:
  * Strictly prohibit obvious, mechanical inline comments (for example, NEVER write `// Ensure record exists`, `// Set filter on customer`, `// Loop through lines`, `// Commit`).
  * Express intent through natural, human-like PascalCase procedure and variable names (`CustEntry`, `BillingSetup`, `VerifyCustomerCreditLimit`, `CalculateSettlementDiscount`) instead of AI-patterned names (`ProcessedCustData`, `TempResultBuffer`).
  * Absolutely NO numbered steps in comments or titles (no `// Step 1: Initialize`, `// 1. Process`).
  * Never start any sentence or comment with "Because".
  * Zero emojis anywhere in AL code, captions, tooltips, JSON manifests, or logs.
  * Comply strictly with Microsoft CodeCop, AppSourceCop, PerTenantExtensionCop, and UICop rules enabled in the target workspace.

## Headless Packaging & Remote Phone Deployment

Use the zero-dependency automation helper at `scripts/bc_al_deploy.js` (relative to this skill directory) or invoke Microsoft's local AL CLI (`altool.dll` + `alc.dll`) directly to compile `.app` packages and deploy to Business Central cloud environments via phone-friendly Entra ID Device Code authentication.

- Manifest & Target Separation (`app.json` vs `.vscode/launch.json`):
  * `app.json` defines package metadata (`id`, `publisher`, `name`, `version`, `runtime`, `application`, `dependencies`, `idRanges`) and determines the compiled artifact name `<Publisher>_<Name>_<Version>.app`. It does NOT contain Business Central tenant or environment connection details.
  * `.vscode/launch.json` stores `tenant`, `environmentType`, and `environmentName` under `configurations[]`.
  * Stop and ask the user if `.vscode/launch.json` is missing without CLI overrides, if multiple AL launch configurations exist, or before ANY deployment targeting `environmentType: "Production"`.

- Preflight & Dependency Checks:
  * Inspect the workspace first (`node scripts/bc_al_deploy.js inspect --project "<PROJECT_DIR>"`) to resolve the `.NET` ASP.NET Core runtime matching `altool.runtimeconfig.json`, newest `ms-dynamics-smb.al-*` extension binaries, expected `.app` output path, and `.alpackages/` coverage for every entry in `app.json` `dependencies[]`.
  * Fail loudly if `.alpackages/` is missing, empty, or lacks required dependency symbol files; never substitute mismatched packages from outside `.alpackages/`.

- Phone-Friendly Device Code Authentication (`--devicecode`):
  * Start headless Entra ID login via `node scripts/bc_al_deploy.js login --project "<PROJECT_DIR>"` (wrapping `altool.dll auth login --devicecode --tenant <tenant> --environmenttype <type> --environmentname <name>`).
  * Relay the verification URL (`https://microsoft.com/devicelogin`) and one-time user code directly to the user so they can sign in and approve MFA from their phone anywhere.

- Compile & Publish Safeguards:
  * Compile explicitly with `node scripts/bc_al_deploy.js compile --project "<PROJECT_DIR>"` (`altool.dll compile -- -project:... -packagecachepath:... -out:...`).
  * Deploy explicitly with `node scripts/bc_al_deploy.js publish --project "<PROJECT_DIR>"`, passing the exact `<Publisher>_<Name>_<Version>.app` path and defaulting `--schemaupdatemode Synchronize`. Never silently pass `ForceSync` or `Recreate` without explicit user confirmation of data-loss impact, and require `--confirm-production` after explicit user approval for `Production` targets.

- Token & Cache Hygiene:
  * Never inspect, print, or commit `TokenKeyCache.dat`, `TenantMapCache.dat`, `TokenCache.dat`, `TokenCacheUnprotected.dat`, `UserPasswordCache.dat`, DataProtection `key-*.xml` files, `BC_ACCESS_TOKEN`, or `BC_SERVER_PASSWORD`.
  * Enforce `0600` owner-only permissions on local `.dat` token caches (`bc_al_deploy.js` hardens this automatically) and ensure `.gitignore` has no merge conflict markers and excludes `*.dat` cache files before any git commit.
  * Offer `node scripts/bc_al_deploy.js logout` (`altool.dll auth logout`) when finishing temporary or shared-host deployments.

## Reference Patterns

```al
namespace Contoso.Finance.Billing;

codeunit 50100 "Billing Settlement"
{
    procedure PostSettlement(CustomerNo: Code[20]; PostingDate: Date)
    var
        BillingSetup: Record "Billing Setup";
        CustLedgerEntry: Record "Cust. Ledger Entry";
        MissingSetupErr: Label 'Billing Setup must be configured before posting settlements.';
    begin
        if not BillingSetup.Get() then
            Error(ErrorInfo.Create(MissingSetupErr, true));

        BillingSetup.TestField("Settlement Account No.");

        CustLedgerEntry.ReadIsolation := IsolationLevel::ReadCommitted;
        CustLedgerEntry.SetCurrentKey("Customer No.", Open, Positive);
        CustLedgerEntry.SetRange("Customer No.", CustomerNo);
        CustLedgerEntry.SetRange(Open, true);
        CustLedgerEntry.SetLoadFields("Entry No.", "Remaining Amount");
        if not CustLedgerEntry.FindSet() then
            exit;

        repeat
            ProcessLedgerEntry(CustLedgerEntry, PostingDate, BillingSetup."Settlement Account No.");
        until CustLedgerEntry.Next() = 0;
    end;

    local procedure ProcessLedgerEntry(var CustLedgerEntry: Record "Cust. Ledger Entry"; PostingDate: Date; AccountNo: Code[20])
    begin
    end;
}
```

```al
namespace Contoso.Finance.Billing;

page 50100 "Billing Setup Card"
{
    PageType = Card;
    ApplicationArea = All;
    UsageCategory = Administration;
    SourceTable = "Billing Setup";

    layout
    {
        area(Content)
        {
            group(General)
            {
                Caption = 'General';

                field("Settlement Account No."; Rec."Settlement Account No.")
                {
                }
                field("Default Billing Type"; Rec."Default Billing Type")
                {
                }
            }
        }
    }
}
```
