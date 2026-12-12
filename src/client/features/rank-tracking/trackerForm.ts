import type { ProjectMarket } from "@/client/features/projects/types";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import { isSupportedLocationCode } from "@/shared/keyword-locations";
import { domainField } from "@/types/schemas/domain";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";
import type { SaveConfigInput } from "./useSaveConfigMutations";
import {
  localScheduleTimeFrom,
  randomScheduleDate,
  type LocalScheduleTime,
} from "./scheduleTime";
type ConfigFormValues = Omit<SaveConfigInput, "scheduleTime"> & {
  scheduleTime: LocalScheduleTime;
};

export function validateConfig(values: ConfigFormValues) {
  const fields: Partial<Record<keyof ConfigFormValues, string>> = {};
  if (!values.domain.trim()) {
    fields.domain = "Enter a domain";
  } else if (!domainField.safeParse(values.domain).success) {
    fields.domain = "Enter a valid domain, like example.com";
  }
  if (values.targetingMode === "local" && !values.locationName) {
    fields.locationName = "Select a city or region for local targeting";
  }
  return Object.keys(fields).length > 0 ? { fields } : undefined;
}

export function trackerFormDefaults(
  initialMarket: ProjectMarket,
  existingConfig?: RankTrackingConfig | null,
  source?: RankTrackingConfig,
): ConfigFormValues {
  return {
    domain: existingConfig?.domain ?? source?.domain ?? "",
    locationCode:
      source && !isSupportedLocationCode(source.locationCode)
        ? 2840
        : initialMarket.locationCode,
    languageCode: initialMarket.languageCode,
    targetingMode:
      source || existingConfig?.locationName ? "local" : "national",
    locationName: existingConfig?.locationName ?? undefined,
    devices: existingConfig?.devices ?? source?.devices ?? "mobile",
    schedule:
      existingConfig?.scheduleInterval ?? source?.scheduleInterval ?? "weekly",
    // Shown and edited in the browser's timezone; the server converts it to UTC.
    scheduleTime: localScheduleTimeFrom(
      existingConfig?.nextCheckAt
        ? parseDbTimestamp(existingConfig.nextCheckAt)
        : randomScheduleDate(),
    ),
    serpDepth: existingConfig?.serpDepth ?? source?.serpDepth ?? 40,
  };
}
