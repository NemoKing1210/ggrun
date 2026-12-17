"use client";

import { useActionState } from "react";
import { TrophyIcon } from "@heroicons/react/24/outline";

import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { ChapterLandmark } from "@/components/board/field/Milestones";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { Badge } from "@/components/ui/Badge";
import { DebugError } from "@/components/ui/DebugError";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { MilestoneOffer } from "@/lib/modules/game/service/milestone-offers";
import { chooseMilestoneAction } from "@/lib/modules/iee/actions/milestones";
import { challengeReward } from "./challenge-reward";

export function MilestoneChoice({ offer, itemNames, effectNames, earnsStop }: {
  offer: MilestoneOffer;
  earnsStop?: boolean;
  itemNames: Record<string, string>;
  effectNames: Record<string, string>;
}) {
  const { t } = useI18n();
  const m = t.iee.milestone;
  const e = t.iee.events;
  const [state, submit, pending] = useActionState(chooseMilestoneAction, {});
  const heading = format(m.heading, { position: offer.position });
  return (
    <section id="hq-milestone" aria-label={heading} aria-busy={pending}
      className="hud-card min-w-0 scroll-mt-24 p-4 [overflow-wrap:anywhere]">
      <h2 className="flex items-center gap-2 font-display text-lg uppercase tracking-wide text-amber">
        <TrophyIcon className="size-5 shrink-0" aria-hidden />{heading}
      </h2>
      {offer.chapter && (
        <ChapterLandmark chapter={offer.chapter}
          trackHint={offer.options[0]?.track === offer.chapter.track ? "featured" : undefined} />
      )}
      <p className="mt-1 text-base leading-snug text-zinc-300">{offer.options.length ? m.help : m.empty}</p>
      {offer.chapter && offer.options.length > 0 && (
        <p className="mt-1 text-base leading-snug text-emerald-300">{t.board.milestones.stampRule}</p>
      )}
      {offer.options.length > 0 && (
        <div className={`mt-3 grid gap-3 ${offer.options.length > 1 ? "lg:grid-cols-2" : ""}`}>
          {offer.options.map((option) => (
            <form key={option.key} action={submit} className="flex min-w-0 flex-col gap-2 border border-dim/30 bg-background p-3">
              <input type="hidden" name="milestoneId" value={offer.id} />
              <input type="hidden" name="eventKey" value={option.key} />
              {option.track && (
                <Badge className="self-start" variant={option.track === "discovery" ? "sky" : option.track === "mastery" ? "amber" : "emerald"}>
                  {t.iee.challengeTracks[option.track]}
                </Badge>
              )}
              <h3 className="font-display text-base font-semibold leading-tight">{option.title}</h3>
              <EntryDescription className="whitespace-pre-wrap">{option.descriptionMd}</EntryDescription>
              <div className="mt-auto space-y-1 pt-2 text-sm leading-snug">
                <p className="text-zinc-300">
                  {option.requiresProof ? m.proofRequired : m.proofOptional}
                  {" · "}
                  {option.defaultDeadlineHours === null ? e.noDeadline : format(m.hours, { hours: option.defaultDeadlineHours })}
                </p>
                <p className="font-semibold text-emerald-300">
                  {e.reward}: {challengeReward(option.reward, e, itemNames, effectNames, earnsStop)}
                </p>
              </div>
              <button type="submit" className="hud-btn hud-btn-primary min-h-11" disabled={pending}
                aria-label={format(m.acceptTitle, { title: option.title })}>
                {m.accept}
              </button>
            </form>
          ))}
        </div>
      )}
      <form action={submit} className="mt-3 flex justify-end">
        <input type="hidden" name="milestoneId" value={offer.id} />
        <input type="hidden" name="skip" value="1" />
        <ConfirmButton message={format(m.skipConfirm, { position: offer.position })} disabled={pending}
          className="hud-btn min-h-11">{m.skip}</ConfirmButton>
      </form>
      {state.error && (
        <div role="alert" className="mt-2 text-red-300">
          {state.error}
          <DebugError debug={state.debug} title="milestone" />
        </div>
      )}
      {state.ok && <p role="status">{state.ok === "assigned" ? m.accepted : m.skipped}</p>}
    </section>
  );
}
