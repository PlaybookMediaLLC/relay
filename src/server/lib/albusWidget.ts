import { eq } from "drizzle-orm";
import { db } from "@/db";
import { organization, user } from "@/db/better-auth-schema";
import { billingCustomerStatus } from "@/db/billing.schema";
import { resolveUserContextFromHeaders } from "@/middleware/ensure-user/resolve";
import { signAlbusWidgetToken } from "@/server/lib/albusToken";
import { getOptionalEnvValue } from "@/server/lib/runtime-env";
import { withSpan } from "@/server/lib/tracing";

const DEFAULT_ALBUS_INSTANCE_URL = "https://app.usealbus.app";
const WORKSPACE_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export type AlbusBootstrapPayload =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly instanceUrl: string;
      readonly workspace: string;
      readonly ssoToken?: string;
    };

function normalizeInstanceUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return DEFAULT_ALBUS_INSTANCE_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_ALBUS_INSTANCE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_ALBUS_INSTANCE_URL;
  }
}

export async function resolveAlbusConfig(): Promise<{
  readonly instanceUrl: string;
  readonly workspace: string;
  readonly widgetSecret?: string;
} | null> {
  const workspace = (await getOptionalEnvValue("ALBUS_WORKSPACE"))?.trim();
  if (!workspace || !WORKSPACE_RE.test(workspace)) return null;
  const instanceUrl = normalizeInstanceUrl(
    await getOptionalEnvValue("ALBUS_INSTANCE_URL"),
  );
  const widgetSecret = (
    await getOptionalEnvValue("ALBUS_WIDGET_SECRET")
  )?.trim();
  return {
    instanceUrl,
    workspace,
    ...(widgetSecret ? { widgetSecret } : {}),
  };
}

async function resolveProfileAndPlan(
  userId: string,
  organizationId: string | undefined,
): Promise<{
  name: string | null;
  image: string | null;
  organizationName: string | null;
  plan: string | null;
}> {
  const [userRow] = await db
    .select({ name: user.name, image: user.image })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  let organizationName: string | null = null;
  let plan: string | null = null;

  if (organizationId) {
    const [orgRow] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, organizationId))
      .limit(1);
    organizationName = orgRow?.name ?? null;

    const [billingRow] = await db
      .select({
        isPaying: billingCustomerStatus.isPaying,
        paidPlanId: billingCustomerStatus.paidPlanId,
      })
      .from(billingCustomerStatus)
      .where(eq(billingCustomerStatus.organizationId, organizationId))
      .limit(1);
    if (billingRow) {
      plan = billingRow.paidPlanId || (billingRow.isPaying ? "paid" : "free");
    }
  }

  return {
    name: userRow?.name ?? null,
    image: userRow?.image ?? null,
    organizationName,
    plan,
  };
}

export async function buildAlbusBootstrapPayload(
  request: Request,
): Promise<AlbusBootstrapPayload> {
  return withSpan("albus.widget_bootstrap", {}, async (span) => {
    const cfg = await resolveAlbusConfig();
    if (!cfg) {
      span?.setAttribute("albus.enabled", false);
      return { enabled: false };
    }
    span?.setAttribute("albus.enabled", true);
    span?.setAttribute("albus.workspace", cfg.workspace);

    if (!cfg.widgetSecret) {
      span?.setAttribute("albus.identified", false);
      return {
        enabled: true,
        instanceUrl: cfg.instanceUrl,
        workspace: cfg.workspace,
      };
    }

    let ensured: Awaited<
      ReturnType<typeof resolveUserContextFromHeaders>
    > | null = null;
    try {
      ensured = await resolveUserContextFromHeaders(request.headers);
    } catch {
      ensured = null;
    }

    if (!ensured?.userId || !ensured.userEmail) {
      span?.setAttribute("albus.identified", false);
      return {
        enabled: true,
        instanceUrl: cfg.instanceUrl,
        workspace: cfg.workspace,
      };
    }

    let profile: Awaited<ReturnType<typeof resolveProfileAndPlan>> = {
      name: null,
      image: null,
      organizationName: null,
      plan: null,
    };
    try {
      profile = await resolveProfileAndPlan(
        ensured.userId,
        ensured.organizationId,
      );
    } catch {
      // Best-effort enrichment; fall back to required sub + email claims.
    }

    const ssoToken = await signAlbusWidgetToken(
      {
        userId: ensured.userId,
        email: ensured.userEmail,
        name: profile.name,
        avatarUrl: profile.image,
        organizationId: ensured.organizationId,
        organizationName: profile.organizationName,
        plan: profile.plan,
      },
      cfg.widgetSecret,
    );
    span?.setAttribute("albus.identified", true);
    if (profile.plan) span?.setAttribute("albus.plan", profile.plan);

    return {
      enabled: true,
      instanceUrl: cfg.instanceUrl,
      workspace: cfg.workspace,
      ssoToken,
    };
  });
}
