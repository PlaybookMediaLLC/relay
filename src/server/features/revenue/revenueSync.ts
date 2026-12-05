import { and, eq, inArray } from "drizzle-orm";
import { chunk } from "remeda";
import { z } from "zod";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import { revenueConnections, revenueEvents } from "@/db/schema";
import { openToken } from "@/server/features/publishing/tokenKeys";
import { sha256Hex } from "@/server/lib/audit/ids";
import { AppError } from "@/server/lib/errors";
import { stripeGet } from "@/server/lib/stripe";
import { channelOf } from "@/shared/attribution";

// RFC-0016 5.4: the daily sync of paid invoices and refunds. Stripe lists
// newest first, so the sync walks 7-day windows forward from the cursor and
// reads each window whole; it stops at the first window boundary after
// 5,000 invoices, so no window is half-synced. Each run starts 7 days
// before the cursor, so a late payment is still found; a unique hash keeps
// one row per payment. Only the fields below are read: names, emails and
// addresses never reach the database.
const WINDOW_SECONDS = 7 * 86_400;
const FIRST_SYNC_SECONDS = 365 * 86_400;
const MAX_INVOICES = 5_000;
const PAGE = "100";
const ROWS_PER_INSERT = 6;
const STRIPE_CONCURRENCY = 4;

const metadataSchema = z.record(z.string(), z.string()).nullish();
const expandedCustomerSchema = z.union([
  z.string(),
  z.object({ id: z.string(), metadata: metadataSchema }),
]);
const invoiceSchema = z.object({
  id: z.string(),
  customer: expandedCustomerSchema.nullish(),
  created: z.number(),
  billing_reason: z.string().nullish(),
  amount_paid: z.number(),
  currency: z.string(),
  subscription_details: z.object({ metadata: metadataSchema }).nullish(),
  parent: z
    .object({
      subscription_details: z.object({ metadata: metadataSchema }).nullish(),
    })
    .nullish(),
});
const refundSchema = z.object({
  id: z.string(),
  amount: z.number(),
  currency: z.string(),
  created: z.number(),
  status: z.string(),
  charge: z
    .object({ customer: z.string().nullish(), invoice: z.string().nullish() })
    .nullish(),
});
const page = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), has_more: z.boolean() });

type Row = typeof revenueEvents.$inferInsert;
type Metadata = Record<string, string>;
const hasTouch = (metadata: Metadata | null | undefined) =>
  Boolean(metadata?.relay_ft_at);
/** The first-touch columns of a payment, from Stripe metadata. */
const touchFields = (touch: Metadata | null | undefined) => ({
  ftPath: touch?.relay_ft_path || null,
  ftSource: touch?.relay_ft_source || null,
  ftMedium: touch?.relay_ft_medium || null,
  ftCampaign: touch?.relay_ft_campaign || null,
  ftChannel: channelOf(touch ?? null),
});
type TouchFields = ReturnType<typeof touchFields>;

/** Every item of a list, following has_more. */
async function listAll<T extends { id: string }>(
  key: string,
  path: string,
  item: z.ZodType<T>,
  query: Record<string, string>,
) {
  const items: T[] = [];
  let after: string | undefined;
  for (;;) {
    const result = await stripeGet(key, path, page(item), {
      ...query,
      limit: PAGE,
      ...(after ? { starting_after: after } : {}),
    });
    items.push(...result.data);
    if (!result.has_more || !result.data.length) return items;
    after = result.data.at(-1)?.id;
  }
}

export async function syncRevenue(projectId: string, now: Date) {
  const [connection] = await db
    .select()
    .from(revenueConnections)
    .where(eq(revenueConnections.projectId, projectId));
  if (!connection) return { connected: false as const };
  const { token: key, rewrapped } = await openToken({
    encryptedToken: connection.encryptedKey,
    tokenKeyVersion: connection.keyVersion,
  });
  const hash = (id: string) => sha256Hex(`${connection.hashSalt}:${id}`);
  const nowSeconds = Math.floor(now.getTime() / 1000);
  let start = Math.max(
    0,
    (connection.syncCursor ?? nowSeconds - FIRST_SYNC_SECONDS) - WINDOW_SECONDS,
  );
  // Customer metadata is read once a run; expanded invoice.customer avoids
  // the fallback GET /customers/:id request.
  const touches = new Map<string, Metadata | null>();
  const customerMetadata = new Map<string, Metadata | null>();
  const resolveCustomerTouches = async (customerIds: readonly string[]) => {
    const missing = [...new Set(customerIds)].filter((id) => !touches.has(id));
    for (const batch of chunk(missing, STRIPE_CONCURRENCY)) {
      await Promise.all(
        batch.map(async (customer) => {
          const sessions = await stripeGet(
            key,
            "/checkout/sessions",
            page(z.object({ id: z.string(), metadata: metadataSchema })),
            { customer, limit: "10" },
          ).catch(() => ({ data: [] }));
          const fromSession = sessions.data.find((session) =>
            hasTouch(session.metadata),
          )?.metadata;
          const fromCustomer = fromSession
            ? null
            : customerMetadata.has(customer)
              ? customerMetadata.get(customer)
              : await stripeGet(
                  key,
                  `/customers/${encodeURIComponent(customer)}`,
                  z.object({ metadata: metadataSchema }),
                )
                  .then((value) => value.metadata)
                  .catch(() => null);
          touches.set(customer, fromSession ?? fromCustomer ?? null);
        }),
      );
    }
  };
  // A refund takes the first touch of the payment it refunds.
  const invoiceTouch = new Map<string, TouchFields>();
  const prefetchRefundedTouches = async (invoiceIds: readonly string[]) => {
    const unknownInvoices = [...new Set(invoiceIds)].filter(
      (id) => !invoiceTouch.has(id),
    );
    if (!unknownInvoices.length) return;
    const hashToInvoice = new Map<string, string>();
    const hashes: string[] = [];
    for (const invoiceId of unknownInvoices) {
      const hashed = await hash(invoiceId);
      hashToInvoice.set(hashed, invoiceId);
      hashes.push(hashed);
    }
    for (const batch of chunk(hashes, 90)) {
      const stored = await db
        .select({
          externalIdHash: revenueEvents.externalIdHash,
          ftPath: revenueEvents.ftPath,
          ftSource: revenueEvents.ftSource,
          ftMedium: revenueEvents.ftMedium,
          ftCampaign: revenueEvents.ftCampaign,
          ftChannel: revenueEvents.ftChannel,
        })
        .from(revenueEvents)
        .where(
          and(
            eq(revenueEvents.projectId, projectId),
            inArray(revenueEvents.externalIdHash, batch),
          ),
        );
      for (const { externalIdHash, ...fields } of stored) {
        const invoiceId = hashToInvoice.get(externalIdHash);
        if (invoiceId) invoiceTouch.set(invoiceId, fields);
      }
    }
  };
  /** The window's refunds; false when the key cannot read them. */
  const syncRefunds = async (
    range: Record<string, string>,
    windowRows: Row[],
  ) => {
    try {
      const refunds = await listAll(key, "/refunds", refundSchema, {
        ...range,
        "expand[]": "data.charge",
      });
      const succeeded = refunds.filter(
        (
          refund,
        ): refund is typeof refund & {
          charge: { customer: string; invoice?: string | null };
        } => refund.status === "succeeded" && Boolean(refund.charge?.customer),
      );
      await prefetchRefundedTouches(
        succeeded.flatMap((refund) =>
          refund.charge.invoice ? [refund.charge.invoice] : [],
        ),
      );
      await resolveCustomerTouches(
        succeeded.flatMap((refund) =>
          refund.charge.invoice && invoiceTouch.has(refund.charge.invoice)
            ? []
            : [refund.charge.customer],
        ),
      );
      for (const refund of succeeded) {
        const customer = refund.charge.customer;
        const touch =
          (refund.charge.invoice
            ? invoiceTouch.get(refund.charge.invoice)
            : undefined) ?? touchFields(touches.get(customer) ?? null);
        windowRows.push({
          id: crypto.randomUUID(),
          projectId,
          externalIdHash: await hash(refund.id),
          customerHash: await hash(customer),
          kind: "refund",
          amountMinor: -refund.amount,
          currency: refund.currency.toLowerCase(),
          occurredAt: new Date(refund.created * 1000).toISOString(),
          ...touch,
        });
      }
      return true;
    } catch (error) {
      // The key may not read refunds; invoices still sync.
      if (error instanceof AppError && error.code === "FORBIDDEN") return false;
      throw error;
    }
  };
  let invoices = 0;
  let totalRows = 0;
  let refundsSkipped = false;
  let rewrapPending = rewrapped;
  while (start < nowSeconds && invoices < MAX_INVOICES) {
    const end = Math.min(start + WINDOW_SECONDS, nowSeconds);
    const range = { "created[gte]": String(start), "created[lt]": String(end) };
    const paid = await listAll(key, "/invoices", invoiceSchema, {
      ...range,
      status: "paid",
      "expand[]": "data.customer",
    });
    invoices += paid.length;
    const windowRows: Row[] = [];
    const customersToLookup: string[] = [];
    for (const invoice of paid) {
      const customerId =
        typeof invoice.customer === "string"
          ? invoice.customer
          : invoice.customer?.id;
      if (!customerId || invoice.amount_paid <= 0) continue;
      if (invoice.customer && typeof invoice.customer === "object") {
        customerMetadata.set(customerId, invoice.customer.metadata ?? null);
      }
      const subscription =
        invoice.subscription_details?.metadata ??
        invoice.parent?.subscription_details?.metadata;
      if (!hasTouch(subscription)) customersToLookup.push(customerId);
    }
    await resolveCustomerTouches(customersToLookup);
    for (const invoice of paid) {
      const customerId =
        typeof invoice.customer === "string"
          ? invoice.customer
          : invoice.customer?.id;
      if (!customerId || invoice.amount_paid <= 0) continue;
      const subscription =
        invoice.subscription_details?.metadata ??
        invoice.parent?.subscription_details?.metadata;
      const touch = touchFields(
        hasTouch(subscription)
          ? subscription
          : (touches.get(customerId) ?? null),
      );
      invoiceTouch.set(invoice.id, touch);
      windowRows.push({
        id: crypto.randomUUID(),
        projectId,
        externalIdHash: await hash(invoice.id),
        customerHash: await hash(customerId),
        kind:
          invoice.billing_reason === "subscription_create"
            ? "first_payment"
            : invoice.billing_reason?.startsWith("subscription_")
              ? "renewal"
              : "one_time",
        amountMinor: invoice.amount_paid,
        currency: invoice.currency.toLowerCase(),
        occurredAt: new Date(invoice.created * 1000).toISOString(),
        ...touch,
      });
    }
    if (!refundsSkipped)
      refundsSkipped = !(await syncRefunds(range, windowRows));
    start = end;
    totalRows += windowRows.length;
    // Persist and advance syncCursor per 7-day window so subrequest limits or
    // mid-backfill crashes resume from the last completed window instead of day 0.
    const rewrapNow = rewrapPending;
    rewrapPending = null;
    await runBatch((tx) => [
      ...chunk(windowRows, ROWS_PER_INSERT).map((values) =>
        tx.insert(revenueEvents).values(values).onConflictDoNothing(),
      ),
      tx
        .update(revenueConnections)
        .set({
          syncCursor: start,
          lastSyncedAt: now.toISOString(),
          // RFC-0009: a key under the previous version moves to the current one.
          ...(rewrapNow
            ? {
                encryptedKey: rewrapNow.encryptedToken,
                keyVersion: rewrapNow.tokenKeyVersion,
              }
            : {}),
        })
        .where(eq(revenueConnections.projectId, projectId)),
    ]);
  }
  return {
    connected: true as const,
    invoices,
    rows: totalRows,
    complete: start >= nowSeconds,
    refundsSkipped,
  };
}
