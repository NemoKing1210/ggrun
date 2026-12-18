import { ArrowRightIcon, MapIcon } from "@heroicons/react/24/outline";
import Link from "next/link";

import type { Dictionary } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { SeasonJoinGuide } from "./SeasonJoinGuide";

export type SeasonViewer =
  | { kind: "guest"; registrationOpen: boolean }
  | { kind: "spectator"; username: string }
  | { kind: "finished"; username: string }
  | { kind: "inactive" | "ready" | "decision" | "review" | "replacement" }
  | { kind: "game"; title: string };

function nextStep(viewer: Exclude<SeasonViewer, { kind: "spectator" }>, slug: string, t: Dictionary) {
  const l = t.landing;
  switch (viewer.kind) {
    case "guest":
      return viewer.registrationOpen
        ? { href: "/register", label: t.core.auth.heroTitleRegister, hint: l.guest }
        : { href: "/login", label: t.core.auth.signIn, hint: l.inviteOnly };
    case "finished":
      return {
        href: `/players/${encodeURIComponent(viewer.username)}?run=${encodeURIComponent(slug)}#season-memory`,
        label: t.core.dashboard.seasonMemory,
        hint: l.finish,
      };
    case "inactive":
      return { href: "/leaderboard", label: t.seasons.overview.viewLeaderboard };
    case "decision":
      return { href: "/dashboard", label: l.decide };
    case "review":
      return { href: "/dashboard", label: l.checkStatus, hint: l.wait };
    case "replacement":
      return { href: "/dashboard", label: l.reviewSwap, hint: l.swapApproved };
    case "game":
      return { href: "/dashboard", label: l.resume, hint: format(l.game, { game: viewer.title }) };
    case "ready":
      return { href: "/dashboard", label: l.toHq };
  }
}

export function SeasonActions({ viewer, slug, t }: { viewer: SeasonViewer; slug: string; t: Dictionary }) {
  if (viewer.kind === "spectator") {
    return <SeasonJoinGuide username={viewer.username} seasonSlug={slug} inline />;
  }
  const step = nextStep(viewer, slug, t);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
      {step.hint && <p className="w-full max-w-2xl text-base leading-snug text-zinc-200 [overflow-wrap:anywhere]">{step.hint}</p>}
      <Link href={step.href} className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2">
        {step.label}<ArrowRightIcon className="size-4" aria-hidden />
      </Link>
      {viewer.kind === "guest" && (
        <Link href="/rules" className="inline-flex min-h-11 items-center hover:text-amber">{t.seasons.overview.viewRules}</Link>
      )}
      <Link href="/board" className="inline-flex min-h-11 items-center gap-2 hover:text-amber">
        <MapIcon className="size-4" aria-hidden />{t.landing.toBoard}
      </Link>
    </div>
  );
}
