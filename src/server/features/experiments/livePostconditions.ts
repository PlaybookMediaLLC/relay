import type { MetadataProposal } from "@/types/schemas/publishing";
import type { parseLiveMetadata } from "./liveMetadata";

type ApprovedChange = Pick<
  MetadataProposal,
  | "changeKind"
  | "descriptionBefore"
  | "descriptionAfter"
  | "titleAfter"
  | "canonicalAfter"
  | "robotsAfter"
>;

type LiveMetadata = ReturnType<typeof parseLiveMetadata>;
export type LivePostconditionResult = {
  status: "matched" | "mismatch" | "unavailable" | "unsupported";
  message: string;
};

const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * A readable HTML page is not a verification. Verify every supported changed
 * field, and fail closed for edit types requiring further independent checks.
 * Robots requires header/user-agent checks; copy needs source-aware rendering.
 */
export function verifyLivePostconditions(
  proposal: ApprovedChange,
  live: LiveMetadata | null,
  targetUrl: string,
): LivePostconditionResult {
  if (proposal.changeKind !== "metadata" || proposal.robotsAfter !== null)
    return {
      status: "unsupported",
      message:
        "This edit type needs a separate live postcondition check. Confirm production deployment manually.",
    };
  const descriptionChanged =
    proposal.descriptionBefore !== proposal.descriptionAfter;
  const titleChanged = proposal.titleAfter !== null;
  const canonicalChanged = proposal.canonicalAfter !== null;
  if (!descriptionChanged && !titleChanged && !canonicalChanged)
    return {
      status: "unsupported",
      message:
        "There is no supported metadata postcondition to verify. Confirm production deployment manually.",
    };
  if (live === null)
    return {
      status: "unavailable",
      message: "Relay could not read the live page.",
    };

  const titleMatches =
    proposal.titleAfter === null ||
    (live.title?.includes(normalize(proposal.titleAfter)) ?? false);
  const descriptionMatches =
    !descriptionChanged ||
    live.description === normalize(proposal.descriptionAfter);
  let canonicalMatches = !canonicalChanged;
  if (proposal.canonicalAfter !== null && live.canonicalCount === 1 && live.canonical) {
    try {
      const expected = new URL(proposal.canonicalAfter, targetUrl);
      const actual = new URL(live.canonical, targetUrl);
      canonicalMatches =
        expected.protocol === "https:" && actual.href === expected.href;
    } catch {
      canonicalMatches = false;
    }
  }
  if (!titleMatches || !descriptionMatches || !canonicalMatches)
    return {
      status: "mismatch",
      message:
        "The live page does not show all approved metadata postconditions yet.",
    };
  return {
    status: "matched",
    message:
      "The live page matches the approved metadata postconditions. This does not prove which commit is running.",
  };
}
