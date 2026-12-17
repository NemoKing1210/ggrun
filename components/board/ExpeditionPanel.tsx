"use client";

import { useActionState } from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, ChevronDownIcon, UserGroupIcon } from "@heroicons/react/24/outline";

import { challengeReward } from "@/components/dashboard/challenge-reward";
import { EntryDescription } from "@/components/iee/EntryDescription";
import { Badge } from "@/components/ui/Badge";
import { DebugError } from "@/components/ui/DebugError";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { ExpeditionSite } from "@/lib/modules/game/service/expedition";
import { joinExpeditionAction } from "@/lib/modules/iee/actions/expedition";
import { ExpeditionArt } from "./ExpeditionArt";

type Props = {
  sites?: readonly ExpeditionSite[];
  hq?: boolean;
  itemNames?: Record<string, string>;
  effectNames?: Record<string, string>;
  earnsStop?: boolean;
};

const linkStyle = "inline-flex min-h-11 items-center gap-2 text-base text-amber hover:underline";

function JoinChallenge({ kind, offer, itemNames = {}, effectNames = {}, earnsStop }: Omit<Props, "sites" | "hq"> & {
  kind: ExpeditionSite["kind"];
  offer: NonNullable<ExpeditionSite["offer"]>;
}) {
  const { t } = useI18n();
  const [state, submit, pending] = useActionState(joinExpeditionAction, {});
  const m = t.iee.milestone;
  const e = t.iee.events;
  if (state.ok) return <p role="status"><a href={`#challenge-${kind}`} className={linkStyle}>{m.accepted}<ArrowRightIcon className="size-4 shrink-0" aria-hidden /></a></p>;
  return (
    <details className="group/offer border-t border-dim/20">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold leading-tight text-amber hover:underline [&::-webkit-details-marker]:hidden">
        {format(t.board.expedition.details, { title: offer.title })}
        <ChevronDownIcon aria-hidden className="size-4 shrink-0 group-open/offer:rotate-180" />
      </summary>
      <form action={submit} aria-busy={pending} className="space-y-2 pb-2 text-base leading-tight">
        <input type="hidden" name="token" value={offer.token} />
        <EntryDescription className="whitespace-pre-wrap">{offer.descriptionMd}</EntryDescription>
        <p className="text-zinc-300">
          {offer.requiresProof ? m.proofRequired : m.proofOptional}
          {" · "}
          {offer.defaultDeadlineHours === null ? e.noDeadline : format(m.hours, { hours: offer.defaultDeadlineHours })}
        </p>
        <p className="text-emerald-300">{e.reward} · {challengeReward(offer.reward, e, itemNames, effectNames, earnsStop)}</p>
        <button type="submit" className="hud-btn hud-btn-primary min-h-11 w-full" disabled={pending}
          aria-label={format(m.acceptTitle, { title: offer.title })}>{m.accept}</button>
        {state.error && <div role="alert" className="text-red-300">
          {state.error}
          <DebugError debug={state.debug} title="expedition" />
        </div>}
      </form>
    </details>
  );
}

function SiteCard({ site, hq, ...rewards }: Omit<Props, "sites"> & { site: ExpeditionSite }) {
  const { t } = useI18n();
  const text = t.board.expedition;
  const { kind, position, state, contributors, target, myStatus, offer } = site;
  const scene = text[kind];
  const completed = state === "completed";
  const count = format(text.progress, { count: contributors, target });
  const join = site.canJoin && !myStatus && state !== "hidden";
  const TaskLink = hq ? "a" : Link;
  return (
    <article id={`expedition-${kind}`} aria-label={scene.name}
      className="min-w-0 scroll-mt-24 space-y-2 border border-dim/20 bg-black/20 px-3 pt-3 pb-2 [overflow-wrap:anywhere]">
      <div className="flex gap-3">
        <ExpeditionArt kind={kind} completed={completed}
          className={`w-24 shrink-0 self-start sm:w-32 ${state === "hidden" ? "opacity-70 grayscale" : ""}`} />
        <div className="min-w-0 grow">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-display text-base font-semibold uppercase leading-tight tracking-wide">
              <span className="mr-2 font-mono text-sm text-zinc-400">#{position}</span>{scene.name}
            </h3>
            <Badge variant={completed ? "emerald" : state === "open" ? "amber" : "neutral"}>{text[state]}</Badge>
          </div>
          <p className="mt-1 text-base leading-tight text-zinc-300">
            {state === "hidden" ? format(text.discover, { position }) : scene[state]}
          </p>
        </div>
      </div>
      {state !== "hidden" && (
        <div className="flex items-center gap-3">
          <div role="progressbar" aria-label={scene.name} aria-valuetext={count}
            aria-valuenow={Math.min(contributors, target)} aria-valuemax={target} className="h-1.5 grow bg-black/50">
            <div className={`h-full ${completed ? "bg-emerald-400" : "bg-amber"}`}
              style={{ width: `${Math.min(100, contributors / target * 100)}%` }} />
          </div>
          <span aria-hidden className="font-mono text-xs text-zinc-300">{count}</span>
        </div>
      )}
      {myStatus && <TaskLink href={`${hq ? "" : "/dashboard"}#challenge-${kind}`} className={linkStyle}>
        {myStatus === "approved" && <CheckIcon aria-hidden className="size-4 text-emerald-300" />}
        {myStatus === "approved" ? text.contributed : format(text.mine, { status: t.iee.events.status[myStatus] })}
        <ArrowRightIcon className="size-4 shrink-0" aria-hidden />
      </TaskLink>}
      {site.unavailable && <p className="text-base leading-tight text-zinc-300">{text.unavailable}</p>}
      {join && completed && <p className="text-base leading-tight text-zinc-300">{text.late}</p>}
      {join && (hq
        ? offer && <JoinChallenge key={offer.token} kind={kind} offer={offer} {...rewards} />
        : <Link prefetch={false} href={`/dashboard#expedition-${kind}`} className={linkStyle}>
          {text.view}<ArrowRightIcon className="size-4 shrink-0" aria-hidden />
        </Link>)}
    </article>
  );
}

export function ExpeditionPanel({ sites, ...props }: Props) {
  const { t } = useI18n();
  const text = t.board.expedition;
  if (!sites?.length) return null;
  return (
    <section aria-label={text.heading} className="hud-card min-w-0 space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 font-display text-sm uppercase tracking-wide">
          <UserGroupIcon className="size-5 text-amber" aria-hidden />{text.heading}
        </h2>
        <p className="text-base leading-tight text-zinc-300">{text.rule}</p>
      </div>
      <div className={`grid items-start gap-2 ${sites.length > 1 ? "md:grid-cols-2" : ""}`}>
        {sites.map((site) => <SiteCard key={site.kind} site={site} {...props} />)}
      </div>
    </section>
  );
}
