import { sql } from "drizzle-orm";
import { chunk } from "remeda";
import { db } from "@/db";
import { getDatabaseProvider } from "@/db/provider";
import { DB_BATCH_SIZE, executeInBatches, runBatch } from "@/db/runBatch";
import { auditIssues, auditPages } from "@/db/schema";
import { deterministicAuditRowId } from "@/server/lib/audit/ids";
import type { DetectedIssue } from "@/server/lib/audit/issues/page-reporters";
import type { CrawledPageResult } from "@/server/lib/audit/types";
import { AUDIT_ISSUE_TYPES } from "@/shared/audit-issues";

function toAuditPageRow(auditId: string, page: CrawledPageResult) {
  return {
    id: page.id,
    auditId,
    url: page.url,
    statusCode: page.statusCode,
    redirectUrl: page.redirectUrl,
    title: page.title,
    metaDescription: page.metaDescription,
    canonicalUrl: page.canonicalUrl,
    robotsMeta: page.robotsMeta,
    xRobotsTag: page.xRobotsTag,
    headerCanonicalUrl: page.headerCanonicalUrl,
    ogTitle: page.ogTitle,
    ogDescription: page.ogDescription,
    ogImage: page.ogImage,
    h1Count: page.h1Count,
    h2Count: page.h2Count,
    h3Count: page.h3Count,
    h4Count: page.h4Count,
    h5Count: page.h5Count,
    h6Count: page.h6Count,
    wordCount: page.wordCount,
    contentHash: page.contentHash,
    imagesTotal: page.imagesTotal,
    imagesMissingAlt: page.imagesMissingAlt,
    internalLinkCount: page.links.filter((l) => l.isInternal).length,
    externalLinkCount: page.links.filter((l) => !l.isInternal).length,
    hasStructuredData: page.hasStructuredData,
    isIndexable: page.isIndexable,
    fetchClass: page.fetchClass,
    crawlDepth: page.crawlDepth,
    inSitemap: page.inSitemap,
    responseTimeMs: page.responseTimeMs,
  };
}

/**
 * Multi-row upsert for crawled audit pages on Postgres (1 RTT per batch instead
 * of 25-100 sequential single-row statements), keeping D1-safe chunking on SQLite.
 */
export async function upsertAuditPages(
  auditId: string,
  pages: CrawledPageResult[],
): Promise<void> {
  if (pages.length === 0) return;
  if (getDatabaseProvider() === "postgres") {
    const deduped = new Map<string, ReturnType<typeof toAuditPageRow>>();
    for (const page of pages) {
      deduped.set(page.id, toAuditPageRow(auditId, page));
    }
    const rows = [...deduped.values()];
    for (const batch of chunk(rows, 100)) {
      await db
        .insert(auditPages)
        .values(batch)
        .onConflictDoUpdate({
          target: auditPages.id,
          set: {
            url: sql`excluded.url`,
            statusCode: sql`excluded.status_code`,
            redirectUrl: sql`excluded.redirect_url`,
            title: sql`excluded.title`,
            metaDescription: sql`excluded.meta_description`,
            canonicalUrl: sql`excluded.canonical_url`,
            robotsMeta: sql`excluded.robots_meta`,
            xRobotsTag: sql`excluded.x_robots_tag`,
            headerCanonicalUrl: sql`excluded.header_canonical_url`,
            ogTitle: sql`excluded.og_title`,
            ogDescription: sql`excluded.og_description`,
            ogImage: sql`excluded.og_image`,
            h1Count: sql`excluded.h1_count`,
            h2Count: sql`excluded.h2_count`,
            h3Count: sql`excluded.h3_count`,
            h4Count: sql`excluded.h4_count`,
            h5Count: sql`excluded.h5_count`,
            h6Count: sql`excluded.h6_count`,
            wordCount: sql`excluded.word_count`,
            contentHash: sql`excluded.content_hash`,
            imagesTotal: sql`excluded.images_total`,
            imagesMissingAlt: sql`excluded.images_missing_alt`,
            internalLinkCount: sql`excluded.internal_link_count`,
            externalLinkCount: sql`excluded.external_link_count`,
            hasStructuredData: sql`excluded.has_structured_data`,
            isIndexable: sql`excluded.is_indexable`,
            fetchClass: sql`excluded.fetch_class`,
            crawlDepth: sql`excluded.crawl_depth`,
            inSitemap: sql`excluded.in_sitemap`,
            responseTimeMs: sql`excluded.response_time_ms`,
          },
        });
    }
    return;
  }

  await executeInBatches(pages, (tx, page) => {
    const row = toAuditPageRow(auditId, page);
    const { id: _id, auditId: _auditId, ...dataColumns } = row;
    return tx
      .insert(auditPages)
      .values(row)
      .onConflictDoUpdate({ target: auditPages.id, set: dataColumns });
  });
}

export async function insertIssues(auditId: string, issues: DetectedIssue[]) {
  const isPostgres = getDatabaseProvider() === "postgres";
  // Bound row preparation while preserving D1's 100-row batch requests.
  const batchSize = isPostgres ? 500 : DB_BATCH_SIZE;
  for (let i = 0; i < issues.length; i += batchSize) {
    const issueRows = await Promise.all(
      issues.slice(i, i + batchSize).map(async (issue) => ({
        id: await deterministicAuditRowId(
          auditId,
          issue.pageUrl,
          issue.issueType,
          issue.dedupeKey ?? "",
        ),
        auditId,
        pageId: issue.pageId,
        pageUrl: issue.pageUrl,
        issueType: issue.issueType,
        severity: AUDIT_ISSUE_TYPES[issue.issueType].severity,
        detailsJson: issue.details ? JSON.stringify(issue.details) : null,
      })),
    );
    // Each outer batch commits independently. Deterministic IDs let retries
    // skip committed rows without repeating thousands of individual inserts.
    if (isPostgres) {
      await db.insert(auditIssues).values(issueRows).onConflictDoNothing();
    } else {
      // Seven bound columns per row: D1 permits 100 parameters per statement.
      // Send the statements together in one atomic D1 batch request.
      await runBatch((tx) =>
        chunk(issueRows, 14).map((rows) =>
          tx.insert(auditIssues).values(rows).onConflictDoNothing(),
        ),
      );
    }
  }
}
