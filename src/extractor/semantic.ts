import { computeAccessibleName, getRole } from "dom-accessibility-api";
import { interactive, parent } from "../core/scanner";
import type { DiscoveredElement, ElementAction } from "../types/element";

// Explicit ARIA roles come from page text. Only export known tokens.
const roles = new Set(
    (
        "alert alertdialog application article banner blockquote button caption cell checkbox code " +
        "columnheader combobox complementary contentinfo definition deletion dialog directory document " +
        "emphasis feed figure form generic grid gridcell group heading img insertion link list listbox " +
        "listitem log main marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter " +
        "navigation none note option paragraph presentation progressbar radio radiogroup region row " +
        "rowgroup rowheader scrollbar search searchbox separator slider spinbutton status strong " +
        "subscript superscript switch tab table tablist tabpanel term textbox time timer toolbar tooltip " +
        "tree treegrid treeitem"
    ).split(" "),
);

export interface PrivacyOptions {
    exclude?: (element: Element) => boolean;
    allowName?: (element: Element) => boolean;
    route?: (document: Document) => string;
}

export class SemanticExtractor {
    constructor(private options: PrivacyOptions = {}) {}

    extract(element: Element, id: string): DiscoveredElement {
        const tag = element.localName;
        const computedRole = getRole(element);
        const role = computedRole && roles.has(computedRole) ? computedRole : null;
        const input = element.matches("input") ? (element as HTMLInputElement) : undefined;
        const type = input?.type ?? (tag === "button" ? (element as HTMLButtonElement).type : null);
        const view = element.ownerDocument.defaultView;
        let visible = !!view && element.isConnected && element.getClientRects().length > 0;
        let disabled = element.matches(":disabled");
        let readOnly = element.matches("[readonly],[aria-readonly=true]");
        let sensitive = false;
        for (let node: Node | null = element; node; node = parent(node)) {
            if (node.nodeType !== 1) continue;
            const el = node as Element;
            disabled ||= el.matches("[inert],[aria-disabled=true i]");
            sensitive ||= el.matches(
                "input[type=password],input[type=file],[autocomplete],[data-sensitive]",
            );
            if (visible && view) {
                const style = view.getComputedStyle(el);
                visible =
                    style.visibility === "visible" &&
                    style.opacity !== "0" &&
                    style.contentVisibility !== "hidden" &&
                    !el.matches("[hidden]");
            }
        }
        const actions: ElementAction[] = [];
        const active = element.matches(interactive);
        if (visible && !disabled && active && !sensitive) {
            actions.push("scroll");
            if (
                element.matches(
                    "button,a[href],input,select,textarea,summary,[tabindex],[contenteditable]",
                )
            )
                actions.push("focus");
            if (!readOnly && input?.type === "checkbox") actions.push("check", "uncheck");
            else if (!readOnly && element.matches("select:not([multiple])")) actions.push("select");
            else if (
                !readOnly &&
                (tag === "textarea" ||
                    (input && ["text", "search", "email", "tel", "url"].includes(input.type)))
            )
                actions.push("fill");
            else if (
                !readOnly &&
                element.namespaceURI === "http://www.w3.org/1999/xhtml" &&
                !element.closest("a,area,[formaction],[popovertarget],label") &&
                element.matches(
                    "button[type=button i],summary,input[type=radio],:not(input,button,select,textarea,label):is([role=button],[role=link],[role=checkbox],[role=switch],[onclick])",
                )
            )
                actions.push("click");
        }
        return {
            id,
            tag,
            role,
            type,
            visible,
            disabled,
            readOnly,
            interactive: active,
            actions,
            name:
                !sensitive && this.options.allowName?.(element)
                    ? computeAccessibleName(element).slice(0, 150)
                    : "",
            attributes: {},
            checked:
                input && ["checkbox", "radio"].includes(input.type)
                    ? input.checked
                    : element.hasAttribute("aria-checked")
                      ? element.getAttribute("aria-checked") === "true"
                      : undefined,
            expanded: element.hasAttribute("aria-expanded")
                ? element.getAttribute("aria-expanded") === "true"
                : undefined,
        };
    }
}
