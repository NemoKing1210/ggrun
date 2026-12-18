"use client";

import { ArrowRightEndOnRectangleIcon, ArrowUpRightIcon, BanknotesIcon, ChevronDownIcon, MapPinIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";

import { InventoryLauncher } from "@/components/dashboard/InventoryLauncher";
import type { InventoryPanel } from "@/components/dashboard/InventoryPanel";
import { EffectBadges } from "@/components/iee/EffectBadges";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { StatusBadge } from "@/components/ui/status";
import type { SeasonPlayer, User } from "@/db/schema";
import type { EffectBadge } from "@/lib/engine";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import styles from "./BoardBar.module.css";

export type BoardCharacterProps = {
  viewer: (Pick<User, "id" | "username" | "displayName" | "avatarUrl"> & { isStaff: boolean }) | null;
  participant?: Pick<SeasonPlayer, "status" | "position" | "balancePoints"> & {
    finish: number;
    gameTitle: string | null;
    effects: EffectBadge[];
    inventory?: ComponentProps<typeof InventoryPanel>;
  };
};

/** The dropdown stays mounted while its inventory or a nested picker owns focus. */
export function BoardCharacter({ viewer, participant }: BoardCharacterProps) {
  const { t, locale } = useI18n();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && root.current?.contains(event.target)) return;
      if (event.target instanceof Element && event.target.closest('[aria-modal="true"]')) return;
      setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!viewer) {
    return (
      <Link href="/login" aria-label={t.core.nav.login} title={t.core.nav.login}
        className="hud-btn inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 !px-2 text-sm no-underline">
        <ArrowRightEndOnRectangleIcon className="size-5 text-amber" aria-hidden />
        <span className="hidden min-[1091px]:inline">{t.core.nav.login}</span>
      </Link>
    );
  }

  const name = viewer.displayName ?? viewer.username;
  const label = format(t.board.character.menu, { name });
  return (
    <div ref={root} className="relative shrink-0">
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={label} title={label} onClick={() => setOpen(!open)}
        className="hud-btn flex h-11 min-w-11 items-center justify-center gap-2 !p-[5px] text-left aria-expanded:!border-amber min-[1091px]:!pr-2">
        <AvatarBadge seed={viewer.username} name={name} src={viewer.avatarUrl} square />
        <span className="hidden max-w-28 min-w-0 min-[1091px]:block">
          <span className="block truncate text-sm leading-4 tracking-normal normal-case">{name}</span>
          {participant && (
            <span className="ammo-counter mt-0.5 flex items-center gap-1 text-xs leading-none text-amber">
              <MapPinIcon className="size-3.5 shrink-0" aria-hidden />#{participant.position}
              <BanknotesIcon className="ml-1 size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{participant.balancePoints}</span>
            </span>
          )}
        </span>
        <ChevronDownIcon className={`hidden size-4 text-amber min-[1091px]:block ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <section id={panelId} aria-label={label}
          className={`${styles.dropdown} right-0 !left-auto z-50 grid !w-[min(22rem,calc(100vw-2rem))] gap-3 !p-3 text-left`}>
          <div className="flex items-center gap-3">
            <Link href={`/players/${encodeURIComponent(viewer.username)}`} onClick={() => setOpen(false)}
              className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 no-underline">
              <AvatarBadge seed={viewer.username} name={name} src={viewer.avatarUrl} className="shrink-0" />
              <span className="min-w-0">
                <span className="block truncate font-display text-base leading-tight">{name}</span>
                <span className="flex items-center gap-1 text-xs text-amber group-hover:underline">
                  {t.board.cell.openProfile}<ArrowUpRightIcon className="size-3" aria-hidden />
                </span>
              </span>
            </Link>
            {participant && <StatusBadge kind="player" status={participant.status} label={t.core.playerStatuses[participant.status]} />}
          </div>
          {participant && (
            <>
              <dl className="grid grid-cols-2 gap-3 border-y border-[#55554a] py-3">
                <div>
                  <dt className="text-xs text-zinc-300">{t.board.roster.colPosition}</dt>
                  <dd className="ammo-counter text-lg text-amber">#{participant.position} <span className="text-sm text-dim">/ {participant.finish}</span></dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-300">{t.board.cell.balance}</dt>
                  <dd className="ammo-counter text-lg text-amber">{participant.balancePoints}</dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-xs text-zinc-300">{t.core.dashboard.currentGame}</dt>
                  <dd className="truncate text-sm" title={participant.gameTitle ?? undefined}>
                    {participant.gameTitle ?? t.core.dashboard.watch.noGame}
                  </dd>
                </div>
              </dl>
              <EffectBadges badges={participant.effects} locale={locale} className="[overflow-wrap:anywhere]" />
              {participant.inventory && <InventoryLauncher userId={viewer.id} {...participant.inventory} />}
            </>
          )}
        </section>
      )}
    </div>
  );
}
