import { AsyncLocalStorage } from "node:async_hooks";

export type QaRuntimeContext = {
  qaRunId: string;
  virtualNow: Date | null;
  disableExternalSideEffects: boolean;
};

const qaStorage = new AsyncLocalStorage<QaRuntimeContext>();

/**
 * Executes a callback under an isolated request/QA-run virtual clock and external-side-effect suppression context.
 * Never mutates the OS clock, PostgreSQL clock, or concurrent production requests.
 */
export function runWithQaContext<T>(ctx: QaRuntimeContext, fn: () => T): T {
  return qaStorage.run(ctx, fn);
}

export function getQaContext(): QaRuntimeContext | undefined {
  return qaStorage.getStore();
}

export function getQaVirtualNow(): Date | null {
  return qaStorage.getStore()?.virtualNow ?? null;
}

export function getQaEffectiveNow(): Date {
  return qaStorage.getStore()?.virtualNow ?? new Date();
}

export function isQaExternalSideEffectsDisabled(): boolean {
  return qaStorage.getStore()?.disableExternalSideEffects === true;
}

export function getActiveQaRunId(): string | null {
  return qaStorage.getStore()?.qaRunId ?? null;
}
