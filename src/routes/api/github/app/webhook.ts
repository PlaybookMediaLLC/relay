import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { jsonNoStore } from "@/server/features/growth/internalAuth";
import { triggerTask } from "@/server/features/growth/triggerClient";
import {
  handleDeploymentStatus,
  releaseDelivery,
  verifyWebhook,
} from "@/server/features/seo-checks/githubAppMode";

const deploymentDebounceKeySchema = z.object({
  repository: z.object({ full_name: z.string().min(1) }).optional(),
  deployment: z
    .object({
      sha: z.string().min(1).optional(),
      environment: z.string().min(1).optional(),
    })
    .optional(),
});

function deploymentDebounceKey(payload: unknown, fallback: string): string {
  const parsed = deploymentDebounceKeySchema.safeParse(payload);
  if (!parsed.success) return `gh-deploy:${fallback}`;
  const repo = parsed.data.repository?.full_name ?? "unknown";
  const target =
    parsed.data.deployment?.environment ??
    parsed.data.deployment?.sha ??
    fallback;
  return `gh-deploy:${repo}:${target}`;
}

// RFC-0010 5.12: GitHub App webhooks. Only deployment_status starts work.
export const Route = createFileRoute("/api/github/app/webhook")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const verified = await verifyWebhook(request);
        if (!verified.ok)
          return jsonNoStore({ error: "unauthorized" }, verified.status);
        if (verified.duplicate || verified.event !== "deployment_status")
          return jsonNoStore({ result: "ignored" }, 202);
        const queued = await triggerTask(
          "github-app-webhook",
          { delivery: verified.delivery, payload: verified.payload },
          {
            debounce: {
              key: deploymentDebounceKey(verified.payload, verified.delivery),
              delay: "30s",
              mode: "trailing",
            },
          },
        );
        if (queued) return jsonNoStore({ result: "queued" }, 202);
        try {
          const result = await handleDeploymentStatus(verified.payload);
          return jsonNoStore({ result }, 202);
        } catch (error) {
          await releaseDelivery(verified.delivery);
          throw error;
        }
      },
    },
  },
});
