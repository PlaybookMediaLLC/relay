import { context, propagation } from "@opentelemetry/api";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import type { TriggerConfig } from "@trigger.dev/sdk";

const DEFAULT_AXIOM_ENDPOINT = "https://api.axiom.co";
const DEFAULT_TRACES_DATASET = "relay-traces-production";
const DEFAULT_LOGS_DATASET = "relay-logs-production";

export interface AxiomTriggerTelemetryOptions {
  readonly apiToken?: string;
  readonly otlpEndpoint?: string;
  readonly tracesDataset?: string;
  readonly logsDataset?: string;
  readonly logsEnabled?: string;
}

function normalizeEndpoint(raw: string | undefined): string {
  const trimmed = raw?.trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_AXIOM_ENDPOINT;
}

/**
 * Builds Trigger.dev v4 OTLP trace and log exporters pointing at Axiom when
 * `AXIOM_API_TOKEN` is configured. Returns `undefined` when unconfigured so
 * local dev and tests make zero outbound telemetry calls.
 */
export function buildTriggerTelemetry(
  options: AxiomTriggerTelemetryOptions = {
    apiToken: process.env.AXIOM_API_TOKEN,
    otlpEndpoint: process.env.AXIOM_OTLP_ENDPOINT,
    tracesDataset: process.env.AXIOM_TRACES_DATASET,
    logsDataset: process.env.AXIOM_LOGS_DATASET,
    logsEnabled: process.env.OTEL_LOGS_ENABLED,
  },
): TriggerConfig["telemetry"] | undefined {
  const token = options.apiToken?.trim();
  if (!token) {
    return undefined;
  }

  const endpoint = normalizeEndpoint(options.otlpEndpoint);
  const tracesDataset = options.tracesDataset?.trim() || DEFAULT_TRACES_DATASET;
  const logsDataset = options.logsDataset?.trim() || DEFAULT_LOGS_DATASET;
  const logsEnabled = options.logsEnabled?.trim() !== "false";

  const exporters = [
    new OTLPTraceExporter({
      url: `${endpoint}/v1/traces`,
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Axiom-Dataset": tracesDataset,
      },
    }),
  ];

  const logExporters = logsEnabled
    ? [
        new OTLPLogExporter({
          url: `${endpoint}/v1/logs`,
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Axiom-Dataset": logsDataset,
          },
        }),
      ]
    : undefined;

  return {
    exporters,
    ...(logExporters ? { logExporters } : {}),
  };
}

/**
 * Injects W3C Trace Context headers (`traceparent`, `tracestate`) from the
 * active OpenTelemetry context into an outbound request header bag so
 * Trigger.dev runs link to Relay Cloudflare Worker traces in Axiom.
 */
export function injectTraceHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  propagation.inject(context.active(), headers);
  return headers;
}
