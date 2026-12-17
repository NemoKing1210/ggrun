"use client";

import type { Bypass } from "@/lib/engine/board/bypass";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";

export function BypassPreview({ lane, onMap = false }: { lane: Bypass; onMap?: boolean }) {
  const { t } = useI18n();
  const f = t.board.bypass;
  return (
    <div className="text-sm leading-snug">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono text-dim">{f.main}</span>
        <span className="text-emerald-300" style={{ order: lane.bonus < lane.penalty ? 1 : 2 }}>
          {format(f.bonus, { n: lane.bonus, sum: lane.bonusSum })}
          {lane.bonusSteps && <> · {format(f.shift, { n: `+${lane.bonusSteps}` })}</>}
        </span>
        <span className="text-orange-300" style={{ order: lane.bonus < lane.penalty ? 2 : 1 }}>
          {format(f.penalty, { n: lane.penalty, sum: lane.penaltySum })}
          {lane.penaltySteps && <> · {format(f.shift, { n: lane.penaltySteps })}</>}
        </span>
      </div>
      <p className="mt-1 text-sky-200">{onMap ? f.preview : f.rule}</p>
    </div>
  );
}
