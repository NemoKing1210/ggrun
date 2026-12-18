"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpenIcon, ClipboardDocumentIcon, MapIcon } from "@heroicons/react/24/outline";

import { useI18n } from "@/lib/i18n/client";

/** Signing up creates a site account. Only staff can place that account on the roster. */
export function SeasonJoinGuide({
  username,
  seasonSlug,
  inline = false,
}: {
  username: string;
  seasonSlug: string;
  inline?: boolean;
}) {
  const { t } = useI18n();
  const copy = t.landing.join;
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null);
  const handle = `@${username}`;
  const season = `/seasons/${encodeURIComponent(seasonSlug)}`;

  async function copyHandle() {
    try {
      await navigator.clipboard.writeText(handle);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }

  return (
    <section className={inline ? "mt-4" : "hud-card p-5 sm:p-6"}>
      <h2 className="font-display text-xl uppercase tracking-wide text-amber">{copy.title}</h2>
      <p className="mt-1 max-w-2xl text-base leading-snug text-zinc-200">{copy.instructions}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="select-all font-mono text-lg [overflow-wrap:anywhere]">{handle}</span>
        <button type="button" className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2" onClick={copyHandle}>
          <ClipboardDocumentIcon className="size-4" aria-hidden />{copy.copy}
        </button>
        <Link href={`${season}/rules`} className="inline-flex min-h-11 items-center gap-2 hover:text-amber">
          <BookOpenIcon className="size-4" aria-hidden />{t.seasons.overview.viewRules}
        </Link>
        <Link href={`${season}/board`} className="inline-flex min-h-11 items-center gap-2 hover:text-amber">
          <MapIcon className="size-4" aria-hidden />{t.seasons.overview.viewBoard}
        </Link>
      </div>
      <p role="status" className="text-base text-amber">{feedback && copy[feedback]}</p>
    </section>
  );
}
