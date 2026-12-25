import type { DOMSnapshot } from "../types/snapshot";
import type { ElementState, StateDiff } from "../types/element";

function index(snapshot: DOMSnapshot) {
    return new Map(
        snapshot.elements.map(({ id, visible, disabled, checked, expanded, readOnly }) => [
            id,
            { id, visible, disabled, checked, expanded, readOnly },
        ]),
    );
}

export function diff(before: DOMSnapshot, after: DOMSnapshot): StateDiff {
    const previous = index(before);
    const added: ElementState[] = [];
    const updated: StateDiff["updated"] = [];
    for (const [id, state] of index(after)) {
        const old = previous.get(id);
        if (!old) added.push(state);
        else if (
            old.visible !== state.visible ||
            old.disabled !== state.disabled ||
            old.checked !== state.checked ||
            old.expanded !== state.expanded ||
            old.readOnly !== state.readOnly
        )
            updated.push({ before: old, after: state });
        previous.delete(id);
    }
    return {
        added,
        removed: [...previous.values()],
        updated,
        navigationChanged: before.navigation !== after.navigation || before.url !== after.url,
    };
}
