import type { RuntimeEvents, EventHandler } from "../contracts/event";

export class EventBus<M extends object = RuntimeEvents> {
    private listeners = new Map<string, Set<EventHandler<never>>>();

    subscribe<K extends keyof M & string>(type: K, handler: EventHandler<M[K]>): () => void;
    subscribe(type: "*", handler: EventHandler<M[keyof M]>): () => void;
    subscribe(type: string, handler: EventHandler<never>): () => void {
        const set = this.listeners.get(type) ?? new Set<EventHandler<never>>();
        set.add(handler);
        this.listeners.set(type, set);
        return () => {
            set.delete(handler);
            if (!set.size && this.listeners.get(type) === set) this.listeners.delete(type);
        };
    }

    emit<K extends keyof M & string>(
        type: K,
        source: string,
        payload: M[K],
        correlationId?: string,
    ): void {
        const event = {
            id: crypto.randomUUID(),
            type,
            source,
            timestamp: Date.now(),
            correlationId,
            payload,
        };
        const handlers = [...(this.listeners.get(type) ?? []), ...(this.listeners.get("*") ?? [])];
        for (const handler of handlers) {
            try {
                // The subscribe overloads constrain each listener to its event key.
                void Promise.resolve((handler as EventHandler<M[K]>)(event)).catch(() => {});
            } catch {
                // Subscriber failures must not interrupt the producer.
            }
        }
    }

    clear(): void {
        this.listeners.clear();
    }
}
