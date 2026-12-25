export interface HighlightOptions {
    padding?: number;
    label?: string;
    color?: string;
    scrollIntoView?: boolean;
}

export class Highlighter {
    private cleanup?: () => void;

    highlight(element: Element, options: HighlightOptions = {}): void {
        this.clear();
        const doc = element.ownerDocument;
        const view = doc.defaultView;
        if (!view || !element.isConnected || !doc.body) return;
        if (options.scrollIntoView) element.scrollIntoView({ block: "center", behavior: "instant" });
        const overlay = doc.createElement("div");
        overlay.setAttribute("data-dom-observer-ignore", "");
        overlay.setAttribute("aria-hidden", "true");
        const color = options.color ?? "#3b82f6";
        overlay.style.cssText =
            "all:initial;position:fixed;pointer-events:none!important;z-index:2147483647;box-sizing:border-box;border:2px solid;border-radius:6px";
        overlay.style.borderColor = color;
        if (options.label) {
            const label = doc.createElement("span");
            label.textContent = options.label;
            label.style.cssText =
                "position:absolute;top:100%;left:0;padding:6px;color:white;white-space:nowrap;pointer-events:none";
            label.style.backgroundColor = color;
            overlay.attachShadow({ mode: "closed" }).append(label);
        }
        doc.body.append(overlay);
        let frame: number;
        let last = "";
        const update = () => {
            if (!element.isConnected || !overlay.isConnected || element.ownerDocument !== doc) {
                this.clear();
                return;
            }
            const rect = element.getBoundingClientRect();
            const padding = rect.width && rect.height ? Math.max(0, options.padding ?? 0) : 0;
            const left = rect.left - padding;
            const top = rect.top - padding;
            const width = rect.width + 2 * padding;
            const height = rect.height + 2 * padding;
            const bounds = [left, top, width, height].join();
            if (bounds !== last) {
                last = bounds;
                Object.assign(overlay.style, {
                    left: left + "px",
                    top: top + "px",
                    width: width + "px",
                    height: height + "px",
                    display: width && height ? "block" : "none",
                });
            }
            frame = view.requestAnimationFrame(update);
        };
        this.cleanup = () => {
            view.cancelAnimationFrame(frame);
            overlay.remove();
        };
        update();
    }

    clear(): void {
        this.cleanup?.();
        this.cleanup = undefined;
    }
}
