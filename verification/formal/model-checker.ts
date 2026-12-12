/**
 * Exhaustive bounded BFS state-space model checker orchestrating the 4 TLA+
 * specification mirrors under verification/formal/.
 */

import type { ModelCheckResult } from "./bfs-engine";
import {
  checkSpendLedgerModel,
  checkWorkflowExecutionModel,
} from "./models-billing-workflow";
import {
  checkOpportunityLifecycleModel,
  checkTenantAuthzModel,
} from "./models-lifecycle-authz";

export type { ModelCheckResult } from "./bfs-engine";
export {
  checkSpendLedgerModel,
  checkWorkflowExecutionModel,
} from "./models-billing-workflow";
export {
  checkOpportunityLifecycleModel,
  checkTenantAuthzModel,
} from "./models-lifecycle-authz";

export function runAllFormalModels(): readonly ModelCheckResult[] {
  return [
    checkSpendLedgerModel(false),
    checkSpendLedgerModel(true),
    checkOpportunityLifecycleModel(false),
    checkOpportunityLifecycleModel(true),
    checkTenantAuthzModel(false),
    checkTenantAuthzModel(true),
    checkWorkflowExecutionModel(false),
    checkWorkflowExecutionModel(true),
  ];
}
