import type { DOMDiscovery } from "../core/discovery";
import type { Root } from "../core/scanner";
import { DOMObserver } from "../core/observer";
import type { EventBus } from "../events/event-bus";
import { diff } from "../state-feedback/differ";
import { duringDispatch, type Correlation } from "../tracker";
import type { StateDiff, StateAdapter } from "../types/element";
import type { ToolRegistry } from "./registry";

export interface ExecutionResult<T = unknown> {
    executionId: string;
    tool: string;
    status: "verified" | "unconfirmed" | "failed" | "denied" | "timeout" | "cancelled";
    dispatched: boolean;
    duration: number;
    output?: T;
    feedback?: {
        domChanged: boolean;
        navigationChanged: boolean;
        expectedOutcomeMet: boolean | null;
        changes: StateDiff;
    };
    error?: string;
}

export interface Approval extends Correlation {
    risk: "read" | "write" | "destructive";
    tool: string;
    input: unknown;
    element?: Element;
    signal: AbortSignal;
}

export interface ExecutionPolicy {
    sanitizeOutput?: (tool: string, value: unknown) => unknown;
    allow: readonly string[];
    approve: (request: Approval) => boolean | Promise<boolean>;
    revalidate: (request: Approval) => boolean;
}

export interface Condition {
    test: (signal: AbortSignal) => boolean | Promise<boolean>;
    subscribe?: (notify: () => void) => () => void;
}

export function domCondition(root: Root, test: Condition["test"]): Condition {
    return {
        test,
        subscribe(notify) {
            const observer = new DOMObserver();
            observer.start(root, notify, 0);
            return () => observer.stop();
        },
    };
}

export function stateCondition<T>(
    adapter: StateAdapter<T>,
    predicate: (state: T) => boolean,
): Condition {
    return {
        test: async () => predicate(await adapter.getState()),
        subscribe: adapter.subscribe ? (notify) => adapter.subscribe!(() => notify()) : undefined,
    };
}

export interface ExecutionOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
    correlationId?: string;
    expected?: Condition;
}

export class ToolExecutor {
    private busy = false;

    constructor(
        private registry: ToolRegistry,
        private discovery: DOMDiscovery,
        private root: Root,
        private policy: ExecutionPolicy,
        private bus?: EventBus,
    ) {}

    async execute(
        name: string,
        args: unknown,
        options: ExecutionOptions = {},
    ): Promise<ExecutionResult> {
        const started = performance.now();
        const executionId = crypto.randomUUID();
        const correlationId = options.correlationId ?? executionId;
        const result: ExecutionResult = {
            executionId,
            tool: this.registry.resolve(name)?.name ?? "unknown",
            status: "failed",
            dispatched: false,
            duration: 0,
        };
        if (this.busy) return { ...result, status: "denied", error: "busy" };
        this.busy = true;
        const controller = new AbortController();
        const { signal } = controller;
        const timeout = Math.min(60000, Math.max(1, options.timeoutMs ?? 3000));
        const deadline = started + timeout;
        const cancel = () => controller.abort("cancelled");
        const timer = setTimeout(() => controller.abort("timeout"), timeout);
        options.signal?.addEventListener("abort", cancel, { once: true });
        if (options.signal?.aborted) cancel();
        const check = () => {
            if (performance.now() >= deadline) controller.abort("timeout");
            signal.throwIfAborted();
        };
        async function wait<T>(value: T | Promise<T>): Promise<T> {
            let interrupt: () => void;
            const interrupted = new Promise<never>((_, reject) => {
                interrupt = () => reject(Error("Interrupted"));
                signal.addEventListener("abort", interrupt, { once: true });
            });
            try {
                const completion = Promise.race([value, interrupted]);
                if (signal.aborted) interrupt!();
                const answer = await completion;
                check();
                return answer;
            } finally {
                signal.removeEventListener("abort", interrupt!);
            }
        }
        const phase = (phase: "started" | "dispatched" | "finished") =>
            this.bus?.emit(
                "execution",
                "executor",
                { executionId, phase, status: phase === "finished" ? result.status : undefined },
                correlationId,
            );
        let unsubscribe: (() => void) | undefined;
        let poll: ReturnType<typeof setTimeout> | undefined;
        try {
            phase("started");
            check();
            const tool = this.registry.resolve(name);
            if (!tool || !this.policy.allow.includes(name)) {
                result.status = "denied";
                return result;
            }
            result.error = "invalid_arguments";
            const prepared = tool.prepare(args);
            if (!prepared) return result;
            delete result.error;
            const input = tool.action ? Object.freeze(prepared.input) : prepared.input;
            const id =
                tool.action &&
                input &&
                typeof input === "object" &&
                "id" in input &&
                typeof input.id === "string"
                    ? input.id
                    : undefined;
            const element = id ? this.discovery.resolve(id) : undefined;
            const initialURL = element?.ownerDocument.URL;
            const request = Object.freeze({
                executionId,
                correlationId,
                tool: name,
                risk: tool.risk,
                input,
                element,
                signal,
            });
            const available = () => {
                if (this.registry.resolve(name) !== tool || !this.policy.allow.includes(name))
                    return false;
                if (!tool.action) return true;
                if (element?.ownerDocument.URL !== initialURL) return false;
                return (
                    !!element &&
                    !!id &&
                    this.discovery.resolve(id) === element &&
                    this.discovery.inspect(id)?.actions.includes(tool.action) === true
                );
            };
            result.status = "denied";
            if (!available() || (await wait(this.policy.approve(request))) !== true || !available())
                return result;
            result.status = "failed";
            const expected = options.expected;
            let notify: (() => void) | undefined;
            let pending = false;
            unsubscribe = expected?.subscribe?.(() => {
                pending = true;
                notify?.();
            });
            const before = this.discovery.discover(this.root);
            const alreadyMet = expected && (await wait(expected.test(signal)));
            result.status = "denied";
            if (!available() || this.policy.revalidate(request) !== true || !available()) return result;
            check();
            result.status = "failed";
            result.dispatched = true;
            const invoke = () => prepared.invoke({ executionId, correlationId, signal, element });
            const completion = element ? duringDispatch(element, request, invoke) : invoke();
            phase("dispatched");
            const output = await wait(completion);
            let met: boolean | null = null;
            if (expected && alreadyMet === false) {
                met = false;
                while (true) {
                    check();
                    pending = false;
                    if ((await wait(expected.test(signal))) === true) {
                        met = true;
                        break;
                    }
                    if (pending)
                        await wait(
                            new Promise<void>((resolve) => {
                                poll = setTimeout(resolve, 0);
                            }),
                        );
                    if (pending) continue;
                    await wait(
                        new Promise<void>((resolve) => {
                            notify = resolve;
                            poll = setTimeout(resolve, 50);
                        }),
                    );
                    clearTimeout(poll);
                    notify = undefined;
                }
            }
            const changes = diff(before, this.discovery.discover(this.root));
            check();
            result.feedback = {
                changes,
                expectedOutcomeMet: met,
                navigationChanged: changes.navigationChanged,
                domChanged: !!(changes.added.length || changes.removed.length || changes.updated.length),
            };
            if (!tool.action && this.policy.sanitizeOutput) {
                result.output = this.policy.sanitizeOutput(name, output);
            }
            result.status = met ? "verified" : "unconfirmed";
        } catch {
            result.status = signal.aborted
                ? signal.reason === "cancelled"
                    ? "cancelled"
                    : "timeout"
                : "failed";
            result.error ??= result.status;
        } finally {
            clearTimeout(timer);
            clearTimeout(poll);
            options.signal?.removeEventListener("abort", cancel);
            controller.abort();
            try {
                unsubscribe?.();
            } catch {
                /* Adapter teardown is isolated. */
            }
            result.duration = performance.now() - started;
            phase("finished");
            this.busy = false;
        }
        return result;
    }
}
