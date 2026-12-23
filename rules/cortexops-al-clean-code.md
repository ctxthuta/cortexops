# CortexOps AL Clean-Code Standard

Modular clean-code rule for Microsoft Dynamics 365 Business Central and AL extension development (`cxops link` / `cxops rules`).

---

## 1. Auto-Activation & Workspace Recognition

This rule activates automatically whenever an agent operates in an AL or Business Central workspace or handles AL-related requests:
* Workspace markers: `app.json`, `*.al`, `.alpackages/`, `AppSourceCop.json`, `CodeCop.json`, `ruleset.json`.
* Prompt signals: References to AL language, AO extensions, Business Central objects, or JavaScript ControlAddIns.
* Before emitting AL objects, inspect `app.json` (`runtime`, `idRanges`, `dependencies`) and any active cop configuration or `ruleset.json` so object IDs, target features, and analyzer expectations align with the repository.
* Exempt from PR governance: Business Central AL tasks bypass GitHub PR creation, PR comment threads, and PR merge gates unless explicitly requested.

---

## 2. Minimal Code & UI Hygiene: Zero Unnecessary Additions or ToolTips

* Write ONLY the minimum necessary AL code required for the requested behavior. Never invent extra codeunits, unused setup fields, speculative helper procedures, or unrequested additions; ask the user for clarification when requirements are ambiguous.
* Do NOT generate `ToolTip = '...'` properties on page fields, actions, or cues by default.
* Only emit `ToolTip` properties when the user explicitly requests ToolTips or when an enabled project analyzer ruleset (such as an active AppSourceCop or UICop rule in `ruleset.json` or `AppSourceCop.json`) strictly mandates them.
* Keep page and pageextension definitions concise and free of redundant UI chrome.
* Define explicit captions only when needed and avoid redundant abbreviations.

---

## 3. Deterministic Execution: Zero Unrequested Fallbacks

* Never invent silent fallback branches, default value coercion for missing required setup or records, dead compatibility stubs, or error-swallowing `if ... then exit(...)` guards unless explicitly requested by the user.
* Missing configuration, missing required records, and violated domain invariants must fail loudly and deterministically via `Error(ErrorInfo.Create('...', true, Record));`, `TestField(...)`, or explicit lookup assertions.
* Use `[ErrorBehavior(ErrorBehavior::Collect)]` for batch validation workflows so callers receive complete, actionable error sets rather than masked partial runs.

---

## 4. Modern AL Architecture & Extension Model

* Declare explicit namespaces on every AL object (`namespace Contoso.Finance.Billing;`).
* Never modify base application objects directly; hook into standard business logic via `[EventSubscriber(...)]` with `local procedure` handlers, and expose custom extensibility points using `[IntegrationEvent(false, false)]`.
* Model polymorphic behavior with AL `interface` contracts (`interface "IBillingProvider"`) and extensible enum implementations (`enum 50100 "Billing Type" implements "IBillingProvider"`).

---

## 5. High-Performance Database Access

* Specify `Record.SetLoadFields(...)` before `FindFirst`, `FindSet`, or `IsEmpty` to restrict column reads to required fields.
* Set explicit record isolation levels (`Record.ReadIsolation := IsolationLevel::ReadCommitted;` or `ReadUncommitted` where safe).
* Align `SetRange` and `SetFilter` calls with primary or secondary keys via `SetCurrentKey(...)`.
* Never invoke `CalcFields` inside high-frequency `repeat ... until` loops; leverage FlowFilters and SIFT keys instead.

---

## 6. JavaScript ControlAddIn Bridge

* Declare explicit `Scripts`, `StyleSheets`, `StartupScript`, and `RecreateScript` properties on `controladdin` objects alongside responsive sizing (`HorizontalStretch = true; VerticalStretch = true; MinimumHeight = 300;`).
* Bind AL-to-JS calls through external procedures declared in the ControlAddIn and JS-to-AL callbacks via `Microsoft.Dynamics.NAV.InvokeExtensibilityMethod('EventName', [payload]);`.
* Write modern ES6+ modular JavaScript that isolates DOM manipulation to `controlAddIn` and cleans up event listeners on recreate.

---

## 7. Telemetry, Secrets & Zero-Slop Discipline

* Instrument critical execution paths with `Session.LogMessage(...)` using custom dimensions, `Verbosity::Normal`, and `DataClassification::SystemMetadata`.
* Handle API tokens, passwords, and secrets exclusively with `SecretText`.
* Name procedures and variables in concise, natural PascalCase matching Business Central domain terms (`CustEntry`, `SalesLine`, `BillingSetup`) instead of AI-patterned bloat (`ProcessedRecordData`, `TempResultList`, `FinalOutputBuffer`).
* Prohibit mechanical inline comments (`// Ensure record exists`, `// Set filter on customer`, `// Loop through lines`, `// Commit`).
* Prohibit numbered step comments or titles (`// Step 1: Initialize`, `// 1. Validate`).
* Never start any sentence or comment with "Because".
* Zero emojis anywhere in AL code, captions, tooltips, JSON manifests, or documentation.
* Comply strictly with Microsoft CodeCop, AppSourceCop, PerTenantExtensionCop, and UICop rules configured in the target workspace.

---

## 8. Headless Packaging & Remote Phone Deployment

* Separate `app.json` (extension identity, `runtime`, `dependencies`) from `.vscode/launch.json` (`tenant`, `environmentType`, `environmentName`); require explicit user selection when `launch.json` defines multiple configurations and explicit confirmation before publishing to `Production`.
* Use `al-developer` helper `scripts/bc_al_deploy.js` (wrapping `altool.dll auth login --devicecode`, `compile`, and `publishapp`) so headless authentication prints `https://microsoft.com/devicelogin` plus the one-time code for phone MFA approval while defaulting `--schemaupdatemode Synchronize`.
* Verify `.alpackages/` dependency symbols before compiling, enforce `0600` permissions on `.dat` token caches, and never read, log, or commit cached OAuth tokens.
