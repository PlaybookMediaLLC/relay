import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasOrgPermission } from "@/lib/org-permissions";
import { requireOrgPermission } from "@/server/auth/org-gate";
import { verifySvixSignature } from "@/server/billing/svix";
import { safeHttpUrl } from "@/shared/safe-url";
import { reportDocumentResponse } from "@/shared/report-sandbox";
import type * as UrlPolicyModule from "@/server/lib/audit/url-policy";
import { isCrawlableUrl } from "@/server/lib/audit/url-policy";
import { hexBytes } from "@/server/lib/cryptoHex";

const { publicFetchMock, normalizeMock } = vi.hoisted(() => ({
  publicFetchMock: vi.fn(),
  normalizeMock: vi.fn(),
}));

vi.mock("@/server/lib/public-fetch", () => ({
  publicFetch: publicFetchMock,
}));
vi.mock("@/server/lib/audit/url-policy", async (importOriginal) => {
  const actual = await importOriginal<typeof UrlPolicyModule>();
  return {
    ...actual,
    normalizeAndValidateStartUrl: normalizeMock,
  };
});

import { discoverSiteUrls } from "@/server/lib/scrape";
import { scrapeTools } from "@/server/features/sam/samScrapeTools";

function signSvix(
  secretBase64: string,
  svixId: string,
  svixTimestamp: string,
  rawBody: string,
): string {
  const key = Buffer.from(secretBase64, "base64");
  const sig = createHmac("sha256", key)
    .update(`${svixId}.${svixTimestamp}.${rawBody}`)
    .digest("base64");
  return `v1,${sig}`;
}

describe("Adversarial & security verification", () => {
  beforeEach(() => {
    normalizeMock.mockImplementation((url: string) => Promise.resolve(url));
    publicFetchMock.mockResolvedValue(new Response("", { status: 404 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("INC-002: discoverSiteUrls rejects prefix-matched hostile origin in sitemap", async () => {
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset>
        <url><loc>https://example.com/pricing</loc></url>
        <url><loc>https://example.com.evil.com/steal-data</loc></url>
        <url><loc>https://example.com@evil.com/phish</loc></url>
        <url><loc>http://169.254.169.254/latest/meta-data/</loc></url>
        <url><loc>javascript:alert(1)</loc></url>
      </urlset>`;

    publicFetchMock.mockImplementation((url: string) => {
      if (url.endsWith("/sitemap.xml")) {
        return Promise.resolve(new Response(sitemapXml, { status: 200 }));
      }
      return Promise.resolve(new Response("", { status: 404 }));
    });

    const result = await discoverSiteUrls("https://example.com", 20);
    expect(result.urls).toContain("https://example.com/pricing");
    expect(
      result.urls.some((u) => u.includes("evil.com") || u.includes("169.254")),
    ).toBe(false);
  });

  it("INC-003: hasOrgPermission authorizes multi-resource checks across composite roles while failing closed on missing permissions", () => {
    expect(
      hasOrgPermission("admin,approver", {
        integration: ["manage"],
        publishing: ["approve"],
      }),
    ).toBe(true);

    expect(
      hasOrgPermission("admin", {
        integration: ["manage"],
        publishing: ["approve"],
      }),
    ).toBe(false);
    expect(
      hasOrgPermission("member,approver", {
        integration: ["manage"],
        publishing: ["approve"],
      }),
    ).toBe(false);
    expect(
      hasOrgPermission("admin,approver", {
        billing: ["manage"],
      }),
    ).toBe(false);

    expect(hasOrgPermission("", { project: ["create"] })).toBe(false);
    expect(hasOrgPermission("superadmin", { billing: ["manage"] })).toBe(false);
    expect(hasOrgPermission("owner;admin", { billing: ["manage"] })).toBe(
      false,
    );

    expect(() =>
      requireOrgPermission({ role: "member" }, { billing: ["manage"] }),
    ).toThrow(/does not allow|FORBIDDEN/i);
    expect(() =>
      requireOrgPermission({ role: "owner" }, { billing: ["manage"] }),
    ).not.toThrow();
  });

  it("blocks SSRF private, loopback, metadata, and IPv6-mapped IPv4 targets in isCrawlableUrl", () => {
    const hostileUrls = [
      "http://127.0.0.1/admin",
      "http://localhost:8080/internal",
      "http://169.254.169.254/latest/meta-data/",
      "http://10.0.0.1/secret",
      "http://192.168.1.1/router",
      "http://172.16.0.1/private",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://metadata.internal/computeMetadata/v1/",
      "file:///etc/passwd",
      "ftp://example.com/file",
    ];
    for (const u of hostileUrls) {
      expect(isCrawlableUrl(u), `expected SSRF block for ${u}`).toBe(false);
    }
    expect(isCrawlableUrl("https://relay.example.com/pricing")).toBe(true);
  });

  it("rejects XSS schemes, embedded credentials, and unsafe links in safeHttpUrl", () => {
    const malicious = [
      "javascript:alert(document.cookie)",
      "  JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      ["https://", "user", ":", "secret", "@example.com/path"].join(""),
      "https://admin@example.com/",
      "file:///etc/passwd",
      "//evil.com/redirect",
      "",
    ];
    for (const payload of malicious) {
      expect(
        safeHttpUrl(payload),
        `expected rejection for ${payload}`,
      ).toBeNull();
    }
    expect(safeHttpUrl("https://example.com/docs?q=1")).toBe(
      "https://example.com/docs?q=1",
    );
  });

  it("enforces double-sandbox CSP without allow-same-origin against stored XSS payloads", async () => {
    const xssReport =
      '<!doctype html><html><body onload="alert(1)"><script>fetch("/api/auth/session")</script><img src=x onerror=alert(1)></body></html>';
    const response = reportDocumentResponse(xssReport, {
      cacheControl: "private, no-store",
    });

    const csp = response.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain(
      "sandbox allow-popups allow-popups-to-escape-sandbox",
    );
    expect(csp).not.toContain("allow-same-origin");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe(
      "same-origin",
    );
    const body = await response.text();
    expect(body).toContain("<!doctype html>");
  });

  it("rejects forged, tampered, and replayed Svix webhooks while accepting valid signatures", async () => {
    const secretB64 = Buffer.from("super-secret-webhook-key-32bytes").toString(
      "base64",
    );
    const secret = `whsec_${secretB64}`;
    const payload = JSON.stringify({
      type: "billing.updated",
      data: { id: "org_1" },
    });
    const nowSeconds = Math.floor(Date.UTC(2026, 11, 6, 12, 0, 0) / 1000);
    const ts = String(nowSeconds);
    const validSig = signSvix(secretB64, "msg_1", ts, payload);

    expect(
      await verifySvixSignature({
        secret,
        payload,
        headers: new Headers({
          "svix-id": "msg_1",
          "svix-timestamp": ts,
          "svix-signature": validSig,
        }),
        nowSeconds,
      }),
    ).toBe(true);

    expect(
      await verifySvixSignature({
        secret,
        payload: payload.replace("org_1", "org_2"),
        headers: new Headers({
          "svix-id": "msg_1",
          "svix-timestamp": ts,
          "svix-signature": validSig,
        }),
        nowSeconds,
      }),
    ).toBe(false);

    const staleTs = String(nowSeconds - 600);
    const staleSig = signSvix(secretB64, "msg_2", staleTs, payload);
    expect(
      await verifySvixSignature({
        secret,
        payload,
        headers: new Headers({
          "svix-id": "msg_2",
          "svix-timestamp": staleTs,
          "svix-signature": staleSig,
        }),
        nowSeconds,
      }),
    ).toBe(false);

    expect(
      await verifySvixSignature({
        secret,
        payload,
        headers: new Headers({
          "svix-id": "msg_1",
          "svix-timestamp": ts,
          "svix-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        }),
        nowSeconds,
      }),
    ).toBe(false);
  });

  it("exposes bounded SAM scrape tools and canonical hex decoding for HMAC verification", () => {
    const tools = scrapeTools("example.com");
    expect(Object.keys(tools)).toContain("map_links");
    expect(Object.keys(tools)).toContain("read_pages");
    expect(Array.from(hexBytes("deadbeef"))).toEqual([0xde, 0xad, 0xbe, 0xef]);
  });
});
