import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { usePrivacyChoices } from "@/client/components/PrivacyChoices";
import {
  attachAlbusWidgetListeners,
  ensureAlbusScript,
  identifyAlbusWidget,
  initAlbusWidget,
  logoutAlbusWidget,
  setAlbusWidgetContext,
  setAlbusWidgetTheme,
  setAlbusWidgetTracking,
} from "@/client/lib/albusWidget";
import { SUPPORT_EMAIL } from "@/client/lib/support";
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
  const privacyChoices = usePrivacyChoices();
  const { themePreference } = useThemePreference();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const initializedRef = useRef(false);
  const previousIdentityKeyRef = useRef<string | null>(null);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const analyticsAllowed = privacyChoices?.analytics === true;
  const analyticsRef = useRef(analyticsAllowed);
  analyticsRef.current = analyticsAllowed;

  const userId = session?.user?.id ?? null;
  const organizationId = getActiveOrganizationId(session) ?? null;

  useEffect(() => {
    if (!initializedRef.current) return;
    setAlbusWidgetTheme(resolveCurrentTheme());
  }, [themePreference, pathname]);

  useEffect(() => {
    if (!initializedRef.current) return;
    setAlbusWidgetTracking(analyticsAllowed);
  }, [analyticsAllowed]);

  useEffect(() => {
    if (!initializedRef.current) return;
    setAlbusWidgetContext(pathname, {
      surface: userId ? "app" : "marketing",
      organizationId,
    });
  }, [pathname, userId, organizationId]);

  useEffect(() => {
    if (isSessionPending) return;
    let cancelled = false;
    let retriedIdentify = false;
    let detachScript: (() => void) | undefined;
    let detachListeners: (() => void) | undefined;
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
              tracking: analyticsRef.current,
              preload: payload.ssoToken ? "idle" : "interaction",
              fallbackEmail: SUPPORT_EMAIL,
              ssoToken: payload.ssoToken,
            });
            initializedRef.current = true;
            if (payload.ssoToken) {
              previousIdentityKeyRef.current = identityKey ?? "delegated";
            }
          } else if (
            payload.ssoToken &&
            identityKey !== previousIdentityKeyRef.current
          ) {
            previousIdentityKeyRef.current = identityKey ?? "delegated";
            identifyAlbusWidget(payload.ssoToken);
          }
          detachListeners = attachAlbusWidgetListeners({
            onIdentifyFailure: () => {
              if (cancelled || retriedIdentify) return;
              retriedIdentify = true;
              void fetchAlbusBootstrap().then((refreshed) => {
                if (!cancelled && refreshed?.enabled && refreshed.ssoToken) {
                  identifyAlbusWidget(refreshed.ssoToken);
                }
              });
            },
          });
          setAlbusWidgetContext(pathnameRef.current, {
            surface: userId ? "app" : "marketing",
            organizationId,
          });
        },
      );
    });

    return () => {
      cancelled = true;
      detachScript?.();
      detachListeners?.();
    };
  }, [isSessionPending, userId, organizationId]);

  return null;
}
