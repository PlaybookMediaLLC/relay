import { useSyncExternalStore } from "react";

type QuillsOpenOptions = {
  readonly view?:
    | "new-post"
    | "changelog"
    | "help"
    | "messages"
    | "notifications"
    | "tickets";
  readonly title?: string;
  readonly body?: string;
  readonly board?: string;
  readonly query?: string;
  readonly category?: string;
};

type QuillsFn = (method: string, ...args: unknown[]) => unknown;

declare global {
  interface Window {
    Quills?: QuillsFn;
  }
}

let unreadCountSnapshot = 0;
const unreadListeners = new Set<() => void>();

function notifyUnreadListeners(nextCount: number): void {
  const normalized =
    Number.isInteger(nextCount) && nextCount >= 0 ? nextCount : 0;
  if (normalized === unreadCountSnapshot) return;
  unreadCountSnapshot = normalized;
  for (const listener of unreadListeners) {
    listener();
  }
}

function subscribeUnread(listener: () => void): () => void {
  unreadListeners.add(listener);
  return () => {
    unreadListeners.delete(listener);
  };
}

export function useAlbusUnreadCount(): number {
  return useSyncExternalStore(
    subscribeUnread,
    () => unreadCountSnapshot,
    () => 0,
  );
}

function getQuills(): QuillsFn | undefined {
  if (typeof window === "undefined") return undefined;
  return window.Quills;
}

export function openAlbusWidget(options?: QuillsOpenOptions): boolean {
  const quills = getQuills();
  if (!quills) return false;
  quills("open", options);
  return true;
}

export function logoutAlbusWidget(): void {
  notifyUnreadListeners(0);
  const quills = getQuills();
  if (!quills) return;
  try {
    void quills("logout");
  } catch {
    // Best-effort widget session cleanup on sign-out.
  }
}

export function setAlbusWidgetTheme(theme: "light" | "dark" | "auto"): void {
  getQuills()?.("setTheme", theme);
}

export function setAlbusWidgetTracking(enabled: boolean): void {
  getQuills()?.("tracking", enabled);
}

export function setAlbusWidgetContext(
  pathname: string,
  metadata: Record<string, string | null>,
): void {
  const quills = getQuills();
  if (!quills) return;
  if (pathname) quills("setPageContext", { pathname });
  quills("metadata", metadata);
}

export function identifyAlbusWidget(ssoToken: string): void {
  void getQuills()?.("identify", { ssoToken });
}

export function attachAlbusWidgetListeners(options: {
  readonly onIdentifyFailure: () => void;
}): () => void {
  const quills = getQuills();
  if (!quills) return () => {};
  const onUnread = (payload: unknown) => {
    if (payload && typeof payload === "object") {
      const count: unknown = Reflect.get(payload, "count");
      if (typeof count === "number") notifyUnreadListeners(count);
    }
  };
  const onIdentify = (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const success: unknown = Reflect.get(payload, "success");
    const anonymous: unknown = Reflect.get(payload, "anonymous");
    if (success === false && anonymous !== true) {
      options.onIdentifyFailure();
    }
  };
  quills("on", "unread", onUnread);
  quills("on", "identify", onIdentify);
  return () => {
    getQuills()?.("off", "unread", onUnread);
    getQuills()?.("off", "identify", onIdentify);
  };
}

export function initAlbusWidget(options: {
  readonly instanceUrl: string;
  readonly workspace: string;
  readonly theme: "light" | "dark" | "auto";
  readonly tracking: boolean;
  readonly preload: "interaction" | "idle";
  readonly fallbackEmail: string;
  readonly ssoToken?: string;
}): void {
  getQuills()?.("init", {
    instanceUrl: options.instanceUrl,
    workspace: options.workspace,
    theme: options.theme,
    tracking: options.tracking,
    preload: options.preload,
    fallbackEmail: options.fallbackEmail,
    ...(options.ssoToken ? { identity: { ssoToken: options.ssoToken } } : {}),
    placement: "right",
    offset: { bottom: 20, side: 20 },
  });
}

export function ensureAlbusScript(
  instanceUrl: string,
  workspace: string,
  onReady: () => void,
): () => void {
  const src = `${instanceUrl.replace(/\/$/, "")}/api/quills-public/${encodeURIComponent(workspace)}/widget/sdk.js`;
  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-albus-sdk="true"]',
  );
  if (existing && existing.src === src) {
    if (getQuills()) onReady();
    else existing.addEventListener("load", onReady, { once: true });
    return () => existing.removeEventListener("load", onReady);
  }
  existing?.remove();
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  script.dataset.albusSdk = "true";
  script.addEventListener("load", onReady, { once: true });
  document.head.appendChild(script);
  return () => script.removeEventListener("load", onReady);
}
