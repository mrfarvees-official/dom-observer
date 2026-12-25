import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "dom-observer-consumer-"));
const archive = resolve("dom-observer-1.0.0.tgz");
const npm = process.env.npm_execpath;
if (!npm) throw Error("Use npm run test:consumer");
writeFileSync(join(cwd, "package.json"), '{"private":true}');
execFileSync(
    process.execPath,
    [npm, "install", archive, "--no-audit", "--no-fund", "--ignore-scripts", "--prefer-offline"],
    { cwd, stdio: "inherit" },
);
const smoke = `
import {createRequire} from "node:module";
import * as esm from "dom-observer";
const cjs=createRequire(import.meta.url)("dom-observer");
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
        import { DOMDiscovery, ToolExecutor, ToolRegistry, type DOMSnapshot, type ExecutionResult } from "dom-observer";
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
