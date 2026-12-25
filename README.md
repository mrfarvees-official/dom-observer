# dom-observer

Use this package inside a modern browser application to discover controls, observe changes and dispatch explicitly authorized operations. Importing the package is safe during server rendering. Create DOM objects after mounting. Use HTTPS or localhost with Web Crypto, WeakRef and modern DOM APIs.

## Local installation

Run `npm ci`, `npm run typecheck`, `npm test`, then `npm pack` in the library. In a consumer project run:

```powershell
npm install "../dom-observer/dom-observer-1.0.0.tgz"
```

For live development run `npm link` in the library and `npm link dom-observer` in the consumer. Run `npm run build` after editing the library. The package exposes ESM, CommonJS and matching declarations through its root export. Bundle bare dependency imports for browsers.

## A scoped checkbox action

```ts
import { DOMDiscovery, ToolRegistry, ToolExecutor, domCondition } from "dom-observer";

const panel = document.querySelector("#preferences");
const toggle = panel?.querySelector<HTMLInputElement>("input[type=checkbox]");
if (panel && toggle) {
    const discovery = new DOMDiscovery();
    const snapshot = discovery.discover(panel);
    const item = snapshot.elements.find(candidate => discovery.resolve(candidate.id) === toggle);
    const tools = new ToolRegistry();
    tools.registerDOM();
    const permitted = () => panel.contains(toggle) && toggle.type === "checkbox" && !toggle.checked;
    const executor = new ToolExecutor(tools, discovery, panel, {
        allow: ["dom.check"],
        approve: ({element}) => element === toggle && permitted(),
        revalidate: ({element}) => element === toggle && permitted()
    });
    if (item) {
        const result = await executor.execute("dom.check", {id: item.id}, {
            expected: domCondition(panel, () => toggle.isConnected && toggle.checked),
            timeoutMs: 1500
        });
        // This verifies only the checkbox transition. Persisted preferences need application evidence.
        console.log(result.status);
    }
    discovery.clear();
}
```

## Components and ownership

- `DOMDiscovery(options).discover(root)` returns a timestamped snapshot. Use one instance per document, element or open shadow root. Resolve opaque IDs with `resolve`, inspect current semantics with `inspect`, then `clear` on disposal. Rediscover after rendering. Replaced nodes receive fresh IDs. A connected node reused by a router retains identity, so revalidate its business meaning.
- `ElementRegistry` uses weak keys and weak reverse references. Standalone users call `cleanup()` to prune dead entries. Discovery does this before scanning. `SemanticExtractor` separates layout visibility, disability, read-only state, interaction hints and candidate actions. Context includes landmarks, headings, labels, forms, dialogs and tables. Roles alone cannot establish actionability.
- `DOMObserver.start(root, callback, batchMs, exclude)` batches mutation notifications. Choose a narrow root and rediscover explicitly in the callback. The observer traverses existing open shadow trees and inserted hosts. Restart after attaching an open root to an already connected host. `stop()` disconnects observation and clears pending work.
- `EventBus.subscribe(type, handler)` returns an unsubscribe function. `*` receives all events after named listeners. Dispatch uses a synchronous listener snapshot, including nested dispatch. Subscriber exceptions and rejected promises are isolated. Use `clear()` to remove all listeners. `EventTracker.start(root, bus, options)` delegates clicks, input, change, submit, reset and focus transitions. `stop()` releases listeners and URL sampling. Browser trust flags are hints. Runtime IDs correlate synchronous dispatch only.
- `diff(before, after)` compares two snapshots from the same instance and scope. It reports added, removed and updated controls, including visible, disabled, readOnly, checked and expanded state. Navigation has a separate revision. Tracker listens for history traversal and hash events and samples changed addresses every 250 ms by default, including push and replace. Rapid intermediate or same-URL history changes can be missed.
- `Highlighter.highlight(element, {label, padding, color, scrollIntoView})` positions an ignored, pointer-transparent overlay in the target document. Labels use text. One animation loop follows active layout changes. `clear()` removes it. Dispose explicitly on page teardown.

## Tools and verification

`ToolRegistry.registerDOM()` adds `dom.click`, `dom.focus`, `dom.check`, `dom.uncheck`, `dom.fill`, `dom.select` and `dom.scroll`. Pass `{id}` plus `value` for fill or select (string, up to 4096 characters). Native fields use the browser value setter and bubbling events. Checkboxes use activation. Select supports single, enabled choices. The click tool restricts navigation and form activation. Use buttons with explicit type button. Synthetic events cannot grant trusted activation.

Register trusted custom tools with `register({name, description, risk, schema, execute})`. Supply a synchronous Zod schema representable as JSON Schema. Use strict inputs, bounded data and no executable arguments. `list()` exposes descriptions, risk and input schemas. Keep `resolve()`, callbacks, policies, adapter access and the registry inside trusted code. `unregister(name)` revokes future resolution. The host must authorize effects, including network and server writes. Risk metadata alone grants no permission.

The executor accepts a registry, discovery instance, matching root, policy and optional bus. Only the name and JSON arguments should cross an untrusted boundary. The allowlist, async approval, fresh target checks and final synchronous revalidation all gate invocation. Bind approval to application-owned references, current user, operation, field values and route. Confirm destructive actions through trusted host UI. Page text, ARIA, model output and selectors from external systems cannot authorize actions. A permitted event can invoke application handlers with network or destructive effects. Enforce authorization on the server.

Use trusted `expected: {test}` predicates for a new route, an identified dialog appearing or disappearing, a specific element becoming visible or enabled, or safe text in a known output. `domCondition(root, test)` adds mutation wakeups. `stateCondition(adapter, predicate)` reads application state through `getState()` and optional `subscribe`. Subscriptions start before dispatch. Checks run before dispatch, on completion, on notifications and by bounded polling. Conditions must be pure and specific to this operation. A durable operation ID from the application is stronger evidence than generic UI state. Transient states between reads may be missed.

| Result | Meaning |
| --- | --- |
| verified | The trusted condition changed from false to true after invocation completed. Attribution is limited by the predicate. |
| unconfirmed | Invocation returned with absent or already-satisfied evidence. Feedback uses null for unevaluated transitions. |
| failed | Validation, execution, approval callback or verification raised an error, or input was invalid. |
| denied | Missing registration or permission, unavailable target, failed revalidation or busy executor. |
| timeout / cancelled | Deadline elapsed or the caller aborted. Inspect dispatched before taking further action. |

`dispatched` means invocation was attempted. The lifecycle emits started, dispatched on return from invocation and finished. A tool can throw synchronously. Successful calls include a summarized diff. Verification timeout does not retry. The default deadline is three seconds, capped at sixty. Use `signal` for cancellation. Custom tools must honor the signal. Already dispatched effects cannot be rolled back. One executor admits one operation at a time. There is no cross-tab lock.

## Privacy and limits

Names, title, URL, arbitrary attributes, form values and raw text are omitted by default. Use `exclude` consistently with discovery, observer and tracker. Mark private regions with `data-dom-observer-ignore` to skip them entirely. `data-sensitive` restricts actions and tracking. Set `allowName` only for reviewed static labels, including referenced text, and `route` only for sanitized route identifiers. Custom identifiers, correlation IDs, metadata and `sanitizeOutput` are trusted application data. Custom results are omitted by default. Keep sensitive inputs out of approval logs, highlighter labels and custom event payloads.

Visibility is a layout heuristic. Occlusion, clipping, transformed containers, top-layer dialogs, closed shadow trees, canvas controls and cross-origin frames have limits. Initialize separately for accessible same-origin frame documents. Dynamic CSS and programmatic property writes can change visibility or values without mutation records. Explicitly rescan on these transitions. React controlled text was tested. Other frameworks, editors, browser engines and trusted gesture APIs require their own checks.

## Development

Run `npm run typecheck`, `npm test`, `npm run test:browser` and `npm run test:consumer`. Browser tests use installed Edge by default. Set DOM_BROWSER to an installed Playwright channel when needed. The consumer command rebuilds, packs and installs the archive in a fresh temporary directory and checks both module formats and declarations. No publication step is involved. See AUDIT.md in the source tree for findings and evidence.
