"use client";

import { useActionState, useEffect, useState } from "react";
import { FlagIcon, UserGroupIcon } from "@heroicons/react/24/outline";

import { ChapterStamp } from "@/components/board/ChapterStamp";
import { landscapes } from "@/components/board/adventure/layout";
import type { RouteChapter } from "@/lib/engine/board/milestones";
import type { ExpeditionKind } from "@/lib/engine/board/expedition";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { Badge } from "@/components/ui/Badge";
import { DebugError } from "@/components/ui/DebugError";
import { Field } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { submitEventProofAction } from "@/lib/modules/iee/actions";
import { challengeReward } from "./challenge-reward";

export type ChallengeRow = {
  id: string;
  chapter?: RouteChapter;
  expedition?: ExpeditionKind;
  title: string;
  descriptionMd: string;
  status: "assigned" | "revision" | "submitted" | "approved" | "rejected" | "expired";
  submittedAt?: string;
  requiresProof: boolean;
  proof: string | null;
  adminNote: string | null;
  dueAt: string | null;
  reward: { points?: number; itemKey?: string; effectKey?: string };
};

const STATUS_VARIANT: Record<ChallengeRow["status"], "amber" | "military" | "danger" | "dim"> = {
  assigned: "amber",
  revision: "amber",
  submitted: "dim",
  approved: "military",
  rejected: "danger",
  expired: "dim",
};

/** Challenges assigned to the player, and the form that sends proof. */
export function ChallengesPanel({
  challenges,
  earnsStop,
  itemNames,
  effectNames,
}: {
  challenges: ChallengeRow[];
  earnsStop?: boolean;
  itemNames: Record<string, string>;
  effectNames: Record<string, string>;
}) {
  const { t, locale } = useI18n();
  const e = t.iee.events;
  const [state, formAction, pending] = useActionState(submitEventProofAction, {});
  const [proving, setProving] = useState<ChallengeRow | null>(null);
  const [proof, setProof] = useState("");
  const revising = proving?.status === "revision";
  const ordered = [...challenges].sort((a, b) => Number(b.status === "revision") - Number(a.status === "revision"));

  useEffect(() => {
    if (state.ok) setProving(null);
  }, [state]);

  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });

  return (
    <section className="hud-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <FlagIcon className="size-4 text-amber" aria-hidden />
        <h2 className="font-display text-sm uppercase tracking-widest text-amber">{e.heading}</h2>
        {challenges.length > 0 && (
          <span className="ammo-counter ml-auto text-xs text-dim">{challenges.length}</span>
        )}
      </div>

      {challenges.length === 0 ? (
        <p className="text-xs text-dim">{e.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {ordered.map((row, i) => (
            <li
              key={row.id}
              id={row.expedition && `challenge-${row.expedition}`}
              style={{ animationDelay: `${Math.min(i * 30, 240)}ms` }}
              className="animate-hud-rise scroll-mt-24 border border-[#3d3d34] bg-[#1a1a1a] p-3 target:border-amber [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm uppercase tracking-wider text-zinc-100">
                  {row.title}
                </span>
                <Badge variant={STATUS_VARIANT[row.status]}>{e.status[row.status]}</Badge>
                <span className="ammo-counter ml-auto text-[11px] text-dim">
                  {row.dueAt
                    ? format(e.dueAt, { date: dateFmt.format(new Date(row.dueAt)) })
                    : e.noDeadline}
                </span>
              </div>

              {row.expedition && (
                <a className="mt-2 inline-flex min-h-11 items-center gap-2 text-base text-amber hover:underline"
                  href={`#expedition-${row.expedition}`}>
                  <UserGroupIcon aria-hidden className="size-4 shrink-0" />
                  {t.board.expedition[row.expedition].name}
                </a>
              )}
              {row.chapter && row.status !== "expired" && row.status !== "rejected" && (
                <p className="mt-2 flex items-center gap-2 text-base leading-tight text-zinc-200">
                  {row.status === "approved" && <ChapterStamp chapter={row.chapter} />}
                  {format(row.status === "approved" ? t.board.milestones.stamp : t.board.milestones.earnStamp, {
                    name: t.board.adventure.landscapes[landscapes[row.chapter.theme][row.chapter.slot]],
                  })}
                </p>
              )}
              <EntryDescription className="whitespace-pre-wrap">
                {row.descriptionMd}
              </EntryDescription>

              <p className="mt-1.5 text-sm font-semibold text-emerald-300">
                {e.reward}: {challengeReward(row.reward, e, itemNames, effectNames, earnsStop)}
              </p>

              {row.adminNote && row.status !== "submitted" && (
                <div className={row.status === "revision" ? "mt-3 border-l-2 border-amber bg-amber/5 p-3" : "mt-2"}>
                  <p className="font-display text-sm uppercase tracking-wide text-amber">{e.adminNote}</p>
                  <p className="mt-1 whitespace-pre-wrap text-base leading-snug text-zinc-200 [overflow-wrap:anywhere]">{row.adminNote}</p>
                </div>
              )}

              {(row.status === "assigned" || row.status === "revision") && (
                <button
                  type="button"
                  className="hud-btn hud-btn-primary mt-2 min-h-11 !px-3 text-sm"
                  onClick={() => { setProof(row.proof ?? ""); setProving(row); }}
                  disabled={pending}
                >
                  {row.status === "revision" ? e.revise : e.submit}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {state.error && (
        <div className="mt-3">
          <p className="text-sm text-danger" role="alert">
            {state.error}
          </p>
          <DebugError debug={state.debug} title="challenge" />
        </div>
      )}

      <Modal open={proving !== null} onClose={() => setProving(null)}>
        <div>
          <h3 className="font-display text-lg uppercase tracking-widest">{proving?.title}</h3>
          <div className="hazard-tape mt-3 opacity-60" aria-hidden />
        </div>
        <p className="mt-3 whitespace-pre-wrap text-base text-zinc-300 [overflow-wrap:anywhere]">{proving?.descriptionMd}</p>
        {revising && (
          <div className="mt-3 border-l-2 border-amber bg-amber/5 p-3">
            <p className="font-display text-sm uppercase tracking-wide text-amber">{e.adminNote}</p>
            <p className="mt-1 whitespace-pre-wrap text-base leading-snug text-zinc-200 [overflow-wrap:anywhere]">{proving.adminNote}</p>
          </div>
        )}

        <form action={formAction} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="playerEventId" value={proving?.id ?? ""} />
          {revising && <input type="hidden" name="submittedAt" value={proving.submittedAt} />}
          <Field label={e.proofLabel} hint={revising ? e.reviseHint : e.proofHint}>
            <Textarea
              name="proof"
              rows={revising ? 5 : 3}
              value={proof}
              onChange={(event) => setProof(event.target.value)}
              required={revising || proving?.requiresProof}
              minLength={revising || proving?.requiresProof ? 5 : undefined}
              placeholder={e.proofPlaceholder}
              disabled={pending}
            />
          </Field>
          {state.error && (
            <p className="text-sm text-danger" role="alert">
              {state.error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className="hud-btn hud-btn-primary min-h-11"
              disabled={pending || (revising && (proof.trim().length < 5 || proof.trim() === proving.proof?.trim()))}>
              {revising ? e.resubmit : e.send}
            </button>
            <button
              type="button"
              className="hud-btn"
              onClick={() => setProving(null)}
              disabled={pending}
            >
              {e.cancel}
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
