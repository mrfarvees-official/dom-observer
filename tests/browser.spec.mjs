import { test, expect } from "@playwright/test";
import { build } from "esbuild";

test.use({ channel: process.env.DOM_BROWSER || "msedge" });
let bundle;
test.beforeAll(async () => {
    const result = await build({
        stdin: {
            contents: `export * from "./dist/index.mjs";
            export * as React from "react";
            export {createRoot} from "react-dom/client";`,
            resolveDir: process.cwd(),
        },
        bundle: true,
        write: false,
        format: "iife",
        globalName: "lib",
        platform: "browser",
        define: { "process.env.NODE_ENV": '"production"' },
    });
    bundle = result.outputFiles[0].text;
});
test.beforeEach(async ({ page }) => {
    await page.route("http://localhost/**", (route) =>
        route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }),
    );
    await page.goto("http://localhost/");
    await page.addScriptTag({ content: bundle });
    await page.evaluate(() => {
        const discovery = new lib.DOMDiscovery();
        const registry = new lib.ToolRegistry();
        registry.registerDOM();
        const bus = new lib.EventBus();
        const tracker = new lib.EventTracker();
        const policy = {
            allow: registry.list().map((tool) => tool.name),
            approve: () => true,
            revalidate: () => true,
        };
        const executor = new lib.ToolExecutor(registry, discovery, document, policy, bus);
        Object.assign(window, {
            discovery,
            registry,
            bus,
            tracker,
            policy,
            executor,
            id: (el) =>
                discovery.discover(document).elements.find((item) => discovery.resolve(item.id) === el)
                    .id,
        });
    });
});

test("native controls, event correlation and specific outcomes", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML =
                "<input type=checkbox><select><option>A</option><option>B</option></select><button type=button>Run</button>";
            const input = document.querySelector("input");
            const select = document.querySelector("select");
            const button = document.querySelector("button");
            const events = [];
            tracker.start(document, bus);
            bus.subscribe("interaction", (event) => events.push(event));
            const result = await executor.execute(
                "dom.check",
                { id: id(input) },
                { expected: { test: () => input.checked } },
            );
            const selectResult = await executor.execute("dom.select", { id: id(select), value: "B" });
            await executor.execute("dom.focus", { id: id(button) });
            button.onclick = () => setTimeout(() => button.setAttribute("aria-expanded", "true"), 20);
            const click = await executor.execute(
                "dom.click",
                { id: id(button) },
                {
                    expected: lib.domCondition(
                        button,
                        () => button.getAttribute("aria-expanded") === "true",
                    ),
                },
            );
            tracker.stop();
            return [
                result.status,
                result.feedback.changes.updated.length,
                events[0].payload.executionId === result.executionId,
                select.value,
                selectResult.status,
                document.activeElement === button,
                click.status,
            ];
        }),
    ).toEqual(["verified", 1, true, "B", "unconfirmed", true, "verified"]);
});

test("React controlled field updates application state", async ({ page }) => {
    await page.evaluate(() => {
        const { createElement: h, useState } = lib.React;
        function App() {
            const [value, setValue] = useState("");
            return h(
                "main",
                null,
                h("input", { value, onChange: (e) => setValue(e.target.value) }),
                h("output", null, value),
            );
        }
        lib.createRoot(document.body).render(h(App));
    });
    await page.locator("input").waitFor();
    expect(
        await page.evaluate(async () => {
            const result = await executor.execute(
                "dom.fill",
                { id: id(document.querySelector("input")), value: "<b>test</b>" },
                {
                    expected: {
                        test: () => document.querySelector("output").textContent === "<b>test</b>",
                    },
                },
            );
            return [
                result.status,
                document.querySelectorAll("b").length,
                JSON.stringify(result).includes("<b>"),
            ];
        }),
    ).toEqual(["verified", 0, false]);
});

test("nested shadow updates, overlay isolation, scrolling and teardown", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            const pause = () => new Promise((resolve) => setTimeout(resolve, 80));
            document.body.innerHTML = '<div></div><div style="height:2000px"></div>';
            const observer = new lib.DOMObserver();
            let count = 0;
            observer.start(document, () => count++, 5);
            const host = document.createElement("div");
            const inner = document.createElement("div");
            host.attachShadow({ mode: "open" }).append(inner);
            const shadow = inner.attachShadow({ mode: "open" });
            document.body.prepend(host);
            await pause();
            shadow.innerHTML = '<button style="margin-top:200px">Test</button>';
            await pause();
            const target = shadow.firstElementChild;
            const elementId = id(target);
            const highlighter = new lib.Highlighter();
            highlighter.highlight(target, { label: "<img>" });
            highlighter.highlight(target, { label: "<img>" });
            scrollTo(0, 100);
            await pause();
            const overlay = document.querySelector("[data-dom-observer-ignore]");
            const result = [
                count,
                overlay.getBoundingClientRect().top === target.getBoundingClientRect().top,
                getComputedStyle(overlay).pointerEvents,
                discovery.discover(document).elements.length,
                discovery.resolve(elementId) === target,
            ];
            observer.stop();
            host.remove();
            await pause();
            return [...result, overlay.isConnected, count];
        }),
    ).toEqual([2, true, "none", 1, true, false, 2]);
});

test("route feedback tracks push, replace and hash without exporting URLs", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            const events = [];
            bus.subscribe("navigation", (e) => events.push(e));
            tracker.start(document, bus, { interval: 50 });
            const before = discovery.discover(document);
            history.pushState({}, "", "/next?token=private");
            await new Promise((r) => setTimeout(r, 150));
            const after = discovery.discover(document);
            history.replaceState({}, "", "/done");
            await new Promise((r) => setTimeout(r, 150));
            location.hash = "private";
            await new Promise((r) => setTimeout(r, 100));
            tracker.stop();
            return [
                events.length >= 3,
                lib.diff(before, after).navigationChanged,
                JSON.stringify([events, after]).includes("private"),
            ];
        }),
    ).toEqual([true, true, false]);
});

test("denies stale, hidden, inert, readonly, disabled and replaced targets after approval", async ({
    page,
}) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML =
                "<input hidden><input disabled><input readonly><div inert><input></div><input type=password><input><input>";
            const fields = [...document.querySelectorAll("input")];
            const ids = fields.map(id);
            fields[5].remove();
            policy.approve = async ({ element }) => {
                element.replaceWith(element.cloneNode());
                return true;
            };
            const statuses = [];
            for (const key of ids)
                statuses.push((await executor.execute("dom.fill", { id: key, value: "secret" })).status);
            return statuses;
        }),
    ).toEqual(Array(7).fill("denied"));
});

test("scopes IDs to roots and filters ignored and private targets", async ({ page }) => {
    expect(
        await page.evaluate(() => {
            document.body.innerHTML =
                '<section><button type=button aria-label="Safe">Text</button></section><div data-sensitive><input></div><div data-dom-observer-ignore><input></div>';
            const section = document.querySelector("section");
            const button = section.firstElementChild;
            const scan = new lib.DOMDiscovery({
                allowName: (el) => el === button,
                exclude: (el) => el.matches("[data-sensitive]"),
            });
            const snapshot = scan.discover(section);
            const key = snapshot.elements.find((el) => el.name === "Safe").id;
            document.body.append(button);
            const stale = scan.resolve(key);
            const elements = scan.discover(document).elements;
            return [stale === undefined, elements.length, elements.find((el) => el.id === key)?.visible];
        }),
    ).toEqual([true, 2, true]);
});

test("does not verify unrelated effects or repeat actions", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML = "<button type=button>Save</button>";
            const button = document.querySelector("button");
            let clicks = 0;
            button.onclick = () => {
                clicks++;
                document.body.append(document.createElement("h1"));
            };
            const args = { id: id(button) };
            const result = await executor.execute("dom.click", args, {
                timeoutMs: 200,
                expected: { test: () => !!document.querySelector("dialog") },
            });
            const invalid = await executor.execute("dom.click", { ...args, script: "ignored" });
            const cancel = new AbortController();
            const pending = executor.execute("dom.click", args, {
                signal: cancel.signal,
                expected: {
                    test: () => false,
                    subscribe: (notify) => {
                        const abort = () => cancel.abort();
                        button.addEventListener("click", abort, { once: true });
                        return () => button.removeEventListener("click", abort);
                    },
                },
            });
            const busy = await executor.execute("dom.click", args);
            const aborted = await pending;
            return [result.status, invalid.status, aborted.status, busy.error, clicks];
        }),
    ).toEqual(["timeout", "failed", "cancelled", "busy", 2]);
});

test("guards navigation, submit, invalid options and sensitive fields", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML =
                '<a href="/other">link</a><form><button>Submit</button></form><select><option disabled>X</option><option>Y</option></select><input autocomplete="cc-number">';
            const actions = [];
            for (const el of document.querySelectorAll("a,button"))
                actions.push((await executor.execute("dom.click", { id: id(el) })).status);
            actions.push(
                (
                    await executor.execute("dom.select", {
                        id: id(document.querySelector("select")),
                        value: "X",
                    })
                ).status,
            );
            actions.push(
                (
                    await executor.execute("dom.fill", {
                        id: id(document.querySelector("input")),
                        value: "private",
                    })
                ).status,
            );
            return [...actions, location.pathname];
        }),
    ).toEqual(["denied", "denied", "failed", "denied", "/"]);
});

test("reports a reproducible large-root sample", async ({ page }) => {
    const metrics = await page.evaluate(async () => {
        document.body.innerHTML = "<section><button type=button>Save</button><input></section>".repeat(
            1000,
        );
        const start = performance.now();
        const before = discovery.discover(document);
        const middle = performance.now();
        document.querySelector("button").disabled = true;
        const after = discovery.discover(document);
        const end = performance.now();
        const changes = lib.diff(before, after);
        const diffMs = performance.now() - end;
        return {
            count: before.elements.length,
            updated: changes.updated.length,
            firstMs: middle - start,
            secondMs: end - middle,
            diffMs,
        };
    });
    console.log("Discovery benchmark", JSON.stringify(metrics));
    expect(metrics.count).toBe(3000);
    expect(metrics.updated).toBe(1);
});

test("short helpers share styles and release their listeners", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML = '<section><button type="button">Demo</button></section>';
            const root = document.querySelector("section");
            const dom = lib.createObserver({ debounceMs: 0, theme: { highlight: { color: "red" } } });
            const counts = [],
                kinds = [];
            const controls = (snapshot) => snapshot.elements.filter(item => item.interactive).length;
            const stop = dom.observe(root, (s) => counts.push(controls(s)));
            const off = dom.track(root, (e) => kinds.push(e.payload.kind));
            const clear = dom.highlight("button", "Save");
            const color = document.querySelector("[data-dom-observer-ignore]").style.borderColor;
            clear();
            root.firstElementChild.click();
            root.append(document.createElement("input"));
            await new Promise((r) => setTimeout(r, 80));
            stop();
            off();
            root.firstElementChild.click();
            root.append(document.createElement("input"));
            await new Promise((r) => setTimeout(r, 80));
            return [counts, kinds, color, controls(dom.scan(root))];
        }),
    ).toEqual([[1, 2], ["click"], "red", 3]);
});

test("tour isolates fields, steps back and restores focus on Escape", async ({ page }) => {
    await page.evaluate(() => {
        document.body.innerHTML =
            '<button id="open">Open</button><form><input id="a"><input id="b"></form>';
        document.querySelector("button").focus();
        lib.dom.tour(
            [
                ["#a", "First"],
                ["#b", "Second"],
            ],
            { interaction: "target" },
        );
    });
    await expect(page.locator("#open")).toHaveAttribute("inert", "");
    await page.locator("#a").fill("Demo");
    await page.getByText("Next", { exact: true }).click();
    await expect(page.locator("#a")).toHaveAttribute("inert", "");
    await page.locator("#b").fill("City");
    await page.getByText("Back", { exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveAccessibleName("First");
    await page.keyboard.press("Escape");
    await expect(page.locator("#open")).toBeFocused();
    await expect(page.locator("[inert]")).toHaveCount(0);
    await page.evaluate(() => lib.dom.tour([["#a", "First"]]) && undefined);
    await expect(page.locator("form")).toHaveAttribute("inert", "");
    await page.getByText("Finish", { exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("short actions enforce the supplied policy", async ({ page }) => {
    expect(
        await page.evaluate(async () => {
            document.body.innerHTML = "<input>";
            const tools = lib.dom.tools(document, {
                allow: ["dom.fill"],
                approve: ({ element }) => element === document.querySelector("input"),
                revalidate: () => true,
            });
            const denied = await tools.run("focus", "input");
            const filled = await tools.run("fill", "input", "Alex", {
                expected: { test: () => document.querySelector("input").value === "Alex" },
            });
            tools.clear();
            return [denied.status, filled.status];
        }),
    ).toEqual(["denied", "verified"]);
});
