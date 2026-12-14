import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLiveMetadata, parseLiveMetadata } from "./liveMetadata";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("live page metadata", () => {
  it("reads the title and description in any attribute order, with entities", () => {
    expect(
      parseLiveMetadata(
        `<head><title>Plans &amp; pricing |  Example</title>
        <meta content='Choose a plan &#8212; today.' name="description" /></head>`,
      ),
    ).toEqual({
      title: "Plans & pricing | Example",
      description: "Choose a plan — today.",
      canonical: null,
      canonicalCount: 0,
    });
  });

  it("reads one canonical regardless of attribute order and decodes entities", () => {
    expect(
      parseLiveMetadata(
        '<link href="https://example.com/pricing?plan=pro&amp;term=year" data-a="1" rel="alternate canonical" />',
      ),
    ).toMatchObject({
      canonical: "https://example.com/pricing?plan=pro&term=year",
      canonicalCount: 1,
    });
  });

  it("never treats duplicate canonical links as verified", () => {
    expect(
      parseLiveMetadata(
        '<link rel="canonical" href="/a"><link href="/b" rel="canonical">',
      ),
    ).toMatchObject({ canonical: null, canonicalCount: 2 });
  });

  it("refuses a private address before any request", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(fetchLiveMetadata("http://127.0.0.1/admin")).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
