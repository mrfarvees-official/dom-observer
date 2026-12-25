import { DOMScanner, excluded, type Root } from "./scanner";
import { ElementRegistry } from "./registry";
import { SemanticExtractor, type PrivacyOptions } from "../extractor/semantic";
import type { DOMSnapshot } from "../types/snapshot";

export class DOMDiscovery {
    private scanner = new DOMScanner();
    private registry = new ElementRegistry();
    private extractor: SemanticExtractor;
    private root?: Root;
    private location?: string;
    private revision = 0;

    constructor(private options: PrivacyOptions = {}) {
        this.extractor = new SemanticExtractor(options);
    }

    discover(root: Root): DOMSnapshot {
        if (this.root !== root) this.registry.clear();
        this.root = root;
        this.registry.cleanup();
        const doc = root.ownerDocument ?? (root as Document);
        const href = doc.URL;
        if (href !== this.location) this.revision++;
        this.location = href;
        return {
            url: this.options.route?.(doc) ?? "",
            title: "",
            navigation: this.revision,
            timestamp: Date.now(),
            elements: this.scanner
                .scan(root, this.options.exclude)
                .map((el) => this.extractor.extract(el, this.registry.register(el))),
        };
    }

    resolve(id: string): Element | undefined {
        const el = this.registry.resolve(id);
        if (!el || excluded(el, this.options.exclude)) return;
        for (let node: Node | null = el; node; node = node.parentNode ?? (node as ShadowRoot).host) {
            if (node === this.root) return el;
        }
    }

    inspect(id: string) {
        const el = this.resolve(id);
        if (el) return this.extractor.extract(el, id);
    }

    clear(): void {
        this.registry.clear();
        this.root = undefined;
        this.location = undefined;
    }
}
