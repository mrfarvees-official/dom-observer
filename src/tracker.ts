import { excluded, interactive, type Root } from "./core/scanner";
import type { EventBus } from "./events/event-bus";

export interface Correlation {
    executionId: string;
    correlationId: string;
}

const active = new WeakMap<Element, Correlation>();

export function duringDispatch<T>(element: Element, context: Correlation, action: () => T): T {
    active.set(element, context);
    try {
        return action();
    } finally {
        active.delete(element);
    }
}

export class EventTracker {
    private cleanup?: () => void;

    start(
        root: Root,
        bus: EventBus,
        options: {
            exclude?: (element: Element) => boolean;
            identify?: (element: Element) => string | undefined;
            interval?: number;
        } = {},
    ): void {
        this.stop();
        const view = (root.ownerDocument ?? (root as Document)).defaultView;
        const track = (event: Event) => {
            const path = event
                .composedPath()
                .filter((node): node is Element => "nodeType" in node && node.nodeType === 1);
            if (
                !path[0] ||
                excluded(path[0], options.exclude) ||
                path.some((el) =>
                    el.matches(
                        "[data-dom-observer-ignore],[data-sensitive],input[type=password],input[type=file],[autocomplete]",
                    ),
                )
            )
                return;
            const target = path.find((el) => el.matches(interactive)) ?? path[0];
            if (!target) return;
            const context = active.get(target);
            bus.emit(
                "interaction",
                "tracker",
                {
                    kind: event.type,
                    trusted: event.isTrusted,
                    elementId: options.identify?.(target),
                    executionId: context?.executionId,
                },
                context?.correlationId,
            );
        };
        const events = ["click", "input", "change", "submit", "focusin", "focusout", "reset"];
        for (const type of events) root.addEventListener(type, track, true);
        let href = view?.location.href;
        const navigate = (event?: Event) => {
            if (view?.location.href === href && !event) return;
            href = view?.location.href;
            bus.emit("navigation", "tracker", { kind: event?.type ?? "route" });
        };
        view?.addEventListener("popstate", navigate);
        view?.addEventListener("hashchange", navigate);
        const timer = view?.setInterval(navigate, Math.max(50, options.interval ?? 250));
        this.cleanup = () => {
            for (const type of events) root.removeEventListener(type, track, true);
            view?.removeEventListener("popstate", navigate);
            view?.removeEventListener("hashchange", navigate);
            view?.clearInterval(timer);
        };
    }

    stop(): void {
        this.cleanup?.();
        this.cleanup = undefined;
    }
}
