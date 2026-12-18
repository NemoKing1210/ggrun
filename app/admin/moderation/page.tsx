import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowPathIcon,
  ClockIcon,
  FilmIcon,
  InboxIcon,
  StarIcon,
} from "@heroicons/react/24/outline";

import { getCurrentUser, isStaff } from "@/lib/infrastructure/auth/session";
import { listPendingRerollRequests, listPendingCompletionRequests } from "@/lib/modules/catalog/repository";
import { listHeldItems, listPendingEventSubmissions, listRollConditions } from "@/lib/modules/iee/repository";
import { RollConditions } from "@/components/dashboard/RollConditions";
import { listPendingDecisionsForStaff, listPendingReactionsForStaff } from "@/lib/modules/iee/decisions";
import { getSeasonRegistry, type SeasonRegistry } from "@/lib/modules/iee/registry";
import { DecisionPanel, type DecisionCard, type DecisionItem } from "@/components/dashboard/DecisionPanel";
import { ReactionPanel, type ReactionWindowCard } from "@/components/dashboard/ReactionPanel";
import { libraryKeys } from "@/lib/modules/iee/catalog";
import { EventModerationList, type EventSubmission } from "@/components/admin/EventModerationList";
import { parseSeasonConfig } from "@/lib/modules/game/service/helpers";
import { tacticalStopsEnabled } from "@/lib/engine/board/tactical-stops";
 import { approveRerollAction, rejectRerollAction, approveCompletionAction, rejectCompletionAction, approveAllRerollsAction, rejectAllRerollsAction, approveAllCompletionsAction, rejectAllCompletionsAction } from "@/lib/modules/moderation/actions/moderation";
 import { approveAllEventsAction, rejectAllEventsAction } from "@/lib/modules/iee/actions/events";
 import { ModerationBulkBar } from "@/components/admin/ModerationBulkBar";
import { FormShell } from "@/components/admin/FormShell";
import { Badge } from "@/components/ui/Badge";
import { BotBadge } from "@/components/ui/BotBadge";
import { isBotUsername } from "@/lib/shared/utils/bots";
import { RejectWithNoteButton } from "@/components/admin/RejectWithNoteButton";
import { AvatarWithPresence } from "@/components/ui/Presence";
import { AvatarFallback } from "@/components/ui/AvatarFallback";
import { getT } from "@/lib/i18n/server";
import { format } from "@/lib/i18n/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t.admin.nav.moderation} — GGRun` };
}

/** One moderation request card: player + game + reason, with approve/reject panels. */
function RequestCard({
  accent,
  avatarUrl,
  lastSeenAt,
  name,
  username,
  userId,
  isAdmin,
  gameTitle,
  requestedAt,
  dateFmt,
  badges,
  botLabel,
  children,
}: {
  accent: "amber" | "emerald";
  avatarUrl: string | null;
  lastSeenAt: Date | string | null;
  name: string;
  username: string;
  userId: string;
  isAdmin: boolean;
  gameTitle: string | null;
  requestedAt: Date;
  dateFmt: Intl.DateTimeFormat;
  badges: React.ReactNode;
  botLabel: string;
  children: React.ReactNode;
}) {
  const nameEl = isAdmin ? (
    <Link
      href={`/admin/users/${userId}`}
      className="font-display text-sm uppercase tracking-wide text-amber transition-colors hover:text-zinc-100 hover:underline underline-offset-4"
    >
      {name}
    </Link>
  ) : (
    <span className="font-display text-sm uppercase tracking-wide text-amber">{name}</span>
  );
  return (
    <li className="hud-card overflow-hidden p-0">
      <div className={`h-1 w-full ${accent === "amber" ? "bg-amber/70" : "bg-emerald-500/70"}`} aria-hidden />
      <div className="p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <AvatarWithPresence lastSeenAt={lastSeenAt} size="sm" href={isAdmin ? `/admin/users/${userId}` : `/players/${username}`}>
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt={name} className="size-8 object-cover" />
              ) : (
                <AvatarFallback seed={userId} name={name} className="h-8 w-8" emojiClassName="text-base" />
              )}
            </AvatarWithPresence>
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                {nameEl}
                <span className="font-mono text-xs text-dim">@{username}</span>
                {isBotUsername(username) ? <BotBadge label={botLabel} /> : null}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs">
                <span className="inline-flex items-center gap-1 text-dim">
                  <FilmIcon className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{gameTitle ?? "—"}</span>
                </span>
                <span className="hidden text-dim/40 sm:inline" aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 text-dim">
                  <ClockIcon className="size-3.5 shrink-0" aria-hidden />
                  {dateFmt.format(requestedAt)}
                </span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">{badges}</div>
        </div>
        {children}
      </div>
    </li>
  );
}

/** Pulsing "pending" status chip — amber for rerolls, emerald for completions. */
function PendingChip({ color, label }: { color: "amber" | "emerald"; label: string }) {
  const tone = color === "amber" ? "text-amber border-amber/40 bg-amber/10" : "text-emerald-400 border-emerald-500/40 bg-emerald-500/10";
  const dot = color === "amber" ? "bg-amber" : "bg-emerald-500";
  return (
    <span className={`inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[10px] uppercase tracking-widest ${tone} [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]`}>
      <span className={`size-1.5 animate-pulse ${dot} [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]`} aria-hidden />
      <ClockIcon className="size-3" aria-hidden />
      {label}
    </span>
  );
}

/** Empty state for a moderation tab. */
function EmptyState({ icon: Icon, title, hint }: { icon: typeof InboxIcon; title: string; hint: string }) {
  return (
    <div className="hud-card border-dashed p-10 text-center">
      <div className="mx-auto grid size-12 place-items-center border border-dim/20 bg-raised/40 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
        <Icon className="size-6 text-dim" aria-hidden />
      </div>
      <p className="mt-4 font-display text-sm uppercase tracking-widest text-dim">{title}</p>
      <p className="mt-1 font-mono text-xs tracking-wide text-dim">{hint}</p>
      <div className="mx-auto mt-4 h-px w-24 bg-dim/20" aria-hidden />
    </div>
  );
}

export default async function AdminRerollsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { t, locale } = await getT();
  const user = await getCurrentUser();
  if (!user || !isStaff(user)) redirect("/login");
  const isAdmin = user.role === "admin";

  const { tab } = await searchParams;
  const activeTab =
    tab === "completions" ? "completions" : tab === "events" ? "events" : tab === "decisions" ? "decisions" : "rerolls";
  const [pending, pendingCompletions, pendingEvents, pendingDecisions, pendingReactions] = await Promise.all([
    listPendingRerollRequests(),
    listPendingCompletionRequests(),
    listPendingEventSubmissions(),
    listPendingDecisionsForStaff(),
    listPendingReactionsForStaff(),
  ]);
  const totalPending =
    pending.length + pendingCompletions.length + pendingEvents.length + pendingDecisions.length + pendingReactions.length;
  // What each game reported was to be passed with (wave C, spec §6.17): the judge holds it to them.
  const completionConditions = await listRollConditions(pendingCompletions.map((req) => req.gameRollId));

  // The choices players have not made yet (spec §7.6): a judge may make them — over what each player holds now.
  const registries = new Map<string, SeasonRegistry>();
  const decisionCards: DecisionCard[] = [];
  const decisionItems: Record<string, DecisionItem[]> = {};
  if (activeTab === "decisions") {
    for (const row of pendingDecisions) {
      let registry = registries.get(row.seasonId);
      if (!registry) {
        registry = await getSeasonRegistry(row.seasonId);
        registries.set(row.seasonId, registry);
      }
      const asker = row.view.revisionId ? registry.instanceView(row.view.revisionId) : null;
      decisionCards.push({
        id: row.view.id,
        name: row.view.name,
        ruleText: asker?.ruleText ?? null,
        then: row.view.then,
        count: row.view.count,
        orKeep: row.view.orKeep,
        defaultChoice: row.view.defaultChoice,
        player: `${row.displayName ?? row.username} · ${row.seasonTitle}`,
      });
      const held = await listHeldItems(row.view.seasonPlayerId, registry);
      decisionItems[row.view.id] = held.flatMap((item) => {
        const view = registry.instanceView(item.revisionId);
        return view && view.character === "bonus" ? [{ id: item.id, view }] : [];
      });
    }
  }

  // Turns paused for a player's reaction (spec §7.4): a judge may accept the dice for them.
  const reactionCards: ReactionWindowCard[] = pendingReactions.map((row) => ({
    id: row.view.id,
    outcome: row.view.outcome,
    faces: row.view.faces,
    result: row.view.result,
    from: row.view.from,
    to: row.view.to,
    offers: [],
    player: `${row.displayName ?? row.username} · ${row.seasonTitle}`,
  }));

  // A reward only stores keys; the names come from the library.
  const keys = await libraryKeys();
  const itemNames = Object.fromEntries(Object.entries(keys.items).map(([key, name]) => [key, name[locale]]));
  const effectNames = Object.fromEntries(Object.entries(keys.effects).map(([key, name]) => [key, name[locale]]));
  const eventSubmissions: EventSubmission[] = pendingEvents.map((row) => {
    const config = parseSeasonConfig(row.config);
    return {
      id: row.id,
      title: row.title,
      descriptionMd: row.descriptionMd,
      proof: row.proof,
      adminNote: row.adminNote,
      requiresProof: row.requiresProof,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      username: row.username,
      reward: (row.reward ?? {}) as EventSubmission["reward"],
      earnsStop: tacticalStopsEnabled(config),
      canRevise: row.seasonStatus === "active" && config.iee.enabled,
    };
  });
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const regularRerollIds = pending.filter((req) => !req.technical).map((req) => req.id);
  const technical = t.core.dashboard.technical;
  const bulkLabels = {
    barLabel: t.admin.moderation.bulkBarLabel,
    approveAll: t.admin.moderation.bulkApproveAll,
    rejectAll: t.admin.moderation.bulkRejectAll,
    rejectTitle: t.admin.moderation.bulkRejectTitle,
    confirmApprove: t.admin.moderation.bulkConfirmApprove,
    notePlaceholder: t.admin.moderation.bulkNotePlaceholder,
    cancelLabel: t.core.common.cancel,
    tooShortError: t.core.errors.formReasonRequired,
  };

  const tabLink = (tabName: "rerolls" | "completions" | "events" | "decisions", count: number) => {
    const active = activeTab === tabName;
    return (
      <a
        href={
          tabName === "rerolls"
            ? "/admin/moderation"
            : `/admin/moderation?tab=${tabName}`
        }
        className={`inline-flex items-center gap-2 border px-4 py-2 font-display text-xs uppercase tracking-widest transition [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${
          active ? "border-amber bg-amber text-black" : "border-[#3d3d34] bg-[#1a1a1a] text-dim hover:border-amber/40 hover:text-amber"
        }`}
      >
        {tabName === "rerolls"
          ? t.admin.completions.tabs.rerolls
          : tabName === "completions"
            ? t.admin.completions.tabs.completions
            : tabName === "decisions"
              ? t.iee.decision.tab
              : t.iee.events.moderation.tab}
        <span
          className={`inline-flex min-w-4 items-center justify-center px-1 font-mono text-[10px] [clip-path:polygon(2px_0,100%_0,100%_calc(100%-2px),calc(100%-2px)_100%,0_100%,0_2px)] ${
            active ? "bg-black/15 text-black" : "bg-raised text-dim"
          }`}
        >
          {count}
        </span>
      </a>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="inline-flex items-center gap-3 font-display text-3xl uppercase tracking-widest text-amber">
            <span className="inline-flex size-9 items-center justify-center border border-amber/40 bg-amber/10 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
              <ArrowPathIcon className="size-5" aria-hidden />
            </span>
            {t.admin.moderation.heading}
          </h1>
          <p className="mt-2 font-mono text-xs uppercase tracking-widest text-dim">{t.admin.moderation.kicker}</p>
        </div>
        <span
          className={`inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-xs uppercase tracking-widest [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${
            totalPending > 0 ? "border-amber/30 bg-amber/10 text-amber" : "border-military/30 bg-military/10 text-military"
          }`}
        >
          <span className={`size-1.5 ${totalPending > 0 ? "animate-pulse bg-amber" : "bg-military"} [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]`} aria-hidden />
          {format(t.admin.moderation.pendingCount, { count: totalPending })}
        </span>
      </section>
      <div className="hazard-tape" aria-hidden />

      <div className="flex flex-wrap gap-2">
        {tabLink("rerolls", pending.length)}
        {tabLink("completions", pendingCompletions.length)}
        {tabLink("events", pendingEvents.length)}
        {tabLink("decisions", pendingDecisions.length + pendingReactions.length)}
      </div>

      {activeTab === "decisions" ? (
        decisionCards.length === 0 && reactionCards.length === 0 ? (
          <EmptyState icon={InboxIcon} title={t.admin.moderation.allClear} hint={t.iee.decision.empty} />
        ) : (
          <div className="flex flex-col gap-4">
            <ReactionPanel windows={reactionCards} mode="judge" />
            <DecisionPanel decisions={decisionCards} itemsByDecision={decisionItems} mode="judge" />
          </div>
        )
      ) : activeTab === "events" ? (
        <div className="flex flex-col gap-4">
          <ModerationBulkBar
            ids={eventSubmissions.map((row) => `${row.id}@${row.submittedAt ?? ""}`)}
            approveAction={approveAllEventsAction}
            rejectAction={rejectAllEventsAction}
            labels={bulkLabels}
          />
          <EventModerationList
            submissions={eventSubmissions}
            itemNames={itemNames}
            effectNames={effectNames}
          />
        </div>
      ) : activeTab === "rerolls" ? (
        pending.length === 0 ? (
          <EmptyState icon={InboxIcon} title={t.admin.moderation.allClear} hint={t.admin.moderation.empty} />
        ) : (
          <div className="flex flex-col gap-4">
            {regularRerollIds.length !== pending.length && (
              <p className="border-l-2 border-amber pl-3 text-sm text-zinc-300">{technical.bulkHint}</p>
            )}
            <ModerationBulkBar
              ids={regularRerollIds}
              approveAction={approveAllRerollsAction}
              rejectAction={rejectAllRerollsAction}
              labels={bulkLabels}
            />
          <ul className="flex flex-col gap-2.5">
            {pending.map((req) => (
              <RequestCard
                key={req.id}
                botLabel={t.core.common.bot}
                accent="amber"
                avatarUrl={req.avatarUrl ?? null}
                lastSeenAt={req.lastSeenAt ?? null}
                name={req.displayName ?? req.username}
                username={req.username}
                userId={req.userId}
                isAdmin={isAdmin}
                gameTitle={req.gameTitle}
                requestedAt={req.requestedAt}
                dateFmt={dateFmt}
                badges={
                  <>
                    {req.seasonTitle ? <Badge variant="dim" size="sm">{req.seasonTitle}</Badge> : null}
                    {req.technical && <Badge variant="sky" size="sm">{technical.label}</Badge>}
                    <PendingChip color="amber" label={t.admin.moderation.pending} />
                  </>
                }
              >
                <p className="mt-2 border-l-2 border-amber/40 bg-background/60 px-2.5 py-1.5 text-[13px] leading-snug break-words">{req.reason}</p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <FormShell
                    action={approveRerollAction}
                    submitLabel={t.admin.moderation.approve}
                    submitClassName="hud-btn hud-btn-primary inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
                    className="inline-flex items-center"
                    confirmMessage={format(req.technical ? technical.approveConfirm : t.admin.moderation.approveConfirm, { player: req.displayName ?? req.username })}
                    confirmDanger={false}
                  >
                    <input type="hidden" name="requestId" value={req.id} />
                  </FormShell>
                  <FormShell
                    action={rejectRerollAction}
                    hideSubmit
                    className="inline-flex items-center"
                  >
                    <input type="hidden" name="requestId" value={req.id} />
                    <RejectWithNoteButton
                      submitLabel={t.admin.moderation.reject}
                      title={t.admin.moderation.reject}
                      notePlaceholder={t.admin.moderation.rejectPlaceholder}
                      confirmLabel={t.admin.moderation.reject}
                      cancelLabel={t.core.common.cancel}
                      tooShortError={t.core.errors.formReasonRequired}
                      className="hud-btn hud-btn-danger inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
                    />
                  </FormShell>
                </div>
              </RequestCard>
            ))}
          </ul>
          </div>
        )
      ) : pendingCompletions.length === 0 ? (
        <EmptyState icon={InboxIcon} title={t.admin.moderation.allClear} hint={t.admin.completions.empty} />
      ) : (
        <div className="flex flex-col gap-4">
          <ModerationBulkBar
            ids={pendingCompletions.map((req) => req.id)}
            approveAction={approveAllCompletionsAction}
            rejectAction={rejectAllCompletionsAction}
            labels={bulkLabels}
          />
        <ul className="flex flex-col gap-2.5">
          {pendingCompletions.map((req) => {
            const passed = req.outcome === "passed";
            return (
              <RequestCard
                key={req.id}
                botLabel={t.core.common.bot}
                accent="emerald"
                avatarUrl={req.avatarUrl ?? null}
                lastSeenAt={req.lastSeenAt ?? null}
                name={req.displayName ?? req.username}
                username={req.username}
                userId={req.userId}
                isAdmin={isAdmin}
                gameTitle={req.gameTitle}
                requestedAt={req.requestedAt}
                dateFmt={dateFmt}
                badges={
                  <>
                    {req.seasonTitle ? <Badge variant="dim" size="sm">{req.seasonTitle}</Badge> : null}
                    <Badge variant={passed ? "military" : "danger"} size="sm">
                      {passed ? t.admin.completions.outcomePassed : t.admin.completions.outcomeDropped}
                    </Badge>
                    <PendingChip color="emerald" label={t.admin.completions.pending} />
                  </>
                }
              >
                {req.maxDifficulty && <p className="mt-2 border-l-2 border-amber pl-2 text-sm text-amber">{t.core.common.maxDifficulty}</p>}
                <RollConditions
                  conditions={(completionConditions.get(req.gameRollId) ?? []).map((c) => ({ id: c.id, text: c.text, from: c.from }))}
                  compact
                />
                {req.reason || req.rating ? (
                  <div className="mt-2 border-l-2 border-emerald-500/40 bg-background/60 px-2.5 py-1.5">
                    {req.reason ? (
                      <p className="text-[13px] leading-snug break-words">{req.reason}</p>
                    ) : null}
                    {req.rating ? (
                      <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[11px] text-amber">
                        <StarIcon className="size-3.5" aria-hidden />
                        {t.admin.completions.colRating}: {req.rating}/10
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <FormShell
                    action={approveCompletionAction}
                    submitLabel={t.admin.completions.approve}
                    submitClassName="hud-btn hud-btn-primary inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
                    className="inline-flex items-center"
                    confirmMessage={format(t.admin.completions.approveConfirm, {
                      outcome: passed ? t.admin.completions.outcomePassed : t.admin.completions.outcomeDropped,
                      player: req.displayName ?? req.username,
                    })}
                    confirmDanger={false}
                  >
                    <input type="hidden" name="requestId" value={req.id} />
                  </FormShell>
                  <FormShell
                    action={rejectCompletionAction}
                    hideSubmit
                    className="inline-flex items-center"
                  >
                    <input type="hidden" name="requestId" value={req.id} />
                    <RejectWithNoteButton
                      submitLabel={t.admin.completions.reject}
                      title={t.admin.completions.reject}
                      notePlaceholder={t.admin.completions.rejectPlaceholder}
                      confirmLabel={t.admin.completions.reject}
                      cancelLabel={t.core.common.cancel}
                      tooShortError={t.core.errors.formReasonRequired}
                      className="hud-btn hud-btn-danger inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs"
                    />
                  </FormShell>
                </div>
              </RequestCard>
            );
          })}
        </ul>
        </div>
      )}
    </div>
  );
}
