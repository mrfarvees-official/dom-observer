import { excluded, walk, type Root } from "./scanner";

export class DOMObserver {
    private observer?: MutationObserver;
    private timer?: ReturnType<typeof setTimeout>;

    start(root: Root, callback: () => void, debounceMs = 100, exclude?: (el: Element) => boolean): void {
        this.stop();
        const options = { childList: true, subtree: true, attributes: true, characterData: true };
        const attach = (tree: Root) => {
            observer.observe(tree, options);
            walk(
                tree,
                () => {},
                (shadow) => observer.observe(shadow, options),
                exclude,
            );
        };
        let prune = false;
        const observer = new MutationObserver((records) => {
            let dirty = false;
            for (const record of records) {
                if (
                    excluded(record.target, exclude) &&
                    record.attributeName !== "data-dom-observer-ignore"
                )
                    continue;
                if (record.type !== "childList") {
                    dirty = true;
                    continue;
                }
                for (const node of record.addedNodes) {
                    if (excluded(node, exclude)) continue;
                    dirty = true;
                    if (node.nodeType === 1) attachShadows(node as Element);
                }
                for (const node of record.removedNodes) {
                    if (excluded(node, exclude)) continue;
                    dirty = true;
                    if (node.nodeType === 1 && ((node as Element).shadowRoot || node.hasChildNodes()))
                        prune = true;
                }
            }
            if (!dirty || this.timer !== undefined) return;
            this.timer = setTimeout(() => {
                this.timer = undefined;
                if (prune) {
                    observer.disconnect();
                    attach(root);
                    prune = false;
                }
                callback();
            }, debounceMs);
        });
        function attachShadows(element: Element) {
            walk(
                element,
                () => {},
                (shadow) => observer.observe(shadow, options),
                exclude,
            );
        }
        this.observer = observer;
        attach(root);
    }

    stop(): void {
        this.observer?.disconnect();
        clearTimeout(this.timer);
        this.timer = this.observer = undefined;
    }
}
