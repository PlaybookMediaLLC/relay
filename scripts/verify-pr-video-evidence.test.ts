import { describe, expect, it } from "vitest";
import { validatePrVideoEvidence } from "./verify-pr-video-evidence";
import {
  EVIDENCE_END_MARKER,
  EVIDENCE_START_MARKER,
  extractEvidenceFromPrBody,
  renderPrEvidenceMarkdown,
} from "./video-evidence/markdown";
import type { PrVideoEvidence } from "./video-evidence/schema";

const HEAD_SHA = "a".repeat(40);
const STALE_SHA = "b".repeat(40);
const VALID_HASH = "c".repeat(64);

function makeBaseFields() {
  return {
    schemaVersion: 1 as const,
    repository: "PlaybookMediaLLC/relay",
    branch: "feat/pr-video-evidence",
    commitSha: HEAD_SHA,
    prNumber: 303,
    capturedAt: "2026-11-28T09:30:00.000Z",
    testEnvironment: "Isolated local D1 with AUTH_MODE=local_noauth",
    acceptanceCriteria: [
      {
        id: "AC-1",
        description: "Opportunity review workflow succeeds end to end",
        verified: true,
        cueIds: ["beat-1"],
      },
    ],
    assertions: [
      {
        name: "Unit and integration tests",
        command: "pnpm test",
        status: "passed" as const,
        passedCount: 120,
      },
    ],
    knownLimitations: [],
    review: {
      reviewers: ["ponytail-review", "merge-ready", "review-brief"],
      blockingDefectsResolved: 1,
      unresolvedBlockers: 0,
      verdict: "approved" as const,
    },
  };
}

function makeUiEvidence(
  overrides: Partial<Extract<PrVideoEvidence, { mode: "ui" }>> = {},
): Extract<PrVideoEvidence, { mode: "ui" }> {
  return {
    ...makeBaseFields(),
    mode: "ui",
    routes: ["/p/:projectId/opportunities"],
    ttsProvider: "kokoro",
    ttsVoice: "af_heart",
    video: {
      url: "https://github.com/user-attachments/assets/example-demo-video",
      codecVideo: "h264",
      codecAudio: "aac",
      width: 1920,
      height: 1080,
      fps: 30,
      durationSeconds: 48.5,
      sha256: VALID_HASH,
    },
    cues: [
      {
        id: "beat-1",
        text: "Verifying opportunity review flow.",
        startSec: 12.2,
        endSec: 16.8,
        durationSec: 4.1,
        route: "/p/:projectId/opportunities",
        acceptanceCriterionId: "AC-1",
      },
    ],
    artifacts: {
      rawFootagePath: ".pr-evidence/raw-capture.mp4",
      transcriptPath: ".pr-evidence/transcript.txt",
      captionsSrtPath: ".pr-evidence/captions.srt",
      captionsVttPath: ".pr-evidence/captions.vtt",
      playwrightTracePath: ".pr-evidence/playwright-trace.zip",
    },
    ...overrides,
  };
}

function checkPassed(
  result: ReturnType<typeof validatePrVideoEvidence>,
  name: string,
): boolean | undefined {
  return result.checks.find((c) => c.check === name)?.passed;
}

describe("validatePrVideoEvidence", () => {
  it("passes for fresh, approved UI evidence and derives criterion timestamps from cues", () => {
    const body = renderPrEvidenceMarkdown(makeUiEvidence());
    expect(body).toContain(
      "| AC-1: Opportunity review workflow succeeds end to end | 00:12 | Passed |",
    );

    const result = validatePrVideoEvidence({
      prBody: body,
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["AGENTS.md", "scripts/pr-video-evidence.ts"],
    });

    expect(result.ok).toBe(true);
  });

  it("passes for fresh backend terminal evidence and CRLF PR descriptions with inline marker mentions", () => {
    const backendEvidence: PrVideoEvidence = {
      ...makeBaseFields(),
      mode: "backend",
      scope: ["pnpm exec vitest run scripts/verify-pr-video-evidence.test.ts"],
      ttsProvider: "kokoro",
      ttsVoice: "af_heart",
      video: makeUiEvidence().video,
      cues: makeUiEvidence().cues,
      artifacts: { transcriptPath: ".pr-evidence/transcript.txt" },
      addressedReviewComments: [
        {
          reference: "Frame 00:12",
          status: "addressed",
          resolution: "Added fail-closed git diff validation",
        },
      ],
    };

    const markdown = renderPrEvidenceMarkdown(backendEvidence);
    const prBodyWithProse =
      `## TL;DR\r\nThis PR adds the \`${EVIDENCE_START_MARKER}\` validator.\r\n\r\n` +
      markdown.replaceAll("\n", "\r\n");

    const result = validatePrVideoEvidence({
      prBody: prBodyWithProse,
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["scripts/verify-pr-video-evidence.ts"],
    });

    expect(result.ok).toBe(true);
    expect(markdown).toContain("### Addressed review feedback");
  });

  it("fails closed when changed-file git diff resolution errors", () => {
    const result = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(makeUiEvidence()),
      expectedHeadSha: HEAD_SHA,
      changedFiles: [],
      changedFilesError: "fatal: bad revision base...head",
    });

    expect(result.ok).toBe(false);
    expect(checkPassed(result, "No committed binary recording artifacts")).toBe(
      false,
    );
  });

  it("rejects duplicate evidence blocks, missing end markers, and invalid JSON", () => {
    const valid = renderPrEvidenceMarkdown(makeUiEvidence());

    expect(extractEvidenceFromPrBody(`${valid}\n${valid}`).ok).toBe(false);
    expect(
      extractEvidenceFromPrBody(`${EVIDENCE_START_MARKER}\n{"mode":"ui"}`).ok,
    ).toBe(false);
    expect(
      extractEvidenceFromPrBody(
        `${EVIDENCE_START_MARKER}\n{not json}\n${EVIDENCE_END_MARKER}`,
      ).ok,
    ).toBe(false);
    expect(extractEvidenceFromPrBody("## TL;DR\nNo block here.").ok).toBe(
      false,
    );
  });

  it("fails when commit SHA is stale or expected head SHA is invalid", () => {
    const stale = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(
        makeUiEvidence({ commitSha: STALE_SHA }),
      ),
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["AGENTS.md"],
    });
    expect(stale.ok).toBe(false);
    expect(checkPassed(stale, "Commit freshness")).toBe(false);

    const badHead = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(makeUiEvidence()),
      expectedHeadSha: "shortsha",
      changedFiles: ["AGENTS.md"],
    });
    expect(badHead.ok).toBe(false);
    expect(checkPassed(badHead, "Commit freshness")).toBe(false);
  });

  it.each([
    {
      label: "missing HTTPS URL when remote URL is required",
      video: { url: undefined, path: ".pr-evidence/demo.mp4" },
      requireVideoUrl: true,
    },
    {
      label:
        "missing both URL and local path when allow-local-video is enabled",
      video: { url: undefined, path: undefined },
      requireVideoUrl: false,
    },
    {
      label: "sub-720p resolution",
      video: { width: 640, height: 360 },
      requireVideoUrl: true,
    },
    {
      label: "sub-24fps frame rate",
      video: { fps: 15 },
      requireVideoUrl: true,
    },
  ])(
    "fails accessible video check for $label",
    ({ video, requireVideoUrl }) => {
      const base = makeUiEvidence();
      const body = renderPrEvidenceMarkdown({
        ...base,
        video: { ...base.video, ...video },
      });
      const result = validatePrVideoEvidence({
        prBody: body,
        expectedHeadSha: HEAD_SHA,
        changedFiles: ["AGENTS.md"],
        requireVideoUrl,
      });

      expect(result.ok).toBe(false);
      expect(checkPassed(result, "Accessible narrated video evidence")).toBe(
        false,
      );
    },
  );

  it("rejects non-HTTPS video URLs at schema validation", () => {
    const rawBody = renderPrEvidenceMarkdown(makeUiEvidence()).replaceAll(
      "https://github.com/user-attachments/assets/example-demo-video",
      "http://example.com/demo.mp4",
    );
    const extracted = extractEvidenceFromPrBody(rawBody);
    expect(extracted.ok).toBe(false);
  });

  it("fails when any acceptance criterion is unverified, an assertion failed, or all assertions were skipped", () => {
    const failed = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(
        makeUiEvidence({
          acceptanceCriteria: [
            { id: "AC-1", description: "Broken flow", verified: false },
          ],
          assertions: [
            { name: "E2E", command: "pnpm test:e2e:core", status: "failed" },
          ],
        }),
      ),
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["src/routes/index.tsx"],
    });
    expect(checkPassed(failed, "Acceptance criteria verified")).toBe(false);
    expect(checkPassed(failed, "Automated verification results")).toBe(false);

    const skippedOnly = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(
        makeUiEvidence({
          assertions: [
            { name: "E2E", command: "pnpm test:e2e:core", status: "skipped" },
          ],
        }),
      ),
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["src/routes/index.tsx"],
    });
    expect(checkPassed(skippedOnly, "Automated verification results")).toBe(
      false,
    );
  });

  it.each([
    {
      label: "approved verdict with unresolvedBlockers > 0",
      review: {
        reviewers: ["ponytail-review"],
        blockingDefectsResolved: 0,
        unresolvedBlockers: 1,
        verdict: "approved" as const,
      },
    },
    {
      label: "approved verdict with open P0 finding in findings array",
      review: {
        reviewers: ["ponytail-review"],
        blockingDefectsResolved: 0,
        unresolvedBlockers: 0,
        verdict: "approved" as const,
        findings: [
          {
            id: "SEC-1",
            reviewer: "merge-ready",
            severity: "P0" as const,
            summary: "Cross-tenant leak",
            status: "open" as const,
          },
        ],
      },
    },
    {
      label: "approved verdict with placeholder reviewer",
      review: {
        reviewers: ["pending-independent-review"],
        blockingDefectsResolved: 0,
        unresolvedBlockers: 0,
        verdict: "approved" as const,
      },
    },
    {
      label: "pending verdict with zero blockers",
      review: {
        reviewers: ["ponytail-review"],
        blockingDefectsResolved: 0,
        unresolvedBlockers: 0,
        verdict: "pending" as const,
      },
    },
  ])("fails independent review check for $label", ({ review }) => {
    const result = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(makeUiEvidence({ review })),
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["src/server/index.ts"],
    });

    expect(result.ok).toBe(false);
    expect(checkPassed(result, "Independent engineering review")).toBe(false);
  });

  it("rejects non-media files under .pr-evidence/ and media files outside src/public/product/, while allowing marketing videos", () => {
    const body = renderPrEvidenceMarkdown(makeUiEvidence());

    const traceInEvidenceDir = validatePrVideoEvidence({
      prBody: body,
      expectedHeadSha: HEAD_SHA,
      changedFiles: [".pr-evidence/playwright-trace.zip"],
    });
    expect(
      checkPassed(
        traceInEvidenceDir,
        "No committed binary recording artifacts",
      ),
    ).toBe(false);

    const mediaOutsideMarketing = validatePrVideoEvidence({
      prBody: body,
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["docs/clip.webm"],
    });
    expect(
      checkPassed(
        mediaOutsideMarketing,
        "No committed binary recording artifacts",
      ),
    ).toBe(false);

    const marketingAllowed = validatePrVideoEvidence({
      prBody: body,
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["src/public/product/app-demo.mp4"],
    });
    expect(marketingAllowed.ok).toBe(true);
  });

  it("refuses to render sensitive credentials and flags leaks in PR body or manifest", () => {
    const leakedToken = ["ghp", "0123456789abcdefghij0123456789abcd"].join("_");
    expect(() =>
      renderPrEvidenceMarkdown(
        makeUiEvidence({
          knownLimitations: [`Saw ${leakedToken} in logs`],
        }),
      ),
    ).toThrow(/sensitive data/i);

    const proseLeak = validatePrVideoEvidence({
      prBody: `Bearer ${"A".repeat(24)}=\n\n${renderPrEvidenceMarkdown(makeUiEvidence())}`,
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["AGENTS.md"],
    });
    expect(proseLeak.ok).toBe(false);
    expect(
      checkPassed(proseLeak, "No credentials or sensitive tokens exposed"),
    ).toBe(false);
  });

  it("accepts non-demonstrable changes with valid justification and equivalent artifacts", () => {
    const evidence: PrVideoEvidence = {
      ...makeBaseFields(),
      mode: "non-demonstrable",
      nonDemonstrableReason:
        "Documentation-only policy update under docs/maintainers/ with no runtime code or UI behavior changes.",
      equivalentArtifacts: [
        "pnpm exec prettier --check docs/maintainers/GROWTH-EXECUTION-ROADMAP.md (passed)",
      ],
    };

    const result = validatePrVideoEvidence({
      prBody: renderPrEvidenceMarkdown(evidence),
      expectedHeadSha: HEAD_SHA,
      changedFiles: ["docs/maintainers/GROWTH-EXECUTION-ROADMAP.md"],
    });

    expect(result.ok).toBe(true);
  });
});
