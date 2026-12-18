"use client";

import Link from "next/link";
import type { CellType } from "@/lib/engine";
import { PlayerTime } from "@/components/ui/PlayerTime";
import { format } from "@/lib/i18n/format";
import { useState } from "react";
import { PhotoIcon, BookOpenIcon } from "@heroicons/react/24/outline";
import { StarIcon as StarSolid } from "@heroicons/react/24/solid";
import { MotionConfig, motion, type Variants } from "framer-motion";
import { GameDetailsModal, toGameDetails } from "@/components/game/GameDetailsModal";
import { GameMetaBadges } from "@/components/game/GameMetaBadges";
import { useI18n } from "@/lib/i18n/client";
import type { GameSummary } from "@/components/dashboard/RollCard";
import { RollConditions, type RollConditionItem } from "@/components/dashboard/RollConditions";
import { GameTipControls, type TipEditor } from "./GameTipControls";

const historyList: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};

const historyItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: "easeOut" } },
};

export interface HistoryRoll {
  id: string;
  status: "rolled" | "in_progress" | "passed" | "dropped" | "rerolled";
  /** ISO for the dateTime attribute. */
  rolledAt: string;
  resolvedAt?: string;
  game: GameSummary | null;
  rating: number | null;
  notes: string | null;
  tipEditor?: TipEditor;
  /** What the game was to be passed with (wave C, IEE spec §6.17); none when absent. */
  conditions?: readonly RollConditionItem[];
}

export type HistoryMove = {
  id: string;
  gameRollId: string | null;
  createdAt: string;
  from: number;
  to: number;
  dice: number[];
  cell: CellType | null;
};

function MoveLine({ move, boardPath }: { move: HistoryMove; boardPath: string }) {
  const { t } = useI18n();
  return (
    <Link href={`${boardPath}?cell=${move.to}#adventure-map`}
      className="inline-flex min-h-11 flex-wrap items-center gap-2 text-sm text-amber hover:underline">
      {move.dice.length > 0 && <span className="text-zinc-300">{t.profile.diceLabel} · {move.dice.join(" + ")}</span>}
      <span>{format(t.profile.memory.move, { from: move.from, to: move.to })}</span>
      {move.cell && <span className="text-dim">{t.core.cellTypes[move.cell]}</span>}
    </Link>
  );
}

export function GamesHistory({ rolls, moves = [], boardPath = "/board" }: {
  rolls: HistoryRoll[];
  moves?: HistoryMove[];
  boardPath?: string;
}) {
  const { t } = useI18n();
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const current = rolls.find((r) => r.id === detailsId) ?? null;

  // Draws and moves are paged separately. Rerolls have no move and a
  // relocation may have no draw. Only the server's roll id ties them together.
  const rollIds = new Set(rolls.map((roll) => roll.id));
  const history = [
    ...rolls.map((roll) => ({ roll, at: roll.resolvedAt ?? roll.rolledAt, moves: moves.filter((m) => m.gameRollId === roll.id) })),
    ...moves.filter((m) => !m.gameRollId || !rollIds.has(m.gameRollId))
      .map((move) => ({ roll: null, at: move.createdAt, moves: [move] })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const statusTone = (s: string) =>
    s === "passed"
      ? "border-emerald-600/40 bg-emerald-950/30 text-emerald-300"
      : s === "dropped"
        ? "border-danger/40 bg-danger/10 text-red-300"
        : s === "rerolled"
          ? "border-violet-500/30 bg-violet-950/20 text-violet-300"
          : "border-amber/40 bg-amber/10 text-amber";

  return (
    <>
      <MotionConfig reducedMotion="user">
        <motion.ul
          variants={historyList}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-40px" }}
          className="flex flex-col gap-3"
        >
          {history.map(({ roll, at, moves: steps }) => !roll ? (
            <motion.li key={steps[0]!.id} variants={historyItem} className="hud-card flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <MoveLine move={steps[0]!} boardPath={boardPath} />
              <PlayerTime at={at} className="font-mono text-xs text-dim" />
            </motion.li>
          ) : (
            <motion.li
              key={roll.id}
              variants={historyItem}
              layout
              className="hud-card group min-h-[96px] p-4 transition-all hover:border-amber/30 hover:brightness-[1.02]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  {roll.game?.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={roll.game.coverUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-14 w-11 shrink-0 border border-[#3d3d34] bg-zinc-800 object-cover [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
                    />
                  ) : (
                    <span className="flex h-14 w-11 shrink-0 items-center justify-center border border-dashed border-dim/30 bg-raised text-dim [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                      <PhotoIcon className="size-4" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0 flex-1 font-mono text-sm font-medium leading-snug">
                    {roll.game?.title ?? t.core.dashboard.missingCatalogEntry}
                  </span>
                </span>
                <span
                  className={`shrink-0 border px-2 py-1 font-mono text-[10px] uppercase tracking-widest [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)] ${statusTone(roll.status)}`}
                >
                  {roll.status === "rerolled" ? t.profile.route.rerolled : t.profile.rollStats[roll.status]}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {roll.game?.platform ? (
                  <span className="border border-dim/30 bg-background/40 px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-dim [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]">
                    {roll.game.platform}
                  </span>
                ) : null}
                <GameMetaBadges game={roll.game} />
                {roll.rating ? (
                  <span className="inline-flex items-center gap-1.5 border border-amber/30 bg-amber/10 px-2 py-1 font-mono text-xs font-semibold text-amber [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
                    <StarSolid className="size-3.5" aria-hidden /> {roll.rating}/10
                  </span>
                ) : null}
              </div>
              {steps.map((move) => <div key={move.id}><MoveLine move={move} boardPath={boardPath} /></div>)}
              {roll.conditions ? <RollConditions conditions={roll.conditions} compact /> : null}
              {roll.notes ? (
                <p className="mt-3 line-clamp-3 border-l-2 border-amber/25 pl-3 text-sm leading-relaxed text-zinc-300">
                  “{roll.notes}”
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <PlayerTime at={roll.rolledAt} until={roll.resolvedAt} className="font-mono text-xs text-dim" />
                {roll.game && (
                  <button
                    type="button"
                    onClick={() => setDetailsId(roll.id)}
                    className="hud-btn !py-0.5 !px-2 text-[11px] inline-flex items-center gap-1"
                  >
                    <BookOpenIcon className="size-3" aria-hidden />
                    {t.core.gameInfo.details}
                  </button>
                )}
              </div>
              {roll.tipEditor && <GameTipControls rollId={roll.id} title={roll.game?.title ?? ""} editor={roll.tipEditor} />}
            </motion.li>
          ))}
        </motion.ul>
      </MotionConfig>
      <GameDetailsModal
        game={
          current?.game ? toGameDetails(current.game as unknown as Record<string, unknown>) : null
        }
        onClose={() => setDetailsId(null)}
      />
    </>
  );
}
