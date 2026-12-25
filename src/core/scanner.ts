export type Root = Document | Element | ShadowRoot;

export function parent(node: Node): Node | null {
    if (node.nodeType === 1 && (node as Element).assignedSlot) return (node as Element).assignedSlot;
    return node.parentNode ?? ("host" in node ? (node as ShadowRoot).host : null);
}

export function excluded(node: Node, exclude?: (element: Element) => boolean): boolean {
    for (let current: Node | null = node; current; current = parent(current)) {
        if (current.nodeType !== 1) continue;
        const el = current as Element;
        if (el.hasAttribute("data-dom-observer-ignore") || exclude?.(el)) return true;
    }
    return false;
}

export function walk(
    root: Root,
    visit: (el: Element) => void,
    shadow: (root: ShadowRoot) => void = () => {},
    exclude?: (el: Element) => boolean,
): void {
    if (excluded(root, exclude)) return;
    const stack: Element[] =
        root.nodeType === 1 ? [root as Element] : Array.from(root.children).reverse();
    while (stack.length) {
        const el = stack.pop()!;
        if (el.hasAttribute("data-dom-observer-ignore") || exclude?.(el)) continue;
        visit(el);
        if (el.shadowRoot) {
            shadow(el.shadowRoot);
            for (
                let child = el.shadowRoot.lastElementChild;
                child;
                child = child.previousElementSibling
            ) {
                stack.push(child);
            }
        }
        for (let child = el.lastElementChild; child; child = child.previousElementSibling) {
            stack.push(child);
        }
    }
}

export const interactive =
    "button,a[href],input,select,textarea,summary,[tabindex],[contenteditable]:not([contenteditable=false]),[onclick],[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=textbox],[role=tab],[role=menuitem]";
const selector =
    interactive +
    ",[role],h1,h2,h3,h4,h5,h6,dialog,form,main,nav,aside,section,header,footer,table,label,fieldset,legend,output,progress,details";

export class DOMScanner {
    scan(root: Root, exclude?: (el: Element) => boolean): Element[] {
        const result: Element[] = [];
        walk(
            root,
            (el) => {
                if (el.matches(selector) && !el.matches("input[type=hidden]")) result.push(el);
            },
            undefined,
            exclude,
        );
        return result;
    }
}
