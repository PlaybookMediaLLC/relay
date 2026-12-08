import type { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { logWarn } from "@/server/lib/logger";

/**
 * Parses a raw JSON text payload and validates it against a Zod schema at an
 * external trust boundary, converting malformed JSON or schema drift into a
 * typed `AppError("UPSTREAM_UNAVAILABLE", ...)` instead of leaking raw `SyntaxError`.
 */
export function parseJsonWithSchema<T>(
  rawText: string,
  schema: z.ZodType<T>,
  context: string,
): T {
  let decoded: unknown;
  try {
    decoded = JSON.parse(rawText);
  } catch (error) {
    logWarn("boundary.json_parse_failed", {
      context,
      errorName: error instanceof Error ? error.name : typeof error,
    });
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      `Malformed JSON response from ${context}.`,
      { context },
    );
  }

  const parsed = schema.safeParse(decoded);
  if (!parsed.success) {
    logWarn("boundary.json_schema_mismatch", {
      context,
      issueCount: parsed.error.issues.length,
      firstPath: parsed.error.issues[0]?.path.join(".") ?? "",
    });
    throw new AppError(
      "UPSTREAM_UNAVAILABLE",
      `Unexpected response shape from ${context}.`,
      {
        context,
        firstPath: parsed.error.issues[0]?.path.join(".") ?? "",
      },
    );
  }

  return parsed.data;
}

/**
 * Reads a Fetch Response body as text and validates it against a Zod schema.
 */
export async function readJsonResponseWithSchema<T>(
  response: Pick<Response, "text">,
  schema: z.ZodType<T>,
  context: string,
): Promise<T> {
  const text = await response.text();
  return parseJsonWithSchema(text, schema, context);
}
