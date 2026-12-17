import { ArchiveBoxIcon, ArrowRightIcon, UsersIcon } from "@heroicons/react/24/outline";
import Link from "next/link";

import { format } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { listPublicSeasons } from "@/lib/modules/season/repository/seasons";
import { PageContainer } from "@/components/ui/PageContainer";

export async function SeasonMissing() {
  const [{ t }, available] = await Promise.all([getT(), listPublicSeasons()]);
  const copy = t.board.missing;
  // The unscoped board, feed, standings and rules all return here between runs.
  const paused = available.find((season) => season.status === "paused");
  const latest = paused ?? available[0];
  const title = paused ? copy.paused : latest ? copy.between : copy.title;
  const message = latest
    ? format(paused ? copy.pausedText : copy.betweenText, { season: latest.title })
    : copy.text;

  return (
    <PageContainer>
      <section className="hud-card overflow-hidden">
        <div
          aria-hidden
          className="h-28 bg-cover opacity-80 [mask-image:linear-gradient(to_bottom,black_50%,transparent)] sm:absolute sm:inset-y-0 sm:right-0 sm:h-auto sm:w-1/2 sm:[mask-image:linear-gradient(to_right,transparent,black_45%)]"
          style={{ backgroundImage: 'url("/adventure/pine-pass.webp")', backgroundPosition: "center 20%" }}
        />
        <div className="px-5 pb-6 sm:w-1/2 sm:p-8">
          <h1 className="font-display text-3xl uppercase tracking-wide text-amber">{title}</h1>
          <p className="mt-2 text-base leading-snug text-zinc-300 [overflow-wrap:anywhere]">{message}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              href={latest ? `/seasons/${latest.slug}` : "/players"}
              className="hud-btn hud-btn-primary inline-flex min-h-11 items-center gap-2"
            >
              {!latest && <UsersIcon className="size-4" aria-hidden />}
              {latest ? (paused ? copy.openSeason : copy.openResults) : t.profile.listing.title}
              <ArrowRightIcon className="size-4" aria-hidden />
            </Link>
            {latest && (
              <Link href="/seasons" className="inline-flex min-h-11 items-center gap-2 text-base hover:text-amber">
                <ArchiveBoxIcon className="size-4" aria-hidden />{copy.allSeasons}
              </Link>
            )}
          </div>
        </div>
      </section>
    </PageContainer>
  );
}
