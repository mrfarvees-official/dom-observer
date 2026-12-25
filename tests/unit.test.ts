// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { DOMDiscovery } from "../src/core/discovery";
import { EventBus } from "../src/events/event-bus";
import { EventTracker } from "../src/tracker";
import { diff } from "../src/state-feedback/differ";
import { DOMObserver } from "../src/core/observer";

it("preserves identity across moves and rejects replacements and other instances", () => {
    document.body.innerHTML = "<button>secret</button>";
    const discovery = new DOMDiscovery();
    const node = document.body.firstElementChild!;
    const before = discovery.discover(document);
    const id = before.elements[0].id;
    expect(new DOMDiscovery().discover(document).elements[0].id).not.toBe(id);
    node.remove();
    expect(discovery.resolve(id)).toBeUndefined();
    document.body.append(node);
    expect(discovery.discover(document).elements[0].id).toBe(id);
    node.replaceWith(node.cloneNode(true));
    const after = discovery.discover(document);
    expect(discovery.resolve(id)).toBeUndefined();
    expect(diff(before, after).added).toHaveLength(1);
    expect(diff(before, after).removed[0].id).toBe(id);
});

it("filters secrets and recognizes readonly and fieldset disability", () => {
    document.body.innerHTML =
        '<h2 role="secret">secret</h2><input readonly value="secret"><fieldset disabled><button id="secret"></button></fieldset><input type=password aria-label=secret><div data-dom-observer-ignore><button></button></div>';
    const discovery = new DOMDiscovery();
    const snapshot = discovery.discover(document);
    expect(snapshot.elements).toHaveLength(5);
    expect(snapshot.elements[0].interactive).toBe(false);
    expect(snapshot.elements[1].readOnly).toBe(true);
    expect(snapshot.elements[3].disabled).toBe(true);
    expect(JSON.stringify(snapshot)).not.toContain("secret");
    document.querySelector("input")!.disabled = true;
    expect(diff(snapshot, discovery.discover(document)).updated).toHaveLength(1);
});

it("isolates failures and supports nested emits", () => {
    const bus = new EventBus<{ message: number }>();
    const seen: number[] = [];
    bus.subscribe("message", () => {
        throw Error();
    });
    const off = bus.subscribe("message", (event) => {
        seen.push(event.payload);
        if (event.payload === 1) bus.emit("message", "test", 2);
    });
    bus.subscribe("*", async () => {
        throw Error();
    });
    bus.emit("message", "test", 1);
    off();
    bus.emit("message", "test", 3);
    expect(seen).toEqual([1, 2]);
});

it("delegates nested targets once and omits input contents", () => {
    const tracker = new EventTracker();
    const bus = new EventBus();
    const events = vi.fn();
    bus.subscribe("interaction", events);
    tracker.start(document, bus);
    tracker.start(document, bus, { identify: (el) => el.localName });
    document.body.innerHTML = "<button><span>secret</span></button><input value=secret>";
    document.querySelector("span")!.click();
    document.querySelector("input")!.dispatchEvent(new Event("input", { bubbles: true }));
    tracker.stop();
    document.querySelector("span")!.click();
    expect(events).toHaveBeenCalledTimes(2);
    expect(events.mock.calls[0][0].payload.elementId).toBe("button");
    expect(JSON.stringify(events.mock.calls)).not.toContain("secret");
});

it("batches shadow mutations and cancels pending callbacks", async () => {
    const observer = new DOMObserver();
    const changed = vi.fn();
    document.body.innerHTML = "<div></div>";
    const shadow = document.querySelector("div")!.attachShadow({ mode: "open" });
    observer.start(document, changed, 0);
    shadow.innerHTML = "<button></button>";
    shadow.firstElementChild!.setAttribute("disabled", "");
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    shadow.innerHTML = "";
    await Promise.resolve();
    observer.stop();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(changed).toHaveBeenCalledOnce();
});

import { z } from "zod";
import { ToolRegistry, ToolExecutor, stateCondition } from "../src/index";

function fixture(execute = vi.fn(), approve: () => boolean | Promise<boolean> = () => true) {
    document.body.innerHTML = "<button></button>";
    const registry = new ToolRegistry();
    const bus = new EventBus();
    const tool = {
        name: "app.save",
        description: "Save",
        risk: "write" as const,
        schema: z.strictObject({ key: z.string() }),
        execute,
    };
    registry.register(tool);
    const policy = { allow: [tool.name], approve, revalidate: () => true };
    const executor = new ToolExecutor(registry, new DOMDiscovery(), document, policy, bus);
    return { registry, bus, tool, executor, policy, execute };
}
const args = { key: "private" };

it("rejects duplicates, unknown names, removed tools and unexpected keys", async () => {
    const { registry, tool, executor, execute } = fixture();
    expect(() => registry.register(tool)).toThrow();
    expect(registry.list()[0].inputSchema.type).toBe("object");
    expect(JSON.stringify(registry.list())).not.toContain("execute");
    expect((await executor.execute("eval", args)).status).toBe("denied");
    expect((await executor.execute(tool.name, { ...args, code: "secret" })).error).toBe(
        "invalid_arguments",
    );
    registry.unregister(tool.name);
    expect((await executor.execute(tool.name, args)).status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
});

it("checks allowlist and approval again before dispatch", async () => {
    const { tool, executor, policy, execute } = fixture();
    policy.allow = [];
    expect((await executor.execute(tool.name, args)).status).toBe("denied");
    policy.allow = [tool.name];
    policy.approve = vi.fn(() => false);
    expect((await executor.execute(tool.name, args)).status).toBe("denied");
    policy.approve = vi.fn(() => true);
    policy.revalidate = () => false;
    expect((await executor.execute(tool.name, args)).status).toBe("denied");
    expect(execute).not.toHaveBeenCalled();
});

it("redacts thrown errors and emits lifecycle without arguments", async () => {
    const { tool, executor, bus } = fixture(
        vi.fn(() => {
            throw Error("private");
        }),
    );
    const events: unknown[] = [];
    bus.subscribe("execution", () => {
        throw Error();
    });
    bus.subscribe("execution", (e) => events.push(e));
    const result = await executor.execute(tool.name, args);
    expect(result.status).toBe("failed");
    expect(events).toHaveLength(2);
    expect(JSON.stringify([result, events])).not.toContain("private");
});

it("distinguishes dispatch and preexisting state from a new verified transition", async () => {
    let saved = false;
    const stop = vi.fn();
    const expected = stateCondition(
        { name: "save", getState: async () => saved, subscribe: () => stop },
        (value) => value,
    );
    const { tool, executor } = fixture(
        vi.fn(() => {
            saved = true;
        }),
    );
    expect((await executor.execute(tool.name, args)).status).toBe("unconfirmed");
    expect((await executor.execute(tool.name, args, { expected })).status).toBe("unconfirmed");
    saved = false;
    expect((await executor.execute(tool.name, args, { expected })).status).toBe("verified");
    expect(stop).toHaveBeenCalledTimes(2);
});

it("times out unrelated mutations once and releases adapter subscriptions", async () => {
    const stop = vi.fn();
    const { tool, executor, execute } = fixture(
        vi.fn(() => document.body.append(document.createElement("input"))),
    );
    const result = await executor.execute(tool.name, args, {
        timeoutMs: 100,
        expected: { test: () => !!document.querySelector("dialog"), subscribe: () => stop },
    });
    expect(result.status).toBe("timeout");
    expect(result.dispatched).toBe(true);
    expect(execute).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
});

it("cancels pending approval and prevents overlapping operations", async () => {
    const { tool, executor, execute } = fixture(vi.fn(), () => new Promise<boolean>(() => {}));
    const controller = new AbortController();
    const first = executor.execute(tool.name, args, { signal: controller.signal });
    expect((await executor.execute(tool.name, args)).error).toBe("busy");
    controller.abort();
    expect((await first).status).toBe("cancelled");
    expect(execute).not.toHaveBeenCalled();
});

it("bounds unresponsive tools and handles failing adapters", async () => {
    const { tool, executor, execute } = fixture(vi.fn(() => new Promise(() => {})));
    const failed = await executor.execute(tool.name, args, {
        expected: {
            test: async () => {
                throw Error("secret");
            },
        },
    });
    expect(failed.status).toBe("failed");
    expect(failed.dispatched).toBe(false);
    expect((await executor.execute(tool.name, args, { timeoutMs: 100 })).status).toBe("timeout");
    expect(execute).toHaveBeenCalledOnce();
});

it("requires explicit application filtering before exposing custom output", async () => {
    const { tool, executor } = fixture(vi.fn(() => ({ session: "private" })));
    const result = await executor.execute(tool.name, args);
    expect(result.status).toBe("unconfirmed");
    expect(JSON.stringify(result)).not.toContain("private");
});
