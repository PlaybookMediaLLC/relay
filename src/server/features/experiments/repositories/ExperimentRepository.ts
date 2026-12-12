import { completeRun } from "./completeMeasurement";
import { confirmDeployment } from "./confirmDeployment";
import { listSignals, recordSignal } from "./deploymentSignals";
import {
  getLatestPrimaryRun,
  getMonthlyReportDetails,
  getPullState,
} from "./experimentBatchReads";
import {
  get,
  getExecutionHistory,
  getForExecution,
  hasOverlappingChanges,
  labelCountsForOrganization,
  list,
  listForOpportunity,
} from "./experimentReads";
import { recordPullStatus, register } from "./experimentRegistration";
import { failRun, startRun } from "./measurementRuns";

export const ExperimentRepository = {
  list,
  listForOpportunity,
  labelCountsForOrganization,
  get,
  getPullState,
  getLatestPrimaryRun,
  getMonthlyReportDetails,
  getForExecution,
  getExecutionHistory,
  register,
  recordPullStatus,
  confirmDeployment,
  recordSignal,
  listSignals,
  startRun,
  completeRun,
  failRun,
  hasOverlappingChanges,
};
