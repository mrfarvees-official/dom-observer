---
name: dom-observer
description: Implement dom-observer highlights and guided forms in React or Next.js. Use when adding browser tours, target-only interactions or shared overlay styling.
---

# DOM Observer

Find the mounted Client Component that owns the form. Reuse the project's configured observer. If absent, import { dom } from "@mrfarvees-official/dom-observer". Place this in the component:

```tsx
useEffect(() => dom.tour([["#name", "Enter your name"], ["#save", "Save changes"]]), []);
```

Choose stable, visible targets. Use { interaction: "target" } as the second argument only if the field should be usable. Default explanation mode blocks background controls. Start after conditional targets render. Missing steps end the tour. Avoid nested modals.

For one outline return dom.highlight(element, "Save", { color: "var(--accent)" }) from the effect. Share createObserver({theme:{highlight:{padding:5}, backdrop:{blur:1}, tooltip:{className:"tour-card"}}}) across pages. Define color variables on the document. Check Escape, Back, Finish, focus restoration and React remounts in a browser.
