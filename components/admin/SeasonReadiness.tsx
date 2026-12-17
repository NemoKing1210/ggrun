import Link from "next/link";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";

import type { Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import type { SeasonReadinessWarning } from "@/lib/modules/season/service/readiness";

type Copy = Dictionary["admin"]["overview"]["readiness"];

function message(warning: SeasonReadinessWarning, copy: Copy) {
  switch (warning.code) {
    case "smallExpeditionRoster":
      return format(copy.smallExpeditionRoster, { target: warning.target, count: warning.count });
    case "smallMilestonePool":
      return format(copy.smallMilestonePool, { available: warning.available, required: warning.required });
    case "longPortals":
      return format(copy.longPortals, {
        max: warning.maxPass,
        portals: warning.portals.map((route) => format(copy.portal, route)).join(", "),
      });
    case "unavailableEvents":
      return format(copy.unavailableEvents, { keys: warning.keys.join(", ") });
    default:
      return copy[warning.code];
  }
}

export function SeasonReadiness({
  warnings, seasonId, copy,
}: {
  warnings: SeasonReadinessWarning[];
  seasonId: string;
  copy: Copy;
}) {
  if (!warnings.length) return null;
  const settings = warnings.some(({ code }) => code !== "longPortals" && code !== "noBypasses");
  const board = warnings.some(({ code }) => code === "longPortals" || code === "noEventCells" || code === "noBypasses");
  return (
    <aside className="border-t border-amber/25 bg-amber/5 px-4 py-3 text-sm text-zinc-200">
      <h3 className="flex items-center gap-2 font-display uppercase tracking-wider text-amber">
        <ExclamationTriangleIcon aria-hidden className="size-4 shrink-0" />
        {copy.heading}
      </h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
        {warnings.map((warning) => <li key={warning.code}>{message(warning, copy)}</li>)}
      </ul>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-amber underline underline-offset-4">
        {settings && <Link href={`/admin/seasons/${seasonId}?stage=iee`}>{copy.settings}</Link>}
        {board && <Link href={`/admin/seasons/${seasonId}/board`}>{copy.board}</Link>}
      </div>
    </aside>
  );
}
