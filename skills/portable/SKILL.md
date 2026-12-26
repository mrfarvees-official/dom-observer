---
name: dom-observer
description: Use dom-observer to add browser interaction, highlights, guided tours and approved DOM actions to a host application.
---

# DOM Observer

Import { dom } from "@mrfarvees-official/dom-observer" after installing version 1.1.1 or compatible. Call browser helpers after mount. Use dom.scan(document) for context, dom.observe(root, callback) for live snapshots, dom.track(root, callback) for metadata and dom.highlight("#save", "Save changes") for a visual cue. Use dom.tour([["#name", "Name"], ["#save", "Save"]]) for a walkthrough. Return each live helper's cleanup function on teardown.

Prefer createObserver({theme:{highlight:{color:"#2563eb"}}}) for a shared project theme. Exclude private regions. Use dom.tools(root, policy) only with explicit host allowlisting, approval and revalidation. Dispatch known tools by ID from the same session. Verify specific application outcomes before reporting success. Keep executable code, selectors and authorization under host control. Test rendering in a real browser.
