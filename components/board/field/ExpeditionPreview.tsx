"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { courseForks } from "@/lib/engine/board/forks";
import type { BoardRoute } from "@/lib/engine/types";
import { BoardBar } from "../BoardBar";
import type { BoardCharacterProps } from "../BoardCharacter";
import { CellDetailsDialog } from "../CellDetailsDialog";
import { cellRule, type CellGuideSettings, type InspectableCell } from "../cell-guide";
import { RouteField } from "./RouteField";
import type { PassRules } from "./plan";

/** A private route rehearsal. No season, player, persistent goal or turn action is involved. */
export function ExpeditionPreview({ cells, route, settings, rules, character }: {
  character?: BoardCharacterProps;
  cells: InspectableCell[]; route?: BoardRoute; settings: CellGuideSettings; rules: PassRules;
}) {
  const { t } = useI18n();
  const forks = courseForks({ size: cells.length, loop: false, crossroads: true });
  const [selected, select] = useState<number | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [runner, setRunner] = useState<{ position: number; balancePoints: number; via?: number }>({ position: 0, balancePoints: 0 });
  function move(position: number, via?: number) {
    // The preset spends the previous bonus on the roll. Only the first landing awards points.
    const landing = via === undefined ? undefined : cells.find(cell => cell.position === via);
    const points = landing ? cellRule(landing, settings).points : 0;
    setRunner({ position, via, balancePoints: Math.max(0, points ?? 0) });
  }
  return (
    <>
      <RouteField demo={{ ...runner, move }} theme="expedition" route={route} players={[]} cells={cells}
        workspace={{
          title: t.board.forks.title,
          renderBar: controls => (
            <BoardBar preview title={t.board.forks.title} character={character}
              status={<small title={t.board.forks.demoHint}>{format(t.board.forks.demo, { cells: cells.length, forks: forks.length })}</small>}>
              {controls}
            </BoardBar>
          ),
        }}
        loop={false} settings={settings} rules={rules} onSelectCell={select}
        goal={goal} setGoal={setGoal} />
      <CellDetailsDialog cells={cells} players={[]} settings={settings} position={selected} onChange={select}
        onClose={() => select(null)} goal={goal} onGoal={setGoal} onPreviewFrom={move} />
    </>
  );
}
