import { describe, expect, it } from "vitest";
import { verifyLivePostconditions } from "./livePostconditions";

const proposal = {
  changeKind: "metadata" as const,
  descriptionBefore: "same",
  descriptionAfter: "same",
  titleAfter: null,
  canonicalAfter: "/pricing",
  robotsAfter: null,
};
const live = {
  title: "Pricing",
  description: "same",
  canonical: "https://example.com/pricing",
  canonicalCount: 1,
};
const verify = (
  change: Parameters<typeof verifyLivePostconditions>[0],
  observed: Parameters<typeof verifyLivePostconditions>[1],
) =>
  verifyLivePostconditions(change, observed, "https://example.com/pricing")
    .status;

describe("verifyLivePostconditions", () => {
  it("verifies canonical-only metadata against a matching live canonical", () => {
    expect(verify(proposal, live)).toBe("matched");
  });

  it("rejects duplicate, absent and wrong canonical links", () => {
    expect(verify(proposal, { ...live, canonicalCount: 2 })).toBe("mismatch");
    expect(
      verify(proposal, { ...live, canonical: null, canonicalCount: 0 }),
    ).toBe("mismatch");
    expect(verify(proposal, { ...live, canonical: "/wrong" })).toBe("mismatch");
  });

  it("requires every supported changed field", () => {
    const text = {
      ...proposal,
      titleAfter: "Pricing",
      descriptionAfter: "Buy a plan",
    };
    expect(
      verify(text, {
        ...live,
        title: "Pricing | Example",
        description: "Buy a plan",
      }),
    ).toBe("matched");
    expect(verify(text, { ...live, title: "Pricing | Example" })).toBe(
      "mismatch",
    );
  });

  it("fails closed for robots, copy and absent postconditions", () => {
    expect(
      verify({ ...proposal, robotsAfter: "noindex, nofollow" }, live),
    ).toBe("unsupported");
    expect(verify({ ...proposal, changeKind: "copy_text" }, live)).toBe(
      "unsupported",
    );
    expect(verify({ ...proposal, canonicalAfter: null }, live)).toBe(
      "unsupported",
    );
  });

  it("does not treat unavailable HTML as a verified result", () => {
    expect(verify(proposal, null)).toBe("unavailable");
  });
});
