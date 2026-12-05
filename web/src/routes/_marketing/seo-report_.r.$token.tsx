import { createFileRoute, notFound } from "@tanstack/react-router";
import { env } from "cloudflare:workers";
import { NotFound } from "@/components/not-found";
import type { SeoReportEnv } from "@/lib/seo-report/config";
import { readReport } from "@/lib/seo-report/read";

// A written report, reached only by the link in its email. The link opens
// the report as a PDF in the browser, where it can be read and saved: there
// is no page to read it on.

// Bounded isolate-local cache of rendered PDF blobs keyed by token + writtenAt.
// Checked ONLY after `readReport()` confirms the report still exists and was
// not removed, so revoked links never leak while reloads skip double-pass PDF CPU.
const PDF_CACHE_MAX = 12;
const pdfCache = new Map<string, Blob>();

function getCachedPdf(key: string): Blob | null {
  const hit = pdfCache.get(key);
  if (!hit) return null;
  pdfCache.delete(key);
  pdfCache.set(key, hit);
  return hit;
}

function setCachedPdf(key: string, blob: Blob): void {
  pdfCache.set(key, blob);
  if (pdfCache.size > PDF_CACHE_MAX) {
    const oldest = pdfCache.keys().next().value;
    if (oldest) pdfCache.delete(oldest);
  }
}

export const Route = createFileRoute("/_marketing/seo-report_/r/$token")({
  server: {
    handlers: {
      GET: async ({ params, next }) => {
        const report = await readReport(
          env as unknown as SeoReportEnv,
          params.token,
        );
        // A link with no report behind it gets the site's "not found" page.
        if (!report) return next();
        const cacheKey = `${params.token}:${report.writtenAt}`;
        let pdf = getCachedPdf(cacheKey);
        if (!pdf) {
          // Loaded here, so the PDF library is only ever started to send a report.
          const { reportPdf } = await import("@/lib/seo-report/pdf");
          pdf = await reportPdf(report);
          setCachedPdf(cacheKey, pdf);
        }
        return new Response(pdf, {
          headers: {
            "Content-Type": "application/pdf",
            // The site is a checked hostname (site.ts), so it is safe in a file name.
            "Content-Disposition": `inline; filename="seo-report-${report.site}.pdf"`,
            "X-Robots-Tag": "noindex, nofollow",
            // The link is the only way to the report, so no cache may keep it.
            "Cache-Control": "private, no-store",
          },
        });
      },
    },
  },
  // The only page here is "not found", answered as a 404.
  loader: () => {
    throw notFound();
  },
  component: NotFound,
});
