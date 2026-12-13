import { describe, expect, it } from "vitest";
import { buildTriggerTelemetry, injectTraceHeaders } from "./otel";

describe("trigger/otel", () => {
  it("returns undefined when AXIOM_API_TOKEN is empty", () => {
    expect(buildTriggerTelemetry({ apiToken: "" })).toBeUndefined();
    expect(buildTriggerTelemetry({ apiToken: "   " })).toBeUndefined();
  });

  it("configures Axiom OTLP trace and log exporters by default", () => {
    const telemetry = buildTriggerTelemetry({
      apiToken: "xaat-test-token",
      otlpEndpoint: "https://api.axiom.co/",
      tracesDataset: "relay-traces-production",
      logsDataset: "relay-logs-production",
    });

    expect(telemetry).toBeDefined();
    expect(telemetry?.exporters).toHaveLength(1);
    expect(telemetry?.logExporters).toHaveLength(1);
  });

  it("omits log exporter when OTEL_LOGS_ENABLED=false", () => {
    const telemetry = buildTriggerTelemetry({
      apiToken: "xaat-test-token",
      logsEnabled: "false",
    });

    expect(telemetry?.exporters).toHaveLength(1);
    expect(telemetry?.logExporters).toBeUndefined();
  });

  it("preserves existing headers when injecting trace context", () => {
    const headers = injectTraceHeaders({
      "x-relay-signature": "abc",
    });
    expect(headers["x-relay-signature"]).toBe("abc");
  });
});
