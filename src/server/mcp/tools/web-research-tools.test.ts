import {
  mocks,
  hold,
  toolContext,
  sentBody,
  contextResponse,
} from "./web-research-test-support";
import { describe, expect, it } from "vitest";
import { AppError } from "@/server/lib/errors";
import { getBrandProfileTool, searchNewsTool } from "./company-research-tools";
import { scrapePageTool } from "./scrape-page-tool";
import { searchWebTool } from "./web-research-tools";
import { textContent } from "./tool-test-support";

const html = `<html><head><title>Best CRM</title><meta name="description" content="Compare CRMs"><link rel="canonical" href="https://example.com/crm"></head><body><h1>Best CRM for startups</h1><p>Ten tools compared.</p><a href="/pricing">Pricing</a><a href="https://other.example/">Other</a></body></html>`;
describe("scrape_page", () => {
  it("INC-014: refuses web research before contacting the provider when the spend limit is reached", async () => {
    mocks.reserve.mockRejectedValueOnce(
      new AppError("SPEND_LIMIT_REACHED", "Monthly limit reached"),
    );
    await expect(
      scrapePageTool.handler(
        { projectId: "project_1", url: "https://example.com/" },
        toolContext,
      ),
    ).rejects.toMatchObject({ code: "SPEND_LIMIT_REACHED" });
    expect(mocks.contextFetch).not.toHaveBeenCalled();
  });

  it("INC-021: settles reported credits even when the response stream fails", async () => {
    mocks.contextFetch.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error("connection lost"));
          },
        }),
        { headers: { "x-credits-used": "1" } },
      ),
    );
    await expect(
      scrapePageTool.handler(
        { projectId: "project_1", url: "https://example.com/crm" },
        toolContext,
      ),
    ).rejects.toThrow();
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.objectContaining({
        hold,
        costs: [{ costUsd: 0.0009, path: ["context", "web", "scrape"] }],
      }),
    );
  });
  it("holds the page-read price, sends only server-set options, and settles on reported credits", async () => {
    mocks.contextFetch.mockResolvedValue(
      contextResponse({
        url: "https://example.com/crm",
        html: { success: true, data: html },
        markdown: { success: true, data: "# Best CRM\n\nTen tools compared." },
        metadata: {
          headings: [
            { level: 1, text: "Best CRM for startups" },
            { level: 2, text: "Pricing" },
          ],
          jsonLd: [{ "@graph": [{ "@type": "Article" }] }],
        },
      }),
    );

    const result = await scrapePageTool.handler(
      { projectId: "project_1", url: "https://example.com/crm" },
      toolContext,
    );

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        callCredits: [2],
        creditFeature: "web_research",
      }),
    );
    // No browser actions, headers, profiles or policies reach the provider,
    // and the only tag is the opaque organization id.
    expect(sentBody()).toEqual({
      url: "https://example.com/crm",
      sharedParams: { mainContentOnly: true },
      formats: { html: true, markdown: true, highlights: false },
      timeoutOpts: { milliseconds: 45_000, behavior: "fail" },
      tags: ["org_123"],
    });
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.objectContaining({
        hold,
        creditFeature: "web_research",
        costs: [{ costUsd: 0.0009, path: ["context", "web", "scrape"] }],
      }),
    );
    expect(result.structuredContent).toMatchObject({
      seo: {
        title: "Best CRM",
        metaDescription: "Compare CRMs",
        canonical: "https://example.com/crm",
        h1: ["Best CRM for startups"],
        h2: ["Pricing"],
        schemaTypes: ["Article"],
        internalLinks: 1,
        externalLinks: 1,
      },
      content: "# Best CRM\n\nTen tools compared.",
      contentTruncated: false,
    });
  });

  it.each([
    "http://127.0.0.1/admin",
    "http://metadata.google.internal/",
    Object.assign(new URL("https://example.com/"), {
      username: "user",
      password: "fixture",
    }).href,
  ])("refuses %s before holding credits or calling out", async (url) => {
    await expect(
      scrapePageTool.handler({ projectId: "project_1", url }, toolContext),
    ).rejects.toThrow("public http or https URL");
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.contextFetch).not.toHaveBeenCalled();
  });
});

describe("web research provider errors", () => {
  it.each([
    [402, "Web tools are temporarily unavailable"],
    [429, "busy right now. Retry in a few seconds"],
    [408, "timed out"],
    [504, "timed out"],
  ])(
    "answers a %i in neutral copy and charges nothing",
    async (status, message) => {
      mocks.contextFetch.mockResolvedValue(
        contextResponse(
          {
            error_code: "USAGE_EXCEEDED",
            message: "Upgrade at context.dev/pricing",
            key_metadata: { credits_consumed: 0 },
          },
          status,
        ),
      );

      const call = searchWebTool.handler(
        { projectId: "project_1", query: "best crm" },
        toolContext,
      );

      await expect(call).rejects.toThrow(message);
      await expect(call).rejects.not.toThrow(/context/i);
      expect(mocks.settle).toHaveBeenCalledWith(
        expect.objectContaining({ costs: [] }),
      );
    },
  );

  it("tells a self-hosted operator to set the key, without calling out", async () => {
    mocks.isHosted.mockResolvedValue(false);
    mocks.getContextFetch.mockResolvedValue(null);

    await expect(
      searchWebTool.handler(
        { projectId: "project_1", query: "best crm" },
        toolContext,
      ),
    ).rejects.toThrow("Set CONTEXT_API_KEY");
    expect(mocks.reserve).not.toHaveBeenCalled();
  });

  it("does not meter a self-hosted deployment", async () => {
    mocks.isHosted.mockResolvedValue(false);
    mocks.contextFetch.mockResolvedValue(contextResponse({ results: [] }));

    const result = await searchWebTool.handler(
      { projectId: "project_1", query: "best crm" },
      toolContext,
    );

    expect(textContent(result)).toBe('No results for "best crm".');
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.settle).not.toHaveBeenCalled();
  });

  it("maps per-output REQUEST_TIMEOUT to a timeout and wraps truncated JSON as AppError", async () => {
    const req = { projectId: "project_1", url: "https://example.com/" };
    mocks.contextFetch.mockResolvedValueOnce(
      contextResponse({
        url: req.url,
        html: { success: false, data: null, error_code: "REQUEST_TIMEOUT" },
        markdown: { success: false, data: null, error_code: "REQUEST_TIMEOUT" },
      }),
    );
    await expect(scrapePageTool.handler(req, toolContext)).rejects.toThrow(
      "timed out",
    );

    mocks.contextFetch.mockResolvedValueOnce(
      new Response("{truncated", { status: 200 }),
    );
    const err = await scrapePageTool
      .handler(req, toolContext)
      .catch((error: unknown) => error);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: "INTERNAL_ERROR" });
  });
});

describe("get_brand_profile", () => {
  it("parses nullable fields like employees: null and drops incomplete asset entries", async () => {
    mocks.contextFetch.mockResolvedValue(
      contextResponse({
        brand: {
          domain: "example.com",
          title: "Example",
          employees: null,
          address: null,
          colors: [{ hex: "#635BFF" }, { name: "missing hex" }],
          logos: [{ url: "https://cdn.example/logo.svg", mode: null }, {}],
          socials: [
            { type: "x", url: "https://x.com/example" },
            { type: "linkedin" },
          ],
          industries: { eic: [{ industry: "Technology", subindustry: null }] },
          links: { pricing: "https://example.com/pricing", careers: null },
        },
        key_metadata: { credits_consumed: 10 },
      }),
    );

    const result = await getBrandProfileTool.handler(
      { projectId: "project_1", domain: "example.com" },
      toolContext,
    );

    expect(result.structuredContent).toMatchObject({
      name: "Example",
      employees: null,
      location: null,
      colors: ["#635BFF"],
      logos: [{ url: "https://cdn.example/logo.svg", mode: null, type: null }],
      socials: [{ type: "x", url: "https://x.com/example" }],
      industries: ["Technology"],
      links: { pricing: "https://example.com/pricing" },
    });
  });

  it("holds 12 credits and settles a lookup that found nothing for free", async () => {
    mocks.contextFetch.mockResolvedValue(
      contextResponse(
        { error_code: "NOT_FOUND", key_metadata: { credits_consumed: 0 } },
        400,
      ),
    );

    await expect(
      getBrandProfileTool.handler(
        { projectId: "project_1", domain: "example.com" },
        toolContext,
      ),
    ).rejects.toThrow("No brand profile was found");
    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({ callCredits: [12] }),
    );
    expect(mocks.settle).toHaveBeenCalledWith(
      expect.objectContaining({ costs: [] }),
    );
  });
});

describe("search_news", () => {
  it("normalizes domain input and rejects impossible calendar dates before holding credits", async () => {
    await expect(
      searchNewsTool.handler(
        { projectId: "project_1", query: "ai", from: "2026-02-31" },
        toolContext,
      ),
    ).rejects.toThrow("Invalid date");
    expect(mocks.reserve).not.toHaveBeenCalled();

    mocks.contextFetch.mockResolvedValue(
      contextResponse({ data: [], key_metadata: { credits_consumed: 0 } }),
    );
    const result = await searchNewsTool.handler(
      { projectId: "project_1", domain: "https://www.Stripe.com/news" },
      toolContext,
    );

    expect(sentBody()).toMatchObject({
      searchBy: { entity: { type: "domain", domain: "stripe.com" } },
    });
    expect(result.structuredContent).toMatchObject({ nextCursor: null });
  });
});

describe("scrape_page options (site readers, screenshots, JSON extraction)", () => {
  it("runs a prebuilt site reader without HTML/Markdown scraping and returns parsed data", async () => {
    mocks.contextFetch.mockResolvedValue(
      contextResponse({
        url: "https://www.reddit.com/r/seo/comments/abc/test",
        parsed: {
          success: true,
          data: { title: "Best SEO tools", comments: [{ body: "OpenSEO" }] },
        },
      }),
    );

    const result = await scrapePageTool.handler(
      {
        projectId: "project_1",
        url: "https://www.reddit.com/r/seo/comments/abc/test",
        parser: "reddit-post",
        parserLimit: 25,
      },
      toolContext,
    );

    expect(sentBody()).toEqual({
      url: "https://www.reddit.com/r/seo/comments/abc/test",
      formats: { parse: true },
      parseParams: { type: "prebuilt", parser: "reddit-post", limit: 25 },
      timeoutOpts: { milliseconds: 45_000, behavior: "fail" },
      tags: ["org_123"],
    });
    expect(result.structuredContent).toMatchObject({
      parser: "reddit-post",
      parsed: { title: "Best SEO tools" },
    });
  });

  it("attaches screenshots as an MCP image block without dumping base64 into structuredContent", async () => {
    mocks.contextFetch.mockResolvedValue(
      contextResponse({
        url: "https://example.com/",
        html: { success: true, data: html },
        markdown: { success: true, data: "# Example" },
        screenshot: {
          success: true,
          data: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        },
      }),
    );

    const result = await scrapePageTool.handler(
      {
        projectId: "project_1",
        url: "https://example.com/",
        screenshot: "viewport",
      },
      toolContext,
    );

    expect(sentBody()).toMatchObject({
      formats: {
        html: true,
        markdown: true,
        highlights: false,
        screenshot: true,
      },
      screenshotParams: { area: "viewport", format: "jpeg" },
    });
    expect(result.content).toContainEqual({
      type: "image",
      data: "/9j/4AAQSkZJRg==",
      mimeType: "image/jpeg",
    });
    expect(result.structuredContent).toMatchObject({
      screenshot: { captured: true, mimeType: "image/jpeg" },
    });
    expect(JSON.stringify(result.structuredContent)).not.toContain("/9j/4AAQ");
  });

  it("holds +4 provider credits for JSON extraction and returns the extracted object", async () => {
    const schema = {
      type: "object",
      properties: { plans: { type: "array", items: { type: "string" } } },
    };
    mocks.contextFetch.mockResolvedValue(
      contextResponse({
        url: "https://example.com/pricing",
        html: { success: true, data: html },
        markdown: { success: true, data: "Pro $29" },
        json: { success: true, data: { plans: ["Pro $29"] } },
        key_metadata: { credits_consumed: 5 },
      }),
    );

    const result = await scrapePageTool.handler(
      {
        projectId: "project_1",
        url: "https://example.com/pricing",
        jsonSchema: schema,
        jsonInstructions: "List plan names and monthly prices.",
      },
      toolContext,
    );

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        callCredits: [6],
        creditFeature: "web_research",
      }),
    );
    expect(sentBody()).toMatchObject({
      formats: { html: true, markdown: true, highlights: false, json: true },
      jsonParams: {
        schema,
        instructions: "List plan names and monthly prices.",
      },
    });
    expect(result.structuredContent).toMatchObject({
      extractedJson: { plans: ["Pro $29"] },
      extractedJsonTruncated: false,
    });
  });
});
