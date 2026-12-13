/// <reference types="vite/client" />
import {
  HeadContent,
  Outlet,
  Scripts,
  ScriptOnce,
  createRootRoute,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import { DefaultCatchBoundary } from "@/client/components/DefaultCatchBoundary";
import { captureGoogleLinkError } from "@/client/features/integrations/googleLinkError";
import interFontUrl from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url"; // playbook-seam
import { themePreferenceInitScript } from "@/client/lib/theme";
import { LandingNotFound } from "@/client/features/landing/LandingNotFound"; // playbook-seam
import { runtimeAuthModeScript } from "@/lib/auth-mode";
import { PrivacyBootstrap } from "@/client/components/PrivacyChoices";
import { AlbusWidgetBootstrap } from "@/client/components/AlbusWidgetBootstrap"; // playbook-seam
import { TooltipProvider } from "@/client/components/ui/tooltip";
import { IconContext } from "@phosphor-icons/react"; // playbook-seam
import { ICON_DEFAULTS } from "@/client/lib/iconDefaults"; // playbook-seam
import appCss from "@/client/styles/app.css?url";
import { Toaster } from "sonner";
import { queryClient } from "@/client/tanstack-db";
import { relayIconLinks } from "@/lib/relay-icons"; // playbook-seam
import { RelayClientOnly } from "@/client/components/RelayClientOnly"; // playbook-seam

// Capture Google link error params before the router starts — a route loader
// redirect would otherwise replace the URL and lose them. See googleLinkError.ts.
captureGoogleLinkError();

// Zod speeds up object parsing with `new Function`, after probing once whether
// the page allows it. A Content-Security-Policy without 'unsafe-eval' refuses
// the probe and reports it on every page load, so the browser is told not to
// try. Zod reads this global when it loads, which is before any app module
// could call `z.config`.
//
// The three inline scripts below go through ScriptOnce, which gives each the
// response's Content-Security-Policy nonce (router.tsx).
const zodJitlessScript = "globalThis.__zod_globalConfig={jitless:true}";
// playbook-seam: keep export modal out of the initial root bundle until hydrated
const ExportToSheetsModal = React.lazy(() =>
  import("@/client/components/table/ExportToSheetsModal").then((m) => ({
    default: m.ExportToSheetsModal,
  })),
);

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        title: "OpenSEO",
      },
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      // Disable browser auto-translate (Google Translate) app-wide. It rewrites
      // text nodes into <font> wrappers, which React then can't remove/insert,
      // crashing render with NotFoundError ("removeChild"/"insertBefore"). The
      // product UI is data-dense (keywords, domains, metrics) and not meaningful
      // to machine-translate; the marketing site is a separate app and unaffected.
      {
        name: "google",
        content: "notranslate",
      },
      {
        name: "apple-mobile-web-app-capable",
        content: "yes",
      },
      {
        name: "apple-mobile-web-app-status-bar-style",
        content: "black-translucent",
      },
    ],
    links: [
      {
        rel: "preload",
        as: "font",
        type: "font/woff2",
        href: interFontUrl,
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: appCss },
      ...relayIconLinks, // playbook-seam
    ],
    scripts: [],
  }),
  component: AppLayout,
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <LandingNotFound />, // playbook-seam
  shellComponent: RootDocument,
});

function AppLayout() {
  return <Outlet />;
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const showDevtools =
    import.meta.env.DEV && import.meta.env.VITE_SHOW_DEVTOOLS !== "false";

  return (
    <html lang="en" /* playbook-seam */ suppressHydrationWarning translate="no">
      <head>
        <ScriptOnce>{themePreferenceInitScript}</ScriptOnce>
        <ScriptOnce>{runtimeAuthModeScript()}</ScriptOnce>
        <ScriptOnce>{zodJitlessScript}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        <RelayClientOnly /* playbook-seam */>
          <QueryClientProvider client={queryClient}>
            <IconContext.Provider value={ICON_DEFAULTS} /* playbook-seam */>
              <TooltipProvider>
                <PrivacyBootstrap />
                <AlbusWidgetBootstrap /* playbook-seam */ />
                {children}
                <React.Suspense fallback={null}>
                  <ExportToSheetsModal />
                </React.Suspense>
                <Toaster
                  position="bottom-right"
                  mobileOffset={{ bottom: 100 }}
                />
                {showDevtools ? (
                  <TanStackDevtools
                    config={{ position: "bottom-right" }}
                    eventBusConfig={{ connectToServerBus: true }}
                    plugins={[
                      {
                        name: "TanStack Router",
                        render: <TanStackRouterDevtoolsPanel />,
                        defaultOpen: true,
                      },
                    ]}
                  />
                ) : null}
              </TooltipProvider>
            </IconContext.Provider>
          </QueryClientProvider>
        </RelayClientOnly>
        <Scripts />
      </body>
    </html>
  );
}
