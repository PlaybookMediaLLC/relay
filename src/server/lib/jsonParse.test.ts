import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { parseJsonWithSchema, readJsonResponseWithSchema } from "./jsonParse";

describe("parseJsonWithSchema", () => {
  const sampleSchema = z.object({ ok: z.boolean(), count: z.number().int() });

  it("returns validated data for valid JSON matching schema", () => {
    expect(
      parseJsonWithSchema('{"ok":true,"count":3}', sampleSchema, "test-api"),
    ).toEqual({ ok: true, count: 3 });
  });

  it("converts malformed HTML/non-JSON responses into typed UPSTREAM_ERROR instead of SyntaxError", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() =>
      parseJsonWithSchema("<html>502 Bad Gateway</html>", sampleSchema, "maps"),
    ).toThrow(/Malformed JSON response from maps/);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"boundary.json_parse_failed"'),
    );
    warnSpy.mockRestore();
  });

  it("converts schema drift into typed UPSTREAM_ERROR", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = new Response(JSON.stringify({ ok: "not-bool" }), {
      status: 200,
    });
    await expect(
      readJsonResponseWithSchema(res, sampleSchema, "maps"),
    ).rejects.toMatchObject({ code: "UPSTREAM_UNAVAILABLE" });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"boundary.json_schema_mismatch"'),
    );
    warnSpy.mockRestore();
  });
});
