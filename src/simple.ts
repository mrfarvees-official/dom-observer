import { DOMDiscovery } from "./core/discovery";
import { DOMObserver } from "./core/observer";
import type { Root } from "./core/scanner";
import type { PrivacyOptions } from "./extractor/semantic";
import { EventBus } from "./events/event-bus";
import { EventTracker } from "./tracker";
import type { EventHandler, RuntimeEvents } from "./contracts/event";
import { Highlighter, type HighlightOptions } from "./highlighter";
import { ToolRegistry } from "./tool-execution/registry";
import { ToolExecutor, type ExecutionPolicy, type ExecutionOptions } from "./tool-execution/executor";
import type { ElementAction } from "./types/element";
import type { DOMSnapshot } from "./types/snapshot";
import { startTour, type TourOptions, type TourStep } from "./tour";

export interface ObserverOptions {
    privacy?: PrivacyOptions;
    theme?: TourOptions;
    debounceMs?: number;
}

export type Target = string | Element | null;
const noop = () => {};
function browser() {
    if (typeof document === "undefined") throw Error("Start DOM Observer after mounting in a browser");
    return document;
}

function find(target: Target) {
    if (typeof target !== "string") return target;
    const element = browser().querySelector(target);
    if (!element) throw Error("DOM Observer could not find the target");
    return element;
}

export function createObserver(options: ObserverOptions = {}) {
    const { privacy, theme, debounceMs } = options;
    return {
        scan(root: Root = browser()) {
            return new DOMDiscovery(privacy).discover(root);
        },
        observe(root: Root | null, callback: (snapshot: DOMSnapshot) => void) {
            if (!root) return noop;
            const discovery = new DOMDiscovery(privacy);
            const observer = new DOMObserver();
            const scan = () => callback(discovery.discover(root));
            const stop = () => {
                observer.stop();
                discovery.clear();
            };
            try {
                observer.start(root, scan, debounceMs, privacy?.exclude);
                scan();
            } catch (error) {
                stop();
                throw error;
            }
            return stop;
        },
        track(root: Root | null, handler: EventHandler<RuntimeEvents[keyof RuntimeEvents]>) {
            if (!root) return noop;
            const tracker = new EventTracker();
            const bus = new EventBus();
            bus.subscribe("*", handler);
            tracker.start(root, bus, { exclude: privacy?.exclude });
            return () => {
                tracker.stop();
                bus.clear();
            };
        },
        highlight(target: Target, label?: string, style?: HighlightOptions) {
            const el = find(target);
            if (!el) return noop;
            const light = new Highlighter();
            light.highlight(el, {
                ...theme?.highlight,
                ...style,
                label: label ?? style?.label ?? theme?.highlight?.label,
            });
            return () => light.clear();
        },
        tour(steps: readonly TourStep[], overrides: TourOptions = {}) {
            return startTour(browser(), steps, {
                highlight: { ...theme?.highlight, ...overrides.highlight },
                backdrop: { ...theme?.backdrop, ...overrides.backdrop },
                tooltip: { ...theme?.tooltip, ...overrides.tooltip },
                interaction: overrides.interaction ?? theme?.interaction,
            });
        },
        tools(root: Root, policy: ExecutionPolicy) {
            const discovery = new DOMDiscovery(privacy);
            const registry = new ToolRegistry();
            registry.registerDOM();
            const executor = new ToolExecutor(registry, discovery, root, policy);
            return {
                scan: () => discovery.discover(root),
                list: () => registry.list(),
                run(action: ElementAction, target: Target, value?: string, options?: ExecutionOptions) {
                    const element = find(target);
                    const id = discovery
                        .discover(root)
                        .elements.find((item) => discovery.resolve(item.id) === element)?.id;
                    return executor.execute(
                        "dom." + action,
                        value === undefined ? { id } : { id, value },
                        options,
                    );
                },
                execute: executor.execute.bind(executor),
                clear: () => discovery.clear(),
            };
        },
    };
}

export const dom = createObserver();
