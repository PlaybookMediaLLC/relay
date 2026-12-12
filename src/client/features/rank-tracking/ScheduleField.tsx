import {
  estimateRankCheckCredits,
  RANK_CHECK_DURATION_COPY,
} from "@/shared/rank-tracking";
import type { SaveConfigInput } from "./useSaveConfigMutations";
import { useId, useState } from "react";
import { InfoIcon as Info } from "@phosphor-icons/react";
import { Button } from "@/client/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/client/components/ui/field";
import { Input } from "@/client/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/client/components/ui/select";
import type { RankTrackingConfig } from "@/types/schemas/rank-tracking";
import {
  WEEKDAYS,
  browserTimeZoneLabel,
  describeSchedule,
  type LocalScheduleTime,
} from "./scheduleTime";

type Schedule = RankTrackingConfig["scheduleInterval"];

const SCHEDULE_ITEMS: { value: Schedule; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly (end of month)" },
  { value: "manual", label: "Manual only" },
];

const WEEKDAY_ITEMS = WEEKDAYS.map((day, index) => ({
  value: index,
  label: day,
}));

type Props = {
  schedule: Schedule;
  onScheduleChange: (schedule: Schedule) => void;
  scheduleTime: LocalScheduleTime;
  onScheduleTimeChange: (scheduleTime: LocalScheduleTime) => void;
  /** AI visibility pauses tracking instead of offering a manual schedule. */
  allowManual?: boolean;
};

export function ScheduleField({
  schedule,
  onScheduleChange,
  scheduleTime,
  onScheduleTimeChange,
  allowManual = true,
}: Props) {
  const id = useId();
  const items = allowManual
    ? SCHEDULE_ITEMS
    : SCHEDULE_ITEMS.filter((item) => item.value !== "manual");
  const [showScheduleTime, setShowScheduleTime] = useState(false);

  return (
    <Field>
      <FieldLabel htmlFor={id}>Schedule</FieldLabel>
      <Select
        items={items}
        value={schedule}
        onValueChange={(value) => {
          if (value) onScheduleChange(value);
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {schedule !== "manual" && (
        <FieldDescription>
          {describeSchedule(schedule, scheduleTime)}
          {!showScheduleTime && (
            <>
              {" "}
              &middot;{" "}
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-xs"
                onClick={() => setShowScheduleTime(true)}
              >
                change
              </Button>
            </>
          )}
        </FieldDescription>
      )}
      {schedule !== "manual" && showScheduleTime && (
        <>
          <div className="flex gap-2">
            {schedule === "weekly" && (
              <Select
                items={WEEKDAY_ITEMS}
                value={scheduleTime.weekday}
                onValueChange={(weekday) => {
                  if (weekday !== null) {
                    onScheduleTimeChange({ ...scheduleTime, weekday });
                  }
                }}
              >
                <SelectTrigger aria-label="Day of week">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WEEKDAY_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Input
              type="time"
              className="w-auto"
              aria-label="Time of day"
              value={`${String(scheduleTime.hour).padStart(2, "0")}:${String(scheduleTime.minute).padStart(2, "0")}`}
              onChange={(e) => {
                const [hour, minute] = e.target.value.split(":").map(Number);
                // Clearing the field yields "", which has no time to keep.
                if (Number.isNaN(hour) || Number.isNaN(minute)) return;
                onScheduleTimeChange({ ...scheduleTime, hour, minute });
              }}
            />
          </div>
          <FieldDescription>
            In your local timezone: {browserTimeZoneLabel()}
          </FieldDescription>
        </>
      )}
      {schedule === "daily" && (
        <p className="flex items-start gap-1.5 text-xs text-warning">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Daily checks use 7x more credits than weekly
        </p>
      )}
    </Field>
  );
}

export function CostEstimate({
  devices,
  serpDepth,
  schedule,
  keywordCount,
}: Pick<SaveConfigInput, "devices" | "serpDepth" | "schedule"> & {
  keywordCount?: number;
}) {
  const { costUsd: costPerCheck } = estimateRankCheckCredits(
    Array<string>(keywordCount ?? 1).fill("plain keyword"),
    devices,
    serpDepth,
  );
  const checksPerMonth =
    schedule === "daily" ? 30 : schedule === "weekly" ? 4 : 1;
  return (
    <div className="space-y-0.5 rounded-lg bg-muted px-3 py-2.5 text-xs text-muted-foreground">
      <div>
        <span className="font-mono font-semibold text-foreground">
          Estimated ${costPerCheck.toFixed(4)}
        </span>{" "}
        {keywordCount
          ? `per check for ${keywordCount} copied keyword${keywordCount === 1 ? "" : "s"}`
          : "per keyword per check"}
      </div>
      <p>
        Estimates assume standard keywords. Advanced search operators can cost
        5× as much.
      </p>
      {keywordCount && (
        <p>
          Copying keywords refreshes their metrics and starts a rank check
          unless a scheduled check is due within the hour.
        </p>
      )}
      <div>{RANK_CHECK_DURATION_COPY}</div>
      {schedule !== "manual" && (
        <div>
          {keywordCount
            ? "Estimated cost for scheduled checks"
            : "Estimated cost for 50 keywords"}{" "}
          <span className="font-mono font-semibold text-foreground">
            $
            {(costPerCheck * (keywordCount ? 1 : 50) * checksPerMonth).toFixed(
              2,
            )}
          </span>
          /month
        </div>
      )}
    </div>
  );
}
