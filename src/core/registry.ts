export class ElementRegistry {
    private ids = new WeakMap<Element, string>();
    private elements = new Map<string, WeakRef<Element>>();
    private prefix = crypto.randomUUID();
    private sequence = 0;

    register(element: Element): string {
        let id = this.ids.get(element);
        if (!id) {
            id = this.prefix + "-" + ++this.sequence;
            this.ids.set(element, id);
        }
        if (!this.elements.has(id)) this.elements.set(id, new WeakRef(element));
        return id;
    }

    resolve(id: string): Element | undefined {
        const element = this.elements.get(id)?.deref();
        return element?.isConnected ? element : undefined;
    }

    cleanup(): void {
        for (const id of this.elements.keys()) {
            if (!this.resolve(id)) this.elements.delete(id);
        }
    }

    clear(): void {
        this.elements.clear();
    }
}
