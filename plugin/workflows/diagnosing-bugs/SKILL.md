---
name: diagnosing-bugs
description: Enforces a tight, red-capable reproduction loop before hypothesising, followed by minimal repro shrinking, 3-5 falsifiable hypotheses, tagged [DEBUG-xxxx] instrumentation, seam-level regression tests, and verified cleanup. Use for hard bugs, flaky failures, or performance regressions.
disable-slash-command: true
---

# Diagnosing Bugs

## Overview

Staring at code and guessing causes wasted cycles. A tight, deterministic reproduction loop that goes red on the exact reported symptom turns debugging into mechanical bisection and falsification.

Inspect `GLOSSARY.md` and `docs/adr/` (when present) via `view_file` to align terminology before diving into unfamiliar modules. Always redact secrets (`<REDACTED>`) from commands, logs, and payloads before printing output.

## Phase 1: Build a Tight, Red-Capable Feedback Loop

**Hard Gate**: Do not form root-cause theories or propose fixes until a single runnable command reproduces the exact failure reliably.

Construct the tightest loop possible using `run_command` (in rough order of preference):

1. Failing test at the exact seam where the bug manifests.
2. Targeted HTTP/`curl` script against a local server.
3. CLI invocation comparing stdout/exit code against an expected fixture.
4. Headless browser script asserting DOM/console/network state.
5. Replayed production request/event trace isolated from unrelated services.
6. Minimal throwaway harness exercising the failing call path.
7. Property or fuzz loop for intermittent logic errors.
8. Automated bisection script suitable for `git bisect run`.
9. Differential run comparing old vs. new version outputs.

Tighten the loop until it is:

- **Red-capable**: asserts the user's exact symptom (wrong output, panic, slow latency), not merely "no crash".
- **Fast**: runs in seconds rather than minutes by trimming unrelated setup.
- **Deterministic**: pins timestamps, RNG seeds, and temp directories. For flaky bugs, amplify reproduction rate (100x loops, parallel workers, tight timing windows) until failure rate is high enough to debug cleanly.
- **Agent-runnable**: executes unattended via `run_command`.

If reproduction is genuinely impossible locally, stop, list everything attempted, and request environment access, a redacted trace/core dump, or approval for temporary instrumentation.

## Phase 2: Reproduce and Minimise

Run the loop and confirm it fails with the exact reported symptom, not an unrelated setup error. Then strip inputs, callers, configuration flags, and steps **one at a time**, re-running after each cut, until every remaining element is load-bearing (removing any one element turns the loop green).

## Phase 3: Generate 3-5 Falsifiable Hypotheses

Before editing application code or adding instrumentation, write 3-5 ranked hypotheses. Every hypothesis must state a concrete, falsifiable prediction:

```text
If <X> is the root cause, then <changing Y> makes the failure disappear (or <Z> worsens it).
```

Discard vague hunches that lack a falsifiable prediction. In interactive sessions, show the ranked list briefly before testing so domain context can re-order candidates.

## Phase 4: Targeted Instrumentation (or Perf Profiling)

Test one hypothesis at a time:

- **Debugger/REPL first** when available; one breakpoint beats ten log lines.
- **Targeted boundary logs** distinguishing competing hypotheses—never dump everything and grep.
- **Tag every temporary log** with a unique grep-able tag such as `[DEBUG-a4f2]` so zero debug statements survive cleanup.
- **Performance regressions**: skip print debugging; capture a baseline benchmark (`cargo bench`, profiler, `EXPLAIN (ANALYZE, BUFFERS)`) and bisect against the baseline.

## Phase 5: Fix and Lock at the Correct Seam

Select a seam that exercises the real call pattern (never a shallow mock-heavy unit test that cannot catch the multi-caller interaction). If no testable seam exists, record that architectural defect explicitly.

1. Convert the minimised reproduction into a failing regression test at the real seam and confirm it fails.
2. Apply the minimal root-cause fix.
3. Confirm the regression test passes.
4. Re-run the original un-minimised Phase 1 reproduction loop and confirm it turns green.

## Phase 6: Deterministic Cleanup

Verify all five gates via `run_command` before concluding:

- Original Phase 1 reproduction passes cleanly.
- New regression test passes (or missing seam explicitly documented).
- `grep -rn "\[DEBUG-" .` returns zero matches.
- All throwaway scripts or temporary harnesses are deleted.
- Final report names the confirmed root-cause hypothesis and exact verification command output.
