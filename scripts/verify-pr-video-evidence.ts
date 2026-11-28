/**
 * Validates pull request video evidence availability, commit freshness,
 * required metadata, test assertions, independent review completion,
 * secret hygiene, and absence of committed binary recording artifacts.
 *
 * Used locally (`pnpm devx:verify-video-evidence`) and by the
 * `pr-video-evidence` GitHub Actions workflow.
 */

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "./cli-utils";
import { extractEvidenceFromPrBody } from "./video-evidence/markdown";
import {
  COMMIT_SHA_REGEX,
  findSensitiveDataLeaks,
  type PrVideoEvidence,
} from "./video-evidence/schema";

const FORBIDDEN_MEDIA_EXTENSION = /\.(mp4|webm|mov|mkv|avi|wav|mp3|m4a)$/i;
const ALLOWED_MARKETING_MEDIA_PREFIX = "src/public/product/";

type ValidationCheckItem = {
  check: string;
  passed: boolean;
  detail: string;
};

type ValidationResult = {
  ok: boolean;
  checks: ValidationCheckItem[];
  evidence?: PrVideoEvidence;
};

type ValidatePrEvidenceInput = {
  prBody: string;
  expectedHeadSha: string;
  changedFiles: readonly string[];
  changedFilesError?: string;
  requireVideoUrl?: boolean;
};

function findDisallowedBinaryMediaFiles(
  changedFiles: readonly string[],
): string[] {
  return changedFiles.filter((file) => {
    if (file.startsWith(".pr-evidence/")) return true;
    if (!FORBIDDEN_MEDIA_EXTENSION.test(file)) return false;
    return !file.startsWith(ALLOWED_MARKETING_MEDIA_PREFIX);
  });
}

function escapeTableCell(value: string): string {
  return value
    .replaceAll("\r\n", " ")
    .replaceAll("\n", " ")
    .replaceAll("|", "\\|");
}

/**
 * Pure validator shared between CLI execution, GitHub Actions, and unit tests.
 * Fails closed on diff-resolution errors, missing manifests, secret leaks,
 * stale commits, unverified criteria, failed tests, or open review blockers.
 */
export function validatePrVideoEvidence(
  input: ValidatePrEvidenceInput,
): ValidationResult {
  const checks: ValidationCheckItem[] = [];
  const requireVideoUrl = input.requireVideoUrl ?? true;

  // 1. Disallow committed binary recordings outside approved marketing assets (fail closed).
  if (input.changedFilesError) {
    checks.push({
      check: "No committed binary recording artifacts",
      passed: false,
      detail: `Failed to inspect changed files (fail closed): ${input.changedFilesError}`,
    });
  } else {
    const disallowedMedia = findDisallowedBinaryMediaFiles(input.changedFiles);
    checks.push({
      check: "No committed binary recording artifacts",
      passed: disallowedMedia.length === 0,
      detail:
        disallowedMedia.length === 0
          ? `Verified ${input.changedFiles.length} added/modified file(s); no PR recording media committed.`
          : `Disallowed recording artifacts committed: ${disallowedMedia.join(", ")}`,
    });
  }

  // 2. Scan full PR body for exposed credentials before/regardless of manifest parsing.
  const bodyLeaks = findSensitiveDataLeaks(input.prBody);

  // 3. Parse & schema-validate the structured evidence manifest from PR body.
  const extracted = extractEvidenceFromPrBody(input.prBody);
  if (!extracted.ok) {
    checks.push({
      check: "No credentials or sensitive tokens exposed",
      passed: bodyLeaks.length === 0,
      detail:
        bodyLeaks.length === 0
          ? "No credential patterns detected in PR description."
          : `Detected sensitive data patterns: ${bodyLeaks.join(", ")}`,
    });
    checks.push({
      check: "Evidence manifest present and valid",
      passed: false,
      detail: extracted.error,
    });
    return { ok: false, checks };
  }

  const { evidence, rawJson } = extracted;
  checks.push({
    check: "Evidence manifest present and valid",
    passed: true,
    detail: `Parsed schema v${evidence.schemaVersion} (${evidence.mode} mode).`,
  });

  // Combine leaks across PR body and parsed JSON (deduplicated).
  const allLeaks = [
    ...new Set([...bodyLeaks, ...findSensitiveDataLeaks(rawJson)]),
  ];
  checks.push({
    check: "No credentials or sensitive tokens exposed",
    passed: allLeaks.length === 0,
    detail:
      allLeaks.length === 0
        ? "No credential patterns detected in PR description or evidence manifest."
        : `Detected sensitive data patterns: ${allLeaks.join(", ")}`,
  });

  // 4. Commit freshness check against PR head SHA.
  const expectedSha = input.expectedHeadSha.trim().toLowerCase();
  const shaValid = COMMIT_SHA_REGEX.test(expectedSha);
  const fresh = shaValid && evidence.commitSha.toLowerCase() === expectedSha;
  checks.push({
    check: "Commit freshness",
    passed: fresh,
    detail: fresh
      ? `Evidence matches PR head commit ${expectedSha.slice(0, 12)}.`
      : `Stale or mismatched commit SHA: evidence=${evidence.commitSha.slice(0, 12)}, head=${expectedSha.slice(0, 12) || "(invalid)"}. Regenerate evidence against the latest commit.`,
  });

  // 5. Evidence availability (video URL/path + codecs/specs, or non-demonstrable justification).
  if (evidence.mode === "non-demonstrable") {
    const reasonValid = evidence.nonDemonstrableReason.trim().length >= 20;
    const artifactsValid = evidence.equivalentArtifacts.length > 0;
    checks.push({
      check: "Non-demonstrable justification & equivalent artifacts",
      passed: reasonValid && artifactsValid,
      detail:
        reasonValid && artifactsValid
          ? `Documented reason with ${evidence.equivalentArtifacts.length} equivalent verification artifact(s).`
          : "Non-demonstrable evidence requires a non-whitespace justification (>= 20 chars) and at least one equivalent verification artifact.",
    });
  } else {
    const hasHttpsUrl = Boolean(
      evidence.video.url && evidence.video.url.startsWith("https://"),
    );
    const hasLocalPath = Boolean(evidence.video.path?.trim());
    const locationOk = requireVideoUrl
      ? hasHttpsUrl
      : hasHttpsUrl || hasLocalPath;
    const specsOk =
      evidence.video.codecVideo === "h264" &&
      evidence.video.codecAudio === "aac" &&
      evidence.video.width >= 1280 &&
      evidence.video.height >= 720 &&
      evidence.video.fps >= 24 &&
      evidence.video.durationSeconds > 0;

    checks.push({
      check: "Accessible narrated video evidence",
      passed: locationOk && specsOk,
      detail:
        locationOk && specsOk
          ? `${evidence.video.width}x${evidence.video.height} @ ${evidence.video.fps}fps (${evidence.video.codecVideo}/${evidence.video.codecAudio}, ${evidence.video.durationSeconds}s)${hasHttpsUrl ? ", HTTPS URL attached" : ` (local path ${evidence.video.path})`}`
          : !locationOk
            ? requireVideoUrl
              ? "Missing accessible HTTPS video URL in evidence manifest."
              : "Missing both HTTPS video URL and local video path in evidence manifest."
            : `Video specifications failed minimum requirements (${evidence.video.width}x${evidence.video.height} @ ${evidence.video.fps}fps).`,
    });
  }

  // 6. Acceptance criteria verified.
  const unverifiedCriteria = evidence.acceptanceCriteria.filter(
    (c) => !c.verified,
  );
  checks.push({
    check: "Acceptance criteria verified",
    passed: unverifiedCriteria.length === 0,
    detail:
      unverifiedCriteria.length === 0
        ? `All ${evidence.acceptanceCriteria.length} acceptance criterion/criteria verified.`
        : `Unverified acceptance criteria: ${unverifiedCriteria.map((c) => c.id).join(", ")}`,
  });

  // 7. Applicable test assertions passing.
  const failedAssertions = evidence.assertions.filter(
    (a) => a.status === "failed",
  );
  const passedAssertions = evidence.assertions.filter(
    (a) => a.status === "passed",
  );
  checks.push({
    check: "Automated verification results",
    passed: failedAssertions.length === 0 && passedAssertions.length > 0,
    detail:
      failedAssertions.length === 0 && passedAssertions.length > 0
        ? `${passedAssertions.length} automated verification check(s) passed.`
        : failedAssertions.length > 0
          ? `Failed checks: ${failedAssertions.map((a) => a.name).join(", ")}`
          : "At least one passing automated verification check is required.",
  });

  // 8. Independent engineering review completed with zero unresolved P0/P1 blockers.
  const openBlockingFindings = (evidence.review.findings ?? []).filter(
    (f) =>
      (f.severity === "P0" || f.severity === "P1") && f.status !== "resolved",
  );
  const reviewOk =
    evidence.review.verdict === "approved" &&
    evidence.review.unresolvedBlockers === 0 &&
    openBlockingFindings.length === 0 &&
    evidence.review.reviewers.length > 0 &&
    !evidence.review.reviewers.includes("pending-independent-review");

  checks.push({
    check: "Independent engineering review",
    passed: reviewOk,
    detail: reviewOk
      ? `Approved by ${evidence.review.reviewers.join(", ")} (${evidence.review.blockingDefectsResolved} blocker(s) resolved).`
      : openBlockingFindings.length > 0
        ? `Open blocking review findings: ${openBlockingFindings.map((f) => `${f.id} (${f.severity})`).join(", ")}`
        : `Independent review incomplete: verdict=${evidence.review.verdict}, unresolvedBlockers=${evidence.review.unresolvedBlockers}, reviewers=${evidence.review.reviewers.join(", ")}.`,
  });

  return {
    ok: checks.every((c) => c.passed),
    checks,
    evidence,
  };
}

type ChangedFilesResolution =
  | { ok: true; files: string[] }
  | { ok: false; error: string };

function resolveChangedFiles(
  baseSha: string | undefined,
  headSha: string,
): ChangedFilesResolution {
  const normalizedHead = headSha.trim().toLowerCase();
  if (!COMMIT_SHA_REGEX.test(normalizedHead)) {
    return {
      ok: false,
      error: `Invalid head commit SHA "${headSha}".`,
    };
  }

  let effectiveBase = baseSha?.trim().toLowerCase();
  if (!effectiveBase) {
    try {
      effectiveBase = execFileSync("git", ["rev-parse", "origin/main"], {
        encoding: "utf8",
      })
        .trim()
        .toLowerCase();
    } catch {
      return {
        ok: false,
        error:
          "No --base-sha / PR_BASE_SHA provided and origin/main could not be resolved.",
      };
    }
  }

  if (!COMMIT_SHA_REGEX.test(effectiveBase)) {
    return {
      ok: false,
      error: `Invalid base commit SHA "${effectiveBase}".`,
    };
  }

  try {
    // --diff-filter=ACMR checks only added/copied/modified/renamed files so deleting
    // a mistakenly committed video is permitted.
    const out = execFileSync(
      "git",
      [
        "diff",
        "--name-only",
        "--diff-filter=ACMR",
        `${effectiveBase}...${normalizedHead}`,
        "--",
      ],
      { encoding: "utf8" },
    );
    return { ok: true, files: out.split("\n").filter(Boolean) };
  } catch (error) {
    return {
      ok: false,
      error: `git diff ${effectiveBase.slice(0, 12)}...${normalizedHead.slice(0, 12)} failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function formatSummaryMarkdown(
  result: ValidationResult,
  isDraft: boolean,
): string {
  const heading = result.ok
    ? "### PR Video Evidence: Passed"
    : isDraft
      ? "### PR Video Evidence: Incomplete (Draft PR)"
      : "### PR Video Evidence: Failed";

  const rows = result.checks.map(
    (c) =>
      `| ${c.passed ? "PASS" : "FAIL"} | ${escapeTableCell(c.check)} | ${escapeTableCell(c.detail)} |`,
  );

  return [
    heading,
    "",
    "| Status | Check | Detail |",
    "| --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const headSha =
    args["head-sha"] ??
    process.env.PR_HEAD_SHA ??
    execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const baseSha = args["base-sha"] ?? process.env.PR_BASE_SHA;
  const isDraft = (args.draft ?? process.env.PR_IS_DRAFT) === "true";
  const requireVideoUrl = args["allow-local-video"] !== "true";

  let prBody = "";
  if (args["body-file"]) {
    prBody = readFileSync(args["body-file"], "utf8");
  } else if (process.env.PR_BODY !== undefined) {
    prBody = process.env.PR_BODY;
  } else if (args["pr-body"]) {
    prBody = args["pr-body"];
  } else {
    throw new Error(
      "Provide PR description text via --body-file <path> or PR_BODY env var.",
    );
  }

  let changedFiles: string[] = [];
  let changedFilesError: string | undefined;

  if (args["changed-files"] !== undefined) {
    changedFiles = args["changed-files"].split(",").filter(Boolean);
  } else {
    const resolved = resolveChangedFiles(baseSha, headSha);
    if (resolved.ok) {
      changedFiles = resolved.files;
    } else {
      changedFilesError = resolved.error;
    }
  }

  const result = validatePrVideoEvidence({
    prBody,
    expectedHeadSha: headSha,
    changedFiles,
    changedFilesError,
    requireVideoUrl,
  });

  const summary = formatSummaryMarkdown(result, isDraft);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  }
  console.log(summary);

  if (!result.ok) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
