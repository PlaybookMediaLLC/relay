import { createOpportunityTestDatabase } from "../../opportunities/repositories/opportunityRepositoryTestDb";

export function createPublishingTestDatabase() {
  const slugPrefix = `publishing-test-${crypto.randomUUID()}-`;
  const database = createOpportunityTestDatabase(slugPrefix);
  return {
    ...database,
    slugPrefix,
  };
}
