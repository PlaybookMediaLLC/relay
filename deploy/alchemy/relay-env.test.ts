import { readFileSync } from "node:fs";
import { ConfigProvider, Effect } from "effect";
import { expect, it } from "vitest";
import { relayBindings, relayObservability } from "./relay-env.ts";

const base = { enabled: true, traces: { enabled: true } };
const deploy = (env: Record<string, string>) =>
  Effect.runSync(
    Effect.provide(
      relayObservability(base),
      ConfigProvider.layer(ConfigProvider.fromUnknown(env)),
    ),
  );

it("keeps the upstream settings when both switches are off", () => {
  expect(deploy({})).toEqual(base);
});

it("exports 1% of traces, and logs only on their own switch", () => {
  // Logs can quote customer content, so traces alone must not turn them on.
  expect(deploy({ OTEL_ENABLED: "true" })).toEqual({
    enabled: true,
    traces: {
      enabled: true,
      headSamplingRate: 0.01,
      destinations: ["axiom-traces"],
    },
  });
  expect(deploy({ OTEL_LOGS_ENABLED: "true" })).toEqual({
    ...base,
    logs: {
      enabled: true,
      invocationLogs: true,
      headSamplingRate: 0.01,
      destinations: ["axiom-logs"],
    },
  });
});

it("supports independent OTEL_LOGS_SAMPLING_RATE for error-preserving log capture", () => {
  expect(
    deploy({
      OTEL_ENABLED: "true",
      OTEL_LOGS_ENABLED: "true",
      OTEL_SAMPLING_RATE: "0.01",
      OTEL_LOGS_SAMPLING_RATE: "1",
    }),
  ).toEqual({
    enabled: true,
    traces: {
      enabled: true,
      headSamplingRate: 0.01,
      destinations: ["axiom-traces"],
    },
    logs: {
      enabled: true,
      invocationLogs: true,
      headSamplingRate: 1,
      destinations: ["axiom-logs"],
    },
  });
});

it("stops the deploy on a sample rate outside 0 to 1", () => {
  expect(() =>
    deploy({ OTEL_ENABLED: "true", OTEL_SAMPLING_RATE: "2" }),
  ).toThrow(/OTEL_SAMPLING_RATE/);
  expect(() =>
    deploy({ OTEL_LOGS_ENABLED: "true", OTEL_LOGS_SAMPLING_RATE: "2" }),
  ).toThrow(/OTEL_LOGS_SAMPLING_RATE/);
});

it("keeps fork rate-limit namespaceIds disjoint from upstream alchemy.run.ts", () => {
  const idsOf = (path: string) =>
    [...readFileSync(path, "utf8").matchAll(/namespaceId:\s*(\d+)/g)].map(
      (match) => Number(match[1]),
    );
  const upstream = idsOf("deploy/alchemy/alchemy.run.ts");
  const fork = idsOf("deploy/alchemy/relay-env.ts");
  expect(fork.length).toBeGreaterThan(0);
  expect(new Set(fork).size).toBe(fork.length);
  expect(fork.filter((id) => upstream.includes(id))).toEqual([]);
});

it("INC-025: both deployed workers enforce the same paid action limit", () => {
  const { app, audit } = relayBindings();
  expect(audit.PAID_ACTION_RATE_LIMIT).toMatchObject({
    name: "PAID_ACTION_RATE_LIMIT",
    namespaceId: "2001",
    simple: { limit: 30, period: 60 },
  });
  expect(app.PAID_ACTION_RATE_LIMIT).toBe(audit.PAID_ACTION_RATE_LIMIT);
  expect(audit).not.toHaveProperty("CI_CHECK_RATE_LIMIT");
});
