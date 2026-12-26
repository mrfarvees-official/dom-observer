---
name: dom-observer
description: Use dom-observer in browser apps for live discovery, mutation feedback, event tracking and privacy-aware UI inspection.
---

# DOM Observer

Start after the browser mounts. Reuse the app's observer instance. For a new one:

```ts
import { createObserver, diff } from "@mrfarvees-official/dom-observer";
const ui = createObserver({ privacy: { exclude: el => el.hasAttribute("data-private") } });
let previous: ReturnType<typeof ui.scan> | undefined;
const stop = ui.observe(root, current => {
    const changes = previous && diff(previous, current);
    previous = current;
    if (changes) renderCounts(changes.added.length, changes.removed.length);
});
```

Render outside root. Call stop on disposal. For event metadata use ui.track(root, event => report(event.type)) and retain its separate cleanup. Never forward raw values, URLs, accessible labels or private form contents. Use data-dom-observer-ignore to exclude regions.

Check that new controls appear once, removed nodes disappear and listeners stop after navigation. Use browser tests for layout and focus.
