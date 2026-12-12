import { describe, expect, it } from "vitest";
import {
  itemSchema,
  parsePayloadOrAbort,
  requireTriggerConfig,
} from "./growthSchemas";

describe("Trigger.dev boundary validation", () => {
  const testSecret = "a".repeat(32);
  it("fails fast instead of signing with an empty secret or fetching undefined URL", () => {
    expect(() => requireTriggerConfig({})).toThrow(
      /Invalid Trigger\.dev configuration/,
    );
    expect(() =>
      requireTriggerConfig({
        GROWTH_JOBS_SECRET: "short",
        RELAY_INTERNAL_URL: "https://relay.example.com",
      }),
    ).toThrow(/GROWTH_JOBS_SECRET/);
    expect(() =>
      requireTriggerConfig({
        GROWTH_JOBS_SECRET: testSecret,
        RELAY_INTERNAL_URL: "not-a-url",
      }),
    ).toThrow(/RELAY_INTERNAL_URL/);
  });

  it("returns normalized baseUrl and secret when valid", () => {
    expect(
      requireTriggerConfig({
        GROWTH_JOBS_SECRET: testSecret,
        RELAY_INTERNAL_URL: "https://relay.example.com/",
      }),
    ).toEqual({
      secret: testSecret,
      baseUrl: "https://relay.example.com",
    });
  });

  it("aborts immediately on malformed task payloads", () => {
    expect(() =>
      parsePayloadOrAbort(itemSchema, { kind: "", projectId: "p1" }, "test"),
    ).toThrow(/Invalid payload for test/);
  });
});
