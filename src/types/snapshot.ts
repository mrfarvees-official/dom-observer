import type { DiscoveredElement } from "./element";

export interface DOMSnapshot {
    url: string;
    navigation: number;
    title: string;
    timestamp: number;
    elements: DiscoveredElement[];
}
