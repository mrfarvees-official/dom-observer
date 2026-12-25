export interface RuntimeEvent<T = unknown> {
    id: string;
    type: string;
    source: string;
    timestamp: number;
    correlationId?: string;
    payload: T;
}

export type EventHandler<T = unknown> = (event: RuntimeEvent<T>) => void;

export interface RuntimeEvents {
    interaction: { kind: string; trusted: boolean; elementId?: string; executionId?: string };
    navigation: { kind: string };
    execution: { executionId: string; phase: "started" | "dispatched" | "finished"; status?: string };
}
