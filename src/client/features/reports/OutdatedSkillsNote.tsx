import { InfoIcon } from "@phosphor-icons/react";

/**
 * The agent saved this report in the format an old `seo-report` skill copy
 * carries. Only the person can update their skills, so the page says so.
 */
export function OutdatedSkillsNote() {
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 p-3 text-sm"
      role="note"
    >
      <InfoIcon aria-hidden />
      <span>
        This report uses an older format because the OpenSEO skills that wrote
        it are out of date.
      </span>
      <a
        className="font-medium underline underline-offset-4"
        href="/docs/agent-setup#update-your-skills"
        target="_blank"
        rel="noreferrer"
      >
        Update skills
      </a>
    </div>
  );
}
