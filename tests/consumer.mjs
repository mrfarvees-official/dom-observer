import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "dom-observer-consumer-"));
const archive = resolve("mrfarvees-official-dom-observer-1.1.1.tgz");
const npm = process.env.npm_execpath;
if (!npm) throw Error("Use npm run test:consumer");
writeFileSync(join(cwd, "package.json"), '{"private":true}');
execFileSync(
    process.execPath,
    [npm, "install", archive, "--no-audit", "--no-fund", "--ignore-scripts", "--prefer-offline"],
    { cwd, stdio: "inherit" },
);
const installer = join(cwd, "node_modules/@mrfarvees-official/dom-observer/scripts/install-skills.cjs");
const skill = (dir) => join(cwd, dir, "skills/dom-observer/SKILL.md");
assert(!existsSync(skill(".claude")));
execFileSync(process.execPath, [installer, "--auto"], {
    cwd,
    env: { ...process.env, INIT_CWD: cwd, DOM_OBSERVER_SKIP_SKILLS: "1" },
});
assert(!existsSync(skill(".claude")));
assert(!existsSync(skill(".gemini")));
execFileSync(process.execPath, [installer, "claude"], { cwd });
assert(!existsSync(skill(".agents")));
writeFileSync(skill(".claude"), "custom");
execFileSync(process.execPath, [installer], { cwd });
assert.equal(readFileSync(skill(".claude"), "utf8"), "custom");
const project = mkdtempSync(join(tmpdir(), "dom-observer-auto-"));
writeFileSync(join(project, "package.json"), '{"private":true}');
execFileSync(
    process.execPath,
    [npm, "install", archive, "--no-audit", "--no-fund", "--prefer-offline", "--foreground-scripts"],
    { cwd: project, stdio: "inherit" },
);
if (!existsSync(join(project, ".claude/skills/dom-observer/SKILL.md"))) {
    execFileSync(process.execPath, [npm, "install-scripts", "approve", "@mrfarvees-official/dom-observer"], {
        cwd: project,
        stdio: "inherit",
    });
    execFileSync(process.execPath, [npm, "rebuild", "@mrfarvees-official/dom-observer", "--foreground-scripts"], {
        cwd: project,
        stdio: "inherit",
    });
}
for (const dir of [".claude", ".agents", ".gemini", "."]) {
    const installed = readFileSync(join(project, dir, "skills/dom-observer/SKILL.md"), "utf8");
    assert.match(installed, /^---\r?\nname: dom-observer\r?\ndescription: /);
}
console.log("Automatic skills, manual selection and customization preservation passed");
const smoke = `
import {createRequire} from "node:module";
import * as esm from "@mrfarvees-official/dom-observer";
const cjs=createRequire(import.meta.url)("@mrfarvees-official/dom-observer");
for(const api of [esm,cjs]){
    const registry=new api.ToolRegistry();
    registry.registerDOM();
    if(registry.list().length!==7 || typeof api.DOMDiscovery!=="function" || typeof api.ToolExecutor!=="function") throw Error("Invalid exports");
}
`;
writeFileSync(join(cwd, "consumer.mjs"), smoke);
execFileSync(process.execPath, ["consumer.mjs"], { cwd, stdio: "inherit" });
for (const suffix of ["mts", "cts"]) {
    writeFileSync(
        join(cwd, "consumer." + suffix),
        `
        import { dom, createObserver, DOMDiscovery, ToolExecutor, ToolRegistry, type DOMSnapshot, type ExecutionResult } from "@mrfarvees-official/dom-observer";
        const stop: () => void = dom.observe(document, snapshot => console.log(snapshot.elements.length));
        const clear: () => void = createObserver({ theme: { highlight: { color: "red" } } }).highlight("#save", "Save");
        const close: () => void = dom.tour([["#save", "Save"]]);
        const discovery = new DOMDiscovery();
        const snapshot: DOMSnapshot = discovery.discover(document);
        const executor = new ToolExecutor(new ToolRegistry(),discovery,document,{allow:[],approve:()=>false,revalidate:()=>false});
        const result: Promise<ExecutionResult> = executor.execute("dom.focus",{id:snapshot.elements[0].id});
    `,
    );
}
execFileSync(
    process.execPath,
    [
        resolve("node_modules/typescript/bin/tsc"),
        "--strict",
        "--noEmit",
        "--module",
        "nodenext",
        "--target",
        "es2025",
        "consumer.mts",
        "consumer.cts",
    ],
    { cwd, stdio: "inherit" },
);
console.log("ESM, CommonJS and both TypeScript consumers passed in", cwd);
