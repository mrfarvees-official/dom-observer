export interface DiscoveredElement extends ElementState {
    interactive: boolean;
    tag: string;
    role: string | null;
    name: string;
    type: string | null;

    attributes: Record<string, string>;

    actions: ElementAction[];
}

export type ElementAction = "click" | "fill" | "select" | "check" | "uncheck" | "focus" | "scroll";

export interface ElementState {
    id: string;
    visible: boolean;
    readOnly: boolean;
    disabled: boolean;
    checked?: boolean;
    expanded?: boolean;
}

export interface StateDiff {
    added: ElementState[];
    removed: ElementState[];
    updated: {
        before: ElementState;
        after: ElementState;
    }[];
    navigationChanged: boolean;
}

export interface StateAdapter<T = unknown> {
    name: string;

    getState(): T | Promise<T>;

    subscribe?(callback: (state: T) => void): () => void;
}

export type { HighlightOptions } from "../highlighter";
export type { Tool, ToolContext } from "../tool-execution/registry";
export type { ExecutionResult } from "../tool-execution/executor";
