import {
  DesktopIcon as Monitor,
  PlusIcon as Plus,
  GearIcon as Settings,
  DeviceMobileIcon as Smartphone,
} from "@phosphor-icons/react";
import { SegmentedToggle } from "@/client/components/SegmentedToggle";
import { Button } from "@/client/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/client/components/ui/tooltip";
import { LocationSwitcher } from "./LocationSwitcher";
import type { RankTrackingDetailSearch } from "@/types/schemas/rank-tracking-search";
import { devicesLabel, scheduleLabel } from "@/shared/rank-tracking";
import { formatNextCheck } from "./scheduleTime";

import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import {
  comparePeriodSchema,
  type ComparePeriod,
} from "@/types/schemas/rank-tracking-search";
import { parseDbTimestamp } from "@/client/lib/db-timestamp";

const COMPARE_ITEMS: { value: ComparePeriod; label: string }[] = [
  { value: "1d", label: "vs yesterday" },
  { value: "7d", label: "vs last week" },
  { value: "30d", label: "vs last month" },
  { value: "90d", label: "vs 90 days ago" },
];

export function RankTrackingDetailHeader({
  config,
  activeConfigs,
  projectId,
  search,
  onAddLocation,
  run,
  costEstimate,
  hasBothDevices,
  activeDevice,
  onActiveDeviceChange,
  comparePeriod,
  onComparePeriodChange,
  onEdit,
  onToggleAddKeywords,
}: {
  config: RankTrackingConfig;
  activeConfigs: RankTrackingConfig[];
  projectId: string;
  search: RankTrackingDetailSearch;
  onAddLocation: (count: number) => void;
  run: { lastCheckedAt: string | null } | null | undefined;
  costEstimate: { keywordCount: number; costUsd: number } | undefined;
  hasBothDevices: boolean;
  activeDevice: "desktop" | "mobile";
  onActiveDeviceChange: (v: "desktop" | "mobile") => void;
  comparePeriod: ComparePeriod;
  onComparePeriodChange: (v: ComparePeriod) => void;
  onEdit: () => void;
  onToggleAddKeywords: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 px-4 pt-4 pb-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h2 className="text-lg font-semibold break-all">{config.domain}</h2>
          <LocationSwitcher
            config={config}
            projectId={projectId}
            search={search}
            activeConfigs={activeConfigs}
            onAddLocation={() => onAddLocation(costEstimate?.keywordCount ?? 0)}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {config.devices === "desktop" ? (
            devicesLabel(config.devices)
          ) : (
            <Tooltip>
              <TooltipTrigger
                delay={150}
                render={
                  <span className="cursor-help underline decoration-dotted underline-offset-2" />
                }
              >
                {devicesLabel(config.devices)}
              </TooltipTrigger>
              <TooltipContent>
                Mobile results often differ from desktop. Search Console
                averages both, so its positions may not match.
              </TooltipContent>
            </Tooltip>
          )}{" "}
          &middot; {scheduleLabel(config.scheduleInterval)}
          {config.scheduleInterval !== "manual" && config.nextCheckAt && (
            <> &middot; Next: {formatNextCheck(config.nextCheckAt)}</>
          )}
          {run?.lastCheckedAt && (
            <>
              {" "}
              &middot; Last:{" "}
              {parseDbTimestamp(run.lastCheckedAt).toLocaleDateString()}
            </>
          )}
          {costEstimate && costEstimate.keywordCount > 0 && (
            <> &middot; up to ${costEstimate.costUsd.toFixed(2)}/check</>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {hasBothDevices && (
          <SegmentedToggle
            items={[
              {
                value: "desktop" as const,
                icon: <Monitor className="size-3.5" />,
                label: "Desktop",
              },
              {
                value: "mobile" as const,
                icon: <Smartphone className="size-3.5" />,
                label: "Mobile",
              },
            ]}
            value={activeDevice}
            onChange={onActiveDeviceChange}
          />
        )}
        <Select
          items={COMPARE_ITEMS}
          value={comparePeriod}
          onValueChange={(value) => {
            const parsed = comparePeriodSchema.safeParse(value);
            if (parsed.success) onComparePeriodChange(parsed.data);
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label="Comparison period"
            title="Comparison period"
            className="text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {COMPARE_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="hidden h-6 w-px bg-border sm:block" />
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Settings data-icon="inline-start" />
          Configure
        </Button>
        <Button size="sm" onClick={onToggleAddKeywords}>
          <Plus data-icon="inline-start" />
          Add Keywords
        </Button>
      </div>
    </div>
  );
}
