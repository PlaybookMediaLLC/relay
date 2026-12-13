import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/server/lib/errors";
import { classifyError } from "@/server/lib/logger";
import {
  enrichRequestContext,
  runWithRequestContext,
} from "@/server/lib/requestContext";
import {
  getRequestCorrelationId,
  preloadTracing,
  safeSpanErrorType,
  withSpan,
} from "./tracing";

const enterSpan = vi.hoisted(() =>
  vi.fn(
    (
      _name: string,
      callback: (span: { setAttribute: ReturnType<typeof vi.fn> }) => unknown,
    ) => {
      const span = { setAttribute: vi.fn() };
      spanCalls.push(span);
      return callback(span);
    },
  ),
);
const spanCalls = vi.hoisted(
  () => [] as Array<{ setAttribute: ReturnType<typeof vi.fn> }>,
);

vi.mock("cloudflare:workers", () => ({
  tracing: { enterSpan },
}));

describe("tracing helper", () => {
  beforeEach(() => {
    enterSpan.mockClear();
    spanCalls.length = 0;
  });

  it("preloads cloudflare:workers tracing and records attributes on spans", async () => {
    await preloadTracing();
    const result = await withSpan(
      "api.route",
      {
        "http.request.method": "GET",
        "url.path": "/api/health",
        ignored: undefined,
      },
      async (span) => {
        span?.setAttribute("http.response.status_code", 200);
        return "ok";
      },
    );

    expect(result).toBe("ok");
    expect(enterSpan).toHaveBeenCalledWith("api.route", expect.any(Function));
    expect(spanCalls[0]?.setAttribute.mock.calls).toEqual([
      ["http.request.method", "GET"],
      ["url.path", "/api/health"],
      ["http.response.status_code", 200],
    ]);
  });

  it("records only the safe error code/type and never error messages", async () => {
    const err = new AppError("RATE_LIMITED", "Sensitive customer payload here");
    await expect(
      withSpan("mcp.tool", { "mcp.tool.name": "audit" }, async () => {
        throw err;
      }),
    ).rejects.toBe(err);

    expect(spanCalls[0]?.setAttribute).toHaveBeenCalledWith(
      "error.type",
      "RATE_LIMITED",
    );
    expect(safeSpanErrorType(err)).toBe("RATE_LIMITED");
    expect(
      safeSpanErrorType(
        Object.assign(new Error("raw pg detail"), { code: "23505" }),
      ),
    ).toBe("23505");
  });

  it("extracts cf-ray or x-request-id for correlation", () => {
    expect(
      getRequestCorrelationId(
        new Request("https://relay.playbookmedia.io/api/health", {
          headers: { "cf-ray": "ray-123", "x-request-id": "req-456" },
        }),
      ),
    ).toBe("ray-123");
    expect(
      getRequestCorrelationId(
        new Request("https://relay.playbookmedia.io/api/health", {
          headers: { "x-request-id": "req-456" },
        }),
      ),
    ).toBe("req-456");
    expect(
      getRequestCorrelationId(
        new Request("https://relay.playbookmedia.io/api/health"),
      ),
    ).toBeUndefined();
  });

  it("propagates ambient request context and rich error classification onto spans", async () => {
    await preloadTracing();
    const err = new AppError("UPSTREAM_UNAVAILABLE", "provider 503");

    await expect(
      runWithRequestContext(
        { requestId: "req-99", cfRay: "ray-99", surface: "api" },
        async () => {
          enrichRequestContext({
            organizationId: "org-1",
            projectId: "proj-2",
          });
          return withSpan("provider.dataforseo", {}, async () => {
            throw err;
          });
        },
      ),
    ).rejects.toBe(err);

    expect(spanCalls[0]?.setAttribute).toHaveBeenCalledWith(
      "relay.organization_id",
      "org-1",
    );
    expect(spanCalls[0]?.setAttribute).toHaveBeenCalledWith(
      "relay.project_id",
      "proj-2",
    );
    expect(spanCalls[0]?.setAttribute).toHaveBeenCalledWith(
      "error.category",
      "upstream",
    );
    expect(spanCalls[0]?.setAttribute).toHaveBeenCalledWith(
      "error.retryable",
      true,
    );

    const classified = classifyError(err);
    expect(classified.errorCategory).toBe("upstream");
    expect(classified.retryable).toBe(true);
    expect(classified.errorCode).toBe("UPSTREAM_UNAVAILABLE");
  });
});
