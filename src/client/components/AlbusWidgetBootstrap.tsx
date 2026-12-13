import { useEffect, useRef } from "react";
import {
  ensureAlbusScript,
  identifyAlbusWidget,
  initAlbusWidget,
  logoutAlbusWidget,
  setAlbusWidgetTheme,
} from "@/client/lib/albusWidget";
import { useThemePreference } from "@/client/lib/theme";
import { useSession } from "@/lib/auth-client";
import { getActiveOrganizationId } from "@/lib/auth-session";

type BootstrapResponse =
  | { enabled: false }
  | {
      enabled: true;
      instanceUrl: string;
      workspace: string;
      ssoToken?: string;
    };

function resolveCurrentTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "openseo-dark") return "dark";
  if (attr === "openseo") return "light";
  const path = window.location.pathname;
  if (path === "/" || path === "/privacy" || path === "/terms") return "dark";
  return "light";
}

function parseBootstrapResponse(data: unknown): BootstrapResponse | null {
  if (!data || typeof data !== "object") return null;
  const enabled: unknown = Reflect.get(data, "enabled");
  if (enabled === false) return { enabled: false };
  if (enabled !== true) return null;
  const instanceUrl: unknown = Reflect.get(data, "instanceUrl");
  const workspace: unknown = Reflect.get(data, "workspace");
  const ssoToken: unknown = Reflect.get(data, "ssoToken");
  if (typeof instanceUrl !== "string" || typeof workspace !== "string") {
    return null;
  }
  return {
    enabled: true,
    instanceUrl,
    workspace,
    ...(typeof ssoToken === "string" ? { ssoToken } : {}),
  };
}

async function fetchAlbusBootstrap(): Promise<BootstrapResponse | null> {
  try {
    const res = await fetch("/api/albus-widget", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return null;
    return parseBootstrapResponse(await res.json());
  } catch {
    return null;
  }
}

export function AlbusWidgetBootstrap() {
  const { data: session, isPending: isSessionPending } = useSession();
  const { themePreference } = useThemePreference();
  const initializedRef = useRef(false);
  const previousIdentityKeyRef = useRef<string | null>(null);
  const userId = session?.user?.id ?? null;
  const organizationId = getActiveOrganizationId(session) ?? null;

  useEffect(() => {
    if (!initializedRef.current) return;
    setAlbusWidgetTheme(resolveCurrentTheme());
  }, [themePreference]);

  useEffect(() => {
    if (isSessionPending) return;
    let cancelled = false;
    let detachScript: (() => void) | undefined;
    const identityKey = userId ? `${userId}:${organizationId ?? ""}` : null;

    if (!identityKey && previousIdentityKeyRef.current) {
      previousIdentityKeyRef.current = null;
      logoutAlbusWidget();
    }

    void fetchAlbusBootstrap().then((payload) => {
      if (cancelled || !payload || !payload.enabled) return;
      detachScript = ensureAlbusScript(
        payload.instanceUrl,
        payload.workspace,
        () => {
          if (cancelled) return;
          if (!initializedRef.current) {
            initAlbusWidget({
              instanceUrl: payload.instanceUrl,
              workspace: payload.workspace,
              theme: resolveCurrentTheme(),
            });
            initializedRef.current = true;
          }
          if (
            payload.ssoToken &&
            identityKey !== previousIdentityKeyRef.current
          ) {
            previousIdentityKeyRef.current = identityKey ?? "delegated";
            identifyAlbusWidget(payload.ssoToken);
          }
        },
      );
    });

    return () => {
      cancelled = true;
      detachScript?.();
    };
  }, [isSessionPending, userId, organizationId]);

  return null;
}
