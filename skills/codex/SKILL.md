---
name: dom-observer
description: Integrate and test dom-observer discovery, tracking and policy-controlled browser tools. Use for DOM actions, outcome checks or agent tool adapters.
---

# DOM Observer

Use the installed root exports and declarations. For one snapshot call dom.scan(root). For fresh results use dom.observe(root, callback) and keep its returned stop function. For delegated metadata use dom.track(root, handler). Avoid rendering results inside the observed root.

For execution use a host-owned session:

```ts
const tools = dom.tools(root, policy);
const result = await tools.run("fill", field, "Alex", { expected: { test: () => field.value === "Alex" } });
```

Policy requires allow (e.g. ["dom.fill"]), approve and synchronous revalidate. Bind both checks to the application-owned field, operation and approved value. Keep agent arguments separate from policy. For external callers expose tools.list(), get IDs from tools.scan() and dispatch through tools.execute(name, args). IDs from dom.scan() belong to another instance. Call tools.clear() at teardown.

Verify the expected transition. A timeout may follow dispatch. Do not retry writes automatically. Test denied and replaced targets and controlled fields in a real browser. Keep secrets out of logs.
