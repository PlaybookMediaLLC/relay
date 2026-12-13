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

function getQuills(): QuillsFn | undefined {
  if (typeof window === "undefined") return undefined;
  return window.Quills;
}

export function isAlbusWidgetAvailable(): boolean {
  return typeof getQuills() === "function";
}

export function openAlbusWidget(options?: QuillsOpenOptions): boolean {
  const quills = getQuills();
  if (!quills) return false;
  quills("open", options);
  return true;
}

export function logoutAlbusWidget(): void {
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

export function identifyAlbusWidget(ssoToken: string): void {
  void getQuills()?.("identify", { ssoToken });
}

export function initAlbusWidget(options: {
  readonly instanceUrl: string;
  readonly workspace: string;
  readonly theme: "light" | "dark" | "auto";
}): void {
  getQuills()?.("init", {
    instanceUrl: options.instanceUrl,
    workspace: options.workspace,
    theme: options.theme,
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
