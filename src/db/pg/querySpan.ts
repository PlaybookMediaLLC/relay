// Playbook fork: Cloudflare traces D1 calls but not Postgres queries over
// Hyperdrive, so each query (with its retries) gets one span. A transaction
// gets one span for all its statements (operation BEGIN). Attributes follow
// the OpenTelemetry database conventions. The error message stays out because
// a Postgres error can quote row values.
import { withSpanIfLoaded, type TraceSpan } from "@/server/lib/tracing";

type QuerySpan = TraceSpan;

export function traceQuery<T>(
  query: string,
  run: (span?: QuerySpan) => Promise<T>,
): Promise<T> {
  return withSpanIfLoaded(
    "pg_query",
    {
      "db.system.name": "postgresql",
      "db.operation.name":
        /^\s*(\w+)/.exec(query)?.[1]?.toUpperCase() ?? "UNKNOWN",
      // Drizzle sends parameterized SQL, so values are not in the text.
      "db.query.text": query.slice(0, 1000),
    },
    run,
  );
}
