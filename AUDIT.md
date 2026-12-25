# dom-observer 1.0.0 architecture and validation record

## Baseline

The workspace had an npm manifest and lock, tsconfig, tsup config, 15 source modules, built files and a local archive. There was no workspace definition, README, test suite or lint configuration. Git status reported that the directory was outside a Git repository. There is no commit baseline to reconstruct a patch from.

The original npm build passed after granting esbuild parent-directory access. Its entry exported discovery and observation and two sets of types. TypeScript found missing Tool and HighlightOptions imports in modules outside that entry. npm test exited 1 from its placeholder. Discovery, extraction, registry, observation, subscriptions and the registration map were partial. Contracts described capabilities ahead of their implementation. The tracker, differ and executor lacked working implementations. The highlighter appended an overlay without positioning or retaining it.

## Dependency direction and changes

The public entry src/index.ts exposes independently owned components. The host chooses one root and wires them together. Discovery composes scanning, weak identity and semantic extraction. The observer depends on traversal only. Tracking uses the scanner's exclusion rules and publishes through the bus. The differ consumes snapshot contracts. The executor uses the registry, discovery, differ, optional bus and synchronous interaction correlation. It accepts application evidence as a callback. There is no runtime dependency from discovery to execution. Type-only re-exports in types/element keep previous internal contract locations usable without a runtime import cycle.

Updated core/{scanner,registry,discovery,observer}, extractor/semantic, contracts/event, events/event-bus, tracker, highlighter, state-feedback/differ, types/{element,snapshot}, tool-execution/{registry,executor} and index under src. Updated package.json, package-lock.json and regenerated dist and the local archive. Added README.md, AUDIT.md, tests/unit.test.ts, tests/tsconfig.json, tests/browser.spec.mjs and tests/consumer.mjs. npm maintains the runtime dependency pair dom-accessibility-api and Zod. Playwright, esbuild, React, React DOM and Prettier are development dependencies. Browser test fixtures bundle the built ESM library with React. No framework is required at runtime.

## Findings and evidence

P0 covers unintended effects and data disclosure. P1 covers broken or missing behavior. P2 covers scale and maintainability. Test names are abbreviated for lookup in tests/unit.test.ts (U) and tests/browser.spec.mjs (B).

| Priority and location | Baseline cause and impact | Change and evidence |
| --- | --- | --- |
| P0 extractor/semantic.extract, core/discovery.discover | Raw page attributes, names and addresses could carry credentials and user data into snapshots. | Omit free text, URL and page title by default, filter role tokens and guard sensitive ancestry. U filters secrets, B route feedback and private targets. |
| P0 core/registry, core/discovery.resolve | Sequential IDs collided between registries. Strong reverse references retained nodes. Connection alone allowed out-of-scope access. | Random instance prefix, weak node identity and reverse lookup, connected and scoped resolution, cleanup. U identity and B replaced targets. |
| P0 tool-execution/registry and executor | The untyped map returned executable objects. An absent policy and dispatcher left no enforcement point. | Strict schemas, reserved namespace, bounded values, metadata-only list, risk, explicit allowlist, approval and immediate synchronous recheck of live identity, actions, registration and address. U duplicates and approval, B stale targets and submit guards. |
| P0 tool-execution/executor.execute | No implementation tied a verified result to an expected state transition. An unrelated change could be misinterpreted by a consumer. | Subscribe before dispatch, compare preconditions, check a trusted predicate, use a deadline and never retry. U preexisting state and adapter cleanup, B unrelated effects, React and native controls. |
| P0 tracker and tool-execution/executor | Blank tracker and executor left argument, event and error disclosure undefined. | Metadata-only lifecycle, synchronous correlation, filtered event paths, generic errors, opt-in custom output filtering. U secrets, redacted failures and output filtering, B event correlation. |
| P1 core/scanner and extractor/semantic | Flat queries missed shadow descendants and context. Focus, read-only and ancestor state were incomplete. | Iterative open-root traversal, associated name opt-in, context, style checks, fieldset/inert/ARIA checks and target-specific actions. U disability, B native, nested roots and denial cases. |
| P1 core/observer.start | A single-tree observer missed shadow changes. Pending callbacks could survive shutdown. | Register shadow roots, inspect inserted subtrees, rebind after relevant removals, filter ignored nodes, bound batching and cancel timers. U shadow batching, B overlay isolation. |
| P1 events/event-bus and tracker | Failures could interrupt callers. Arbitrary event strings weakened payload guarantees. Delegation was absent. | Typed events, listener snapshots, wildcard cleanup, isolated errors, composed-path delegation, URL sampling with explicit stop. U nested emits and delegation, B route and synchronous IDs. |
| P1 state-feedback/differ and types/element | String visibility and missing comparison prevented reliable feedback. | Boolean projection, two keyed maps and field comparisons, separate navigation revision. Application adapters feed predicates without exporting arbitrary state. U diff and adapter tests, B checked state and route. |
| P1 highlighter.highlight | Lost reference and missing coordinates caused leaked overlays. | One owner-document overlay with text labels, frame-based alignment and removal on detach. B scrolling, replacement, pointer isolation and teardown. |
| P1 tool-execution/registry dispatch | No native handlers existed. Simple assignment could miss controlled state. | Seven opt-in tools, native prototype setter and browser events. B React rendered output, native controls, restricted select and click. |
| P1 tool-execution/executor lifecycle | Unbounded asynchronous work and overlapping invocations could duplicate effects. | Single-flight admission, abort-aware waits, bounded verification, teardown in finally and redacted failure codes. U cancellation, timeouts and failing adapters, B concurrent calls. |
| P1 index, package.json and tests | A passing entry build concealed type errors. No executable test baseline. | Root exports, strict source and test checks, browser harness and isolated packed consumer. See validation below. |
| P2 core/registry, observer, differ and highlighter | Repeated work and retained resources could grow with rerender frequency. | Reuse weak references, batch callbacks without auto-scanning on every mutation, linear comparison and geometry writes only on change. B 3,000-element sample and overlay teardown. |

## Migration and execution boundaries

Keep the package name and requested 1.0.0 version. Reinstall the regenerated archive when switching from the earlier local artifact. Use the package root. Earlier consumers relied on discover, resolve and observer start/stop. Existing IDs must be rediscovered after initialization. Treat IDs as opaque. Use the new privacy callbacks for reviewed names and route aliases. Default snapshot title, URL and name are empty. The snapshot adds navigation. State visibility is boolean and the state projection includes readOnly. Update literal fixtures accordingly.

Tool, context, highlight options and execution results now live beside their owners. The draft registry's list returns definitions. Use host-only resolution for internal lookup. Supply the policy and scope explicitly. The draft result adds dispatched and cancelled. expectedOutcomeMet accepts null when the transition could not be evaluated. The condition must first return false. A dispatched or timed-out operation can already have changed the application. Approval, conditions, adapters and custom tool functions are trusted host code. Tool output requires an explicit sanitizer. Keep approval secrets and provider credentials outside this runtime.

## Validation

| Check | Result |
| --- | --- |
| npm run typecheck | Passed strict TypeScript for source and unit tests. Also ran tsc --noEmit --skipLibCheck false successfully. |
| npm run build | Passed tsup ESM, CommonJS and both declaration builds. |
| Lint | Unavailable. No lint script or rules were configured. Prettier formatting check passed for src and tests. |
| npm test | 13 Vitest/jsdom unit and integration cases passed. |
| npm run test:browser | 9 Playwright cases passed in headless Edge including a controlled React field. |
| npm run test:consumer | npm pack rebuilt 1.0.0. A fresh temporary project installed the archive with scripts disabled. Node import and require succeeded without browser globals. Strict NodeNext consumers compiled in .mts and .cts. |
| Performance | One final Edge sample of 1,000 sections with a button and input each returned 3,000 elements. First discovery took 35.9 ms, second 16.8 ms and comparison 2.6 ms with one updated control. No comparative speedup inferred. |

The package fixture checks the installed entry points and types. Runtime browser behavior is exercised from the built bundle. Only Edge was run. No independent lint, heap profiling, long-session soak, other browser engines, full SPA framework matrix, frame integration suite or business backend validation was available in this pass.

## Remaining work

- P2. Measure execution on representative host pages. Each authorized call currently takes two full scoped snapshots. The sample already exceeds a 60 Hz frame for a first scan. Scope the root and measure before adding incremental indexes. Sample property-only updates explicitly. Closed shadow internals, cross-origin frame contents and canvas semantics are inaccessible. Fixed overlays may be clipped or covered by browser top-layer UI. See README for lifecycle and privacy limits.
- P2. Instrument asynchronous approvals, policy revisions, operation-specific backend evidence and cooperative cancellation in a host integration. A client timeout cannot stop uncooperative JavaScript or undo writes. Independent executors can overlap. Generic predicates cannot prove causation. Add Firefox, WebKit, frame and long-session tests before claiming support there.
- P3. Central orchestration needs ownership of mount, per-root scope, navigation invalidation, disposal and execution coordination. The unified SDK needs versioned contracts, migration tests and a stable privacy configuration. Framework examples need controlled-input, hydration and router fixtures per framework.
- P3. Transports need authenticated sessions, bounded validated JSON, replay handling and server authorization. Retrieval and graph adapters need consent, redaction and documented provenance. MCP and provider adapters need vetted JSON Schema conversion, permission prompts, provider-specific contract tests and operation correlation. These integrations remain future work.
