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

describe("verifyLivePostconditions", () => {
  it("verifies canonical-only metadata against a matching live canonical", () => {
    expect(verifyLivePostconditions(proposal, live, "https://example.com/pricing").status).toBe("matched");
  });
  it("rejects duplicate, absent and wrong canonical links", () => {
    expect(verifyLivePostconditions(proposal, { ...live, canonicalCount: 2 }, "https://example.com/pricing").status).toBe("mismatch");
    expect(verifyLivePostconditions(proposal, { ...live, canonical: null, canonicalCount: 0 }, "https://example.com/pricing").status).toBe("mismatch");
    expect(verifyLivePostconditions(proposal, { ...live, canonical: "/wrong" }, "https://example.com/pricing").status).toBe("mismatch");
  });
  it("requires all supported changed fields, not just one", () => {
    const text = { ...proposal, titleAfter: "Pricing", descriptionAfter: "Buy a plan" };
    expect(verifyLivePostconditions(text, { ...live, title: "Pricing | Example", description: "Buy a plan" }, "https://example.com/pricing").status).toBe("matched");
    expect(verifyLivePostconditions(text, { ...live, title: "Pricing | Example" }, "https://example.com/pricing").status).toBe("mismatch");
  });
  it("fails closed for robots, copy and absent postconditions", () => {
    expect(verifyLivePostconditions({ ...proposal, robotsAfter: "noindex, nofollow" }, live, "https://example.com/pricing").status).toBe("unsupported");
    expect(verifyLivePostconditions({ ...proposal, changeKind: "copy_text" }, live, "https://example.com/pricing").status).toBe("unsupported");
    expect(verifyLivePostconditions({ ...proposal, canonicalAfter: null }, live, "https://example.com/pricing").status).toBe("unsupported");
  });
  it("does not treat unavailable HTML as a verified result", () => {
    expect(verifyLivePostconditions(proposal, null, "https://example.com/pricing").status).toBe("unavailable");
  });
});
