import postgres from "postgres";
import { loadLocalEnv } from "./cli-utils";

// Drizzle runs migrations inside a transaction. PostgreSQL requires the
// concurrent build to run outside it, so deploys can keep writing sessions.
loadLocalEnv();
const url = process.env.POSTGRES_DATABASE_URL;
if (!url) throw new Error("POSTGRES_DATABASE_URL is required");
const sql = postgres(url, { max: 1 });
try {
  await sql`CREATE INDEX CONCURRENTLY IF NOT EXISTS "session_updatedAt_userId_idx" ON "session" ("updated_at","user_id")`;
  // IF NOT EXISTS also matches an invalid index left by an interrupted build.
  const [index] =
    await sql`SELECT indisvalid FROM pg_index WHERE indexrelid='"session_updatedAt_userId_idx"'::regclass`;
  if (!index?.indisvalid)
    throw new Error(
      "The session activity index is invalid. Rebuild it concurrently before retrying the migration.",
    );
} finally {
  await sql.end();
}
