import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestTelemetryContext {
  readonly requestId?: string;
  readonly cfRay?: string;
  readonly route?: string;
  readonly method?: string;
  readonly organizationId?: string;
  readonly projectId?: string;
  readonly userId?: string;
  readonly surface?: string;
}

const requestContextStorage = new AsyncLocalStorage<{
  current: RequestTelemetryContext;
}>();

/** Runs `fn` inside a request-scoped telemetry context inherited by all logs and spans. */
export function runWithRequestContext<T>(
  initial: RequestTelemetryContext,
  fn: () => T,
): T {
  const parent = requestContextStorage.getStore()?.current;
  return requestContextStorage.run({ current: { ...parent, ...initial } }, fn);
}

/** Mutably enriches the active request telemetry context (e.g. after auth resolves). */
export function enrichRequestContext(
  patch: Partial<RequestTelemetryContext>,
): void {
  const store = requestContextStorage.getStore();
  if (!store) return;
  const next: Record<string, string | undefined> = { ...store.current };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && value !== "") {
      next[key] = value;
    }
  }
  store.current = next as RequestTelemetryContext;
}

export function getRequestContext(): RequestTelemetryContext | undefined {
  return requestContextStorage.getStore()?.current;
}
