import {
  findSensitiveDataLeaks,
  formatMmSs,
  prVideoEvidenceSchema,
  type PrVideoEvidence,
} from "./schema";

export const EVIDENCE_START_MARKER = "<!-- pr-video-evidence:start -->";
export const EVIDENCE_END_MARKER = "<!-- pr-video-evidence:end -->";

const START_MARKER_LINE = /^[ \t]*<!-- pr-video-evidence:start -->[ \t]*$/gm;
const END_MARKER_LINE = /^[ \t]*<!-- pr-video-evidence:end -->[ \t]*$/gm;

function escapeTableCell(value: string): string {
  return value
    .replaceAll("\r\n", " ")
    .replaceAll("\n", " ")
    .replaceAll("|", "\\|");
}

/** Renders the standardized PR description evidence section plus machine-readable payload. */
export function renderPrEvidenceMarkdown(evidence: PrVideoEvidence): string {
  const lines: string[] = [];

  lines.push("### Narrated verification");
  lines.push("");
  if (evidence.mode === "non-demonstrable") {
    lines.push(`Recording: Not applicable (${evidence.nonDemonstrableReason})`);
  } else if (evidence.video.url) {
    lines.push(
      `Recording: [Playable demonstration](${evidence.video.url}) (${evidence.video.width}×${evidence.video.height}, ${evidence.video.fps} fps, ${evidence.video.codecVideo.toUpperCase()}/${evidence.video.codecAudio.toUpperCase()}, ${evidence.video.durationSeconds.toFixed(1)}s)`,
    );
  } else {
    lines.push(
      `Recording: Pending accessible upload (\`${evidence.video.path ?? "local MP4"}\`, ${evidence.video.width}×${evidence.video.height}, ${evidence.video.fps} fps, ${evidence.video.durationSeconds.toFixed(1)}s)`,
    );
  }
  lines.push(`Commit: \`${evidence.commitSha}\``);
  lines.push(`Environment: ${evidence.testEnvironment}`);
  lines.push("");

  lines.push("### Demonstrated behavior");
  lines.push("");
  lines.push("| Acceptance criterion | Timestamp | Verification |");
  lines.push("| --- | --- | --- |");
  for (const criterion of evidence.acceptanceCriteria) {
    let timestamp = criterion.timestamp ?? "N/A";
    if (
      timestamp === "N/A" &&
      evidence.mode !== "non-demonstrable" &&
      criterion.cueIds &&
      criterion.cueIds.length > 0
    ) {
      const firstCue = evidence.cues.find((c) =>
        criterion.cueIds?.includes(c.id),
      );
      if (firstCue) {
        timestamp = formatMmSs(firstCue.startSec);
      }
    }
    const status = criterion.verified ? "Passed" : "Failed";
    lines.push(
      `| ${escapeTableCell(`${criterion.id}: ${criterion.description}`)} | ${escapeTableCell(timestamp)} | ${status} |`,
    );
  }
  lines.push("");

  lines.push("### Automated checks");
  lines.push("");
  for (const assertion of evidence.assertions) {
    const counts =
      assertion.passedCount !== undefined
        ? ` (${assertion.passedCount} passed${assertion.failedCount ? `, ${assertion.failedCount} failed` : ""})`
        : "";
    const note = assertion.notes ? ` — ${assertion.notes}` : "";
    lines.push(
      `- \`${assertion.command}\`: **${assertion.status}**${counts}${note}`,
    );
  }
  lines.push("");

  lines.push("### Independent engineering review");
  lines.push("");
  lines.push(`- Reviewers: ${evidence.review.reviewers.join(", ")}`);
  lines.push(
    `- Blocking defects resolved: ${evidence.review.blockingDefectsResolved} (unresolved blockers: ${evidence.review.unresolvedBlockers})`,
  );
  lines.push(`- Verdict: **${evidence.review.verdict}**`);
  if (evidence.review.notes) {
    lines.push(`- Notes: ${evidence.review.notes}`);
  }
  lines.push("");

  if (
    evidence.addressedReviewComments &&
    evidence.addressedReviewComments.length > 0
  ) {
    lines.push("### Addressed review feedback");
    lines.push("");
    for (const item of evidence.addressedReviewComments) {
      lines.push(
        `- **${item.reference}** (${item.status}): ${item.resolution}`,
      );
    }
    lines.push("");
  }

  lines.push("### Known limitations");
  lines.push("");
  if (evidence.knownLimitations.length === 0) {
    lines.push("- None reported for this verification scope.");
  } else {
    for (const limitation of evidence.knownLimitations) {
      lines.push(`- ${limitation}`);
    }
  }
  lines.push("");

  if (evidence.mode === "non-demonstrable") {
    lines.push("### Equivalent verification artifacts");
    lines.push("");
    for (const artifact of evidence.equivalentArtifacts) {
      lines.push(`- ${artifact}`);
    }
    lines.push("");
  }

  const serialized = JSON.stringify(evidence, null, 2);
  const leaks = findSensitiveDataLeaks(serialized);
  if (leaks.length > 0) {
    throw new Error(
      `Refusing to render PR evidence markdown: detected sensitive data (${leaks.join(", ")}).`,
    );
  }

  lines.push("<details>");
  lines.push("<summary>PR video evidence manifest (CI-verified)</summary>");
  lines.push("");
  lines.push(EVIDENCE_START_MARKER);
  lines.push("```json");
  lines.push(serialized);
  lines.push("```");
  lines.push(EVIDENCE_END_MARKER);
  lines.push("");
  lines.push("</details>");

  return lines.join("\n");
}

type ExtractedEvidenceResult =
  | { ok: true; evidence: PrVideoEvidence; rawJson: string }
  | { ok: false; error: string };

/**
 * Parses the standalone line-anchored PR video evidence manifest from a PR body.
 * Ignores inline prose mentions of the marker and rejects duplicate manifests.
 */
export function extractEvidenceFromPrBody(
  body: string,
): ExtractedEvidenceResult {
  const normalized = body.replaceAll("\r\n", "\n");
  const startMatches = [...normalized.matchAll(START_MARKER_LINE)];
  const endMatches = [...normalized.matchAll(END_MARKER_LINE)];

  if (startMatches.length === 0) {
    return {
      ok: false,
      error: `Missing standalone ${EVIDENCE_START_MARKER} block in pull request description.`,
    };
  }
  if (startMatches.length > 1 || endMatches.length > 1) {
    return {
      ok: false,
      error: `Found ${startMatches.length} start markers and ${endMatches.length} end markers; pull request description must contain exactly one evidence manifest block.`,
    };
  }
  if (endMatches.length === 0) {
    return {
      ok: false,
      error: `Found ${EVIDENCE_START_MARKER} without matching ${EVIDENCE_END_MARKER}.`,
    };
  }

  const startMatch = startMatches[0];
  const endMatch = endMatches[0];
  const startPos = (startMatch.index ?? 0) + startMatch[0].length;
  const endPos = endMatch.index ?? 0;

  if (endPos <= startPos) {
    return {
      ok: false,
      error: `${EVIDENCE_END_MARKER} appears before ${EVIDENCE_START_MARKER}.`,
    };
  }

  const block = normalized.slice(startPos, endPos).trim();
  const fenceMatch = /^```(?:json)?[ \t]*\n([\s\S]*?)\n```$/u.exec(block);
  const rawJson = fenceMatch ? fenceMatch[1].trim() : block;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch (error) {
    return {
      ok: false,
      error: `Invalid JSON inside PR video evidence block: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const validated = prVideoEvidenceSchema.safeParse(parsedJson);
  if (!validated.success) {
    const issues = validated.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      error: `PR video evidence manifest failed schema validation: ${issues}`,
    };
  }

  return { ok: true, evidence: validated.data, rawJson };
}
