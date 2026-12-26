import type { HighlightOptions } from "./highlighter";

export type TourStep = readonly [target: string | Element, explanation: string];
export interface TourOptions {
    highlight?: HighlightOptions;
    backdrop?: { blur?: number; color?: string };
    tooltip?: { className?: string; background?: string; color?: string };
    interaction?: "target" | "explain";
}

const active = new WeakMap<Document, () => void>();

export function startTour(doc: Document, steps: readonly TourStep[], options: TourOptions) {
    if (!steps.length) return () => {};
    active.get(doc)?.();
    const view = doc.defaultView;
    if (!view || !doc.body) throw Error("Mount the tour after the document loads");
    const previous = doc.activeElement;
    const host = doc.createElement("div");
    host.setAttribute("data-dom-observer-ignore", "");
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const blocks = Array.from({ length: 4 }, () => {
        const block = doc.createElement("div");
        block.style.cssText = "position:absolute;pointer-events:auto";
        block.style.backgroundColor = options.backdrop?.color ?? "rgba(15,23,42,.40)";
        block.style.backdropFilter = "blur(" + Math.max(0, options.backdrop?.blur ?? 5) + "px)";
        host.append(block);
        return block;
    });
    const outline = doc.createElement("div");
    outline.style.cssText = "position:absolute;border:3px solid;border-radius:8px;box-sizing:border-box";
    outline.style.borderColor = options.highlight?.color ?? "#2563eb";
    host.append(outline);
    const card = doc.createElement("div");
    card.className = options.tooltip?.className ?? "";
    card.setAttribute("role", "dialog");
    card.style.cssText =
        "position:absolute;pointer-events:auto;box-sizing:border-box;max-height:90vh;overflow:auto;width:min(340px,94vw);padding:18px;border-radius:12px;background:white;color:#17243a;box-shadow:0 8px 35px #0003;font:16px/1.5 system-ui";
    if (options.tooltip?.background) card.style.backgroundColor = options.tooltip.background;
    if (options.tooltip?.color) card.style.color = options.tooltip.color;
    const message = doc.createElement("p");
    message.style.margin = "0 0 14px";
    card.append(message);
    host.append(card);
    const controller = new AbortController();
    function button(text: string, click: () => void) {
        const el = doc.createElement("button");
        el.type = "button";
        el.textContent = text;
        el.style.cssText =
            "cursor:pointer;margin-right:10px;padding:5px 10px;border:1px solid;border-radius:6px";
        el.addEventListener("click", click, { signal: controller.signal });
        card.append(el);
        return el;
    }
    let index = 0;
    const back = button("Back", () => show(index - 1));
    const next = button("Next", () => show(index + 1));
    button("Close", stop);
    let target: Element;
    let frame = 0;
    const inert = new Set<Element>();
    function restore() {
        for (const el of inert) el.removeAttribute("inert");
        inert.clear();
    }
    function stop() {
        if (controller.signal.aborted) return;
        controller.abort();
        view?.cancelAnimationFrame(frame);
        restore();
        host.remove();
        active.delete(doc);
        if (previous instanceof HTMLElement && previous.isConnected)
            previous.focus({ preventScroll: true });
    }
    function isolate() {
        const interactive = options.interaction === "target";
        let child: Element | null = interactive ? target : null;
        for (
            let parent: Element | null = child?.parentElement ?? doc.body;
            parent;
            parent = parent.parentElement
        ) {
            for (const sibling of parent.children) {
                if (sibling === child || sibling === host || sibling.hasAttribute("inert")) continue;
                sibling.setAttribute("inert", "");
                inert.add(sibling);
            }
            if (parent === doc.body) break;
            child = parent;
        }
    }
    function show(position: number) {
        if (position < 0 || position >= steps.length) return stop();
        const [selector, text] = steps[position];
        const el = typeof selector === "string" ? doc.querySelector(selector) : selector;
        if (!el || el === doc.body || !doc.body.contains(el) || host.contains(el)) return stop();
        restore();
        index = position;
        target = el;
        message.textContent = text;
        card.setAttribute("aria-label", text);
        back.disabled = index === 0;
        next.textContent = index === steps.length - 1 ? "Finish" : "Next";
        if (options.highlight?.scrollIntoView !== false)
            el.scrollIntoView({ block: "center", behavior: "instant" });
        isolate();
        next.focus({ preventScroll: true });
    }
    let lastBounds = "";
    function update() {
        if (!target.isConnected || !host.isConnected) return stop();
        const rect = target.getBoundingClientRect();
        const bounds = [
            rect.left,
            rect.top,
            rect.width,
            rect.height,
            card.offsetHeight,
            card.offsetWidth,
            doc.documentElement.clientWidth,
            doc.documentElement.clientHeight,
        ].join();
        frame = view!.requestAnimationFrame(update);
        if (bounds === lastBounds) return;
        lastBounds = bounds;
        const pad = Math.max(0, options.highlight?.padding ?? 5);
        const x = Math.max(0, rect.left - pad),
            y = Math.max(0, rect.top - pad);
        const right = Math.min(doc.documentElement.clientWidth, rect.right + pad);
        const bottom = Math.min(doc.documentElement.clientHeight, rect.bottom + pad);
        const boxes = [
            [0, 0, "100%", y + "px"],
            [0, bottom, "100%", "calc(100% - " + bottom + "px)"],
            [0, y, x + "px", bottom - y + "px"],
            [right, y, "calc(100% - " + right + "px)", bottom - y + "px"],
            [x, y, right - x + "px", bottom - y + "px"],
        ] as const;
        [...blocks, outline].forEach((el, i) => {
            const [left, top, width, height] = boxes[i];
            Object.assign(el.style, { left: left + "px", top: top + "px", width, height });
        });
        const top =
            bottom + 12 + card.offsetHeight < doc.documentElement.clientHeight
                ? bottom + 12
                : Math.max(0, y - card.offsetHeight - 12);
        card.style.top = top + "px";
        card.style.left =
            Math.max(0, Math.min(x, doc.documentElement.clientWidth - card.offsetWidth)) + "px";
    }
    doc.addEventListener(
        "keydown",
        (event) => {
            if (event.key === "Escape") stop();
        },
        { signal: controller.signal },
    );
    doc.body.append(host);
    active.set(doc, stop);
    try {
        show(0);
        if (!controller.signal.aborted) update();
    } catch (error) {
        stop();
        throw error;
    }
    return stop;
}
