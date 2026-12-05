import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { chunk } from "remeda"; // playbook-seam
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import { normalizeAiSuggestion } from "@/shared/ai-prompt-suggestions";
import { aiTrackers, aiPrompts, projects } from "@/db/schema";
import type { aiRuns, aiObservations } from "@/db/schema";

export type TrackerRow = typeof aiTrackers.$inferSelect;
export type PromptRow = typeof aiPrompts.$inferSelect;
export type RunRow = typeof aiRuns.$inferSelect;
export type ObservationRow = typeof aiObservations.$inferSelect;
type Tx = Parameters<Parameters<typeof runBatch>[0]>[0];
export interface ConfigurationRows {
  tracker: TrackerRow;
  prompts: PromptRow[];
}

export async function getTracker(projectId: string) {
  return (
    (
      await db
        .select()
        .from(aiTrackers)
        .where(eq(aiTrackers.projectId, projectId))
        .limit(1)
    )[0] ?? null
  );
}

export async function getConfiguration(
  projectId: string,
): Promise<ConfigurationRows | null> {
  const tracker = await getTracker(projectId);
  if (!tracker) return null;
  const prompts = await db
    .select()
    .from(aiPrompts)
    .where(eq(aiPrompts.trackerId, tracker.id))
    .orderBy(asc(aiPrompts.createdAt), asc(aiPrompts.id));
  return { tracker, prompts };
}

export async function saveConfiguration(
  rows: ConfigurationRows,
  previousPrompts?: readonly PromptRow[], // playbook-seam
) {
  await runBatch((tx) => writeConfiguration(tx, rows, previousPrompts));
}

// playbook-seam: 7 columns per aiPrompts row -> 12 rows = 84 params (< D1 100 cap).
const PROMPT_UPSERT_CHUNK_SIZE = 12;

function changedPrompts(
  next: readonly PromptRow[],
  previous?: readonly PromptRow[],
): readonly PromptRow[] {
  if (!previous) return next;
  const byId = new Map(previous.map((prompt) => [prompt.id, prompt]));
  return next.filter((prompt) => {
    const prev = byId.get(prompt.id);
    return (
      !prev ||
      prev.topic !== prompt.topic ||
      prev.paused !== prompt.paused ||
      prev.archived !== prompt.archived ||
      prev.text !== prompt.text
    );
  });
}

/** Upserts the tracker's collection settings and new or changed prompts. */
export function writeConfiguration(
  tx: Tx,
  rows: ConfigurationRows,
  previousPrompts?: readonly PromptRow[], // playbook-seam
) {
  const { tracker } = rows;
  const promptsToWrite = changedPrompts(rows.prompts, previousPrompts);
  return [
    tx
      .insert(aiTrackers)
      .values(tracker)
      .onConflictDoUpdate({
        target: aiTrackers.id,
        set: {
          chatgpt: tracker.chatgpt,
          gemini: tracker.gemini,
          googleAiOverview: tracker.googleAiOverview,
          googleAiMode: tracker.googleAiMode,
          claude: tracker.claude,
          perplexity: tracker.perplexity,
          locationCode: tracker.locationCode,
          languageCode: tracker.languageCode,
        },
      }),
    ...chunk([...promptsToWrite], PROMPT_UPSERT_CHUNK_SIZE).map((batch) =>
      tx
        .insert(aiPrompts)
        .values(batch)
        .onConflictDoUpdate({
          target: aiPrompts.id,
          set: {
            topic: sql`excluded.topic`,
            paused: sql`excluded.paused`,
            archived: sql`excluded.archived`,
          },
        }),
    ),
  ];
}

/** One keyword per line, so a keyword itself never holds a line break. */
function researchKeywordsText(names: string[]) {
  const keywords = [
    ...new Map(
      names.map((name) => [
        normalizeAiSuggestion(name),
        name.replace(/\s+/g, " ").trim(),
      ]),
    ).values(),
  ].filter(Boolean);
  return keywords.join("\n") || null;
}

/** Fills a project's missing Prompt Research keywords, in the given order. */
export function writeResearchKeywords(
  tx: Tx,
  projectId: string,
  names: string[],
) {
  return [
    tx
      .update(projects)
      .set({ aiResearchKeywords: researchKeywordsText(names) })
      .where(
        and(eq(projects.id, projectId), isNull(projects.aiResearchKeywords)),
      ),
  ];
}

/** Replaces a project's Prompt Research keywords with the given list. */
export async function replaceResearchKeywords(
  projectId: string,
  names: string[],
) {
  await db
    .update(projects)
    .set({ aiResearchKeywords: researchKeywordsText(names) })
    .where(eq(projects.id, projectId));
}
