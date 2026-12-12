import { afterEach, expect, it, vi } from "vitest";
import { triggerRealtimeTask } from "./triggerClient";

const config = vi.hoisted(() => ({ endpoint: "" }));
vi.mock("./internalAuth", () => ({ growthJobsMode: async () => "trigger" }));
vi.mock("@/server/lib/runtime-env", () => ({
  getOptionalEnvValue: async (name: string) =>
    name === "TRIGGER_API_URL" ? config.endpoint : "fixture",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  config.endpoint = "";
});

it("INC-028: requests read access to only the accepted docs run", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: "run_docs" }))
    .mockResolvedValueOnce(Response.json({ token: "scoped" }));
  vi.stubGlobal("fetch", send);
  const run = await triggerRealtimeTask("ondemand-project-job", {
    kind: "index_docs",
  });
  expect(run).toEqual({ runId: "run_docs", publicAccessToken: "scoped" });
  const tokenRequest = new Request(
    "https://api.trigger.dev/api/v1/auth/public-tokens",
    send.mock.calls[1]?.[1],
  );
  expect(await tokenRequest.json()).toEqual({
    scopes: ["read:runs:run_docs"],
    expirationTime: "30m",
  });
});

it("INC-028: never publishes a custom issuer's token to the default polling client", async () => {
  config.endpoint = "https://jobs.example.org";
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: "run_docs" }))
    .mockResolvedValueOnce(Response.json({ token: "private-issuer" }));
  vi.stubGlobal("fetch", send);
  await expect(
    triggerRealtimeTask("ondemand-project-job", { kind: "index_docs" }),
  ).resolves.toEqual({ runId: "run_docs", publicAccessToken: null });
  expect(send).toHaveBeenCalledTimes(1);
});
