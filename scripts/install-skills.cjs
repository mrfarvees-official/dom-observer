#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");

const destinations = {
    claude: ".claude",
    codex: ".agents",
    gemini: ".gemini",
    portable: "skills",
};

function directDependency(root) {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return ["dependencies", "devDependencies", "optionalDependencies"].some((key) =>
        Object.hasOwn(manifest[key] ?? {}, "@mrfarvees-official/dom-observer"),
    );
}

function install(root, agent) {
    const source = path.join(__dirname, "..", "skills", agent, "SKILL.md");
    const folders = agent === "portable" ? ["skills"] : [destinations[agent], "skills"];
    folders.push("dom-observer");
    let dir = root;
    for (const folder of folders) {
        dir = path.join(dir, folder);
        try {
            fs.mkdirSync(dir);
        } catch (error) {
            if (error.code !== "EEXIST") throw error;
        }
        const stat = fs.lstatSync(dir);
        if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error("Unsafe skill directory");
    }
    const file = path.join(dir, "SKILL.md");
    try {
        fs.writeFileSync(file, fs.readFileSync(source), { flag: "wx" });
        console.log("Created", path.relative(root, file));
    } catch (error) {
        if (error.code !== "EEXIST") throw error;
        console.log("Preserved", path.relative(root, file));
    }
}

function main() {
    const args = process.argv.slice(2);
    const auto = args[0] === "--auto";
    if (process.env.DOM_OBSERVER_SKIP_SKILLS === "1") return;
    const selected = auto || !args.length ? Object.keys(destinations) : args;
    if (selected.some((agent) => !Object.hasOwn(destinations, agent))) {
        throw Error("Usage: dom-observer-skills [claude codex gemini portable]");
    }
    const location = auto ? process.env.INIT_CWD : process.cwd();
    if (!location) return;
    const root = fs.realpathSync(location);
    if (auto && (root === path.resolve(__dirname, "..") || process.env.npm_config_global === "true"))
        return;
    if (auto && !directDependency(root)) return;
    if (!auto && !fs.existsSync(path.join(root, "package.json")))
        throw Error("Run from your project root");
    for (const agent of selected) {
        try {
            install(root, agent);
        } catch (error) {
            console.warn("Skipped", agent, error.code ?? error.message);
            if (!auto) process.exitCode = 1;
        }
    }
}

try {
    main();
} catch (error) {
    if (!process.argv.includes("--auto")) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
