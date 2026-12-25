import { z } from "zod";
import type { ElementAction } from "../types/element";
import type { Correlation } from "../tracker";

export interface ToolContext extends Correlation {
    signal: AbortSignal;
    element?: Element;
}

export interface Tool<I, O> {
    name: string;
    description: string;
    schema: z.ZodType<I>;
    risk: "read" | "write" | "destructive";
    execute: (input: I, context: ToolContext) => O | Promise<O>;
}

export interface RegisteredTool {
    risk: Tool<unknown, unknown>["risk"];
    name: string;
    description: string;
    schema: z.ZodType;
    action?: ElementAction;
    prepare: (input: unknown) =>
        | {
              input: unknown;
              invoke: (context: ToolContext) => unknown;
          }
        | undefined;
}

const target = z.strictObject({ id: z.string().min(1).max(128) });
const field = target.extend({ value: z.string().max(4096) });

export class ToolRegistry {
    private tools = new Map<string, RegisteredTool>();

    register<I, O>(tool: Tool<I, O>): void {
        if (tool.name.startsWith("dom.")) throw Error("Reserved namespace");
        this.add(tool);
    }

    private add<I, O>(tool: Tool<I, O>, action?: ElementAction): void {
        const { name, description, schema, execute, risk } = tool;
        if (!/^[a-z][a-z0-9_.-]{0,63}$/.test(name) || this.tools.has(name))
            throw Error("Invalid or duplicate tool");
        this.tools.set(
            name,
            Object.freeze({
                name,
                description,
                schema,
                action,
                risk,
                prepare(input: unknown) {
                    const parsed = schema.safeParse(input);
                    if (!parsed.success) return;
                    return {
                        input: parsed.data,
                        invoke: (context: ToolContext) => execute(parsed.data, context),
                    };
                },
            }),
        );
    }

    registerDOM(): void {
        const actions: ElementAction[] = [
            "click",
            "focus",
            "check",
            "uncheck",
            "fill",
            "select",
            "scroll",
        ];
        if (actions.some((action) => this.tools.has("dom." + action))) throw Error("Duplicate DOM tool");
        for (const action of actions) {
            this.add(
                {
                    name: "dom." + action,
                    description: "DOM " + action,
                    schema: action === "fill" || action === "select" ? field : target,
                    risk: action === "click" ? "destructive" : "write",
                    execute: (args, { element }) => {
                        if (!element) throw Error("Missing target");
                        dispatch(
                            element,
                            action,
                            "value" in args && typeof args.value === "string" ? args.value : "",
                        );
                    },
                },
                action,
            );
        }
    }

    resolve(name: string) {
        return this.tools.get(name);
    }

    list() {
        return Array.from(this.tools.values(), ({ name, description, schema, risk }) => ({
            name,
            description,
            risk,
            inputSchema: z.toJSONSchema(schema, { io: "input" }),
        }));
    }

    unregister(name: string): void {
        this.tools.delete(name);
    }
}

function dispatch(el: Element, action: ElementAction, value: string): void {
    const view = el.ownerDocument.defaultView;
    if (!view || !(el instanceof view.HTMLElement)) throw Error("Unsupported target");
    switch (action) {
        case "click": {
            if (
                el.closest("a,area,[formaction]") ||
                el.matches("button:not([type=button]),[popovertarget]")
            ) {
                throw Error("Unsafe activation");
            }
            el.click();
            return;
        }
        case "check":
        case "uncheck":
            if (!(el instanceof view.HTMLInputElement) || el.type !== "checkbox")
                throw Error("Unsupported checkbox");
            if (el.checked !== (action === "check")) el.click();
            return;
        case "focus":
            el.focus();
            return;
        case "scroll":
            el.scrollIntoView({ block: "center", behavior: "instant" });
            return;
        case "select":
            if (!(el instanceof view.HTMLSelectElement)) throw Error("Unsupported select");
            const option = Array.from(el.options).find((option) => option.value === value);
            if (!option || option.matches(":disabled")) {
                throw Error("Unavailable option");
            }
            el.value = value;
            break;
        case "fill": {
            const prototype =
                el instanceof view.HTMLTextAreaElement
                    ? view.HTMLTextAreaElement.prototype
                    : view.HTMLInputElement.prototype;
            const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
            if (!setter) throw Error("Unsupported field");
            setter.call(el, value);
            break;
        }
    }
    el.dispatchEvent(new view.Event("input", { bubbles: true, composed: true }));
    if (el.isConnected) el.dispatchEvent(new view.Event("change", { bubbles: true }));
}
