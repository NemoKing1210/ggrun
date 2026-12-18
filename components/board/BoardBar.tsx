"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArchiveBoxIcon, ArrowRightOnRectangleIcon, Bars3Icon, BellIcon, BookOpenIcon,
  Cog6ToothIcon, HomeIcon, MapIcon, NewspaperIcon, ShieldCheckIcon, Squares2X2Icon,
  TrophyIcon, XMarkIcon,
} from "@heroicons/react/24/outline";
import { useI18n } from "@/lib/i18n/client";
import { logoutAction } from "@/lib/modules/auth/actions/logout";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { BoardCharacter, type BoardCharacterProps } from "./BoardCharacter";
import styles from "./BoardBar.module.css";

type BoardBarProps = {
  title: string;
  seasonSlug?: string;
  preview?: boolean;
  status?: ReactNode;
  views?: ReactNode;
  children?: ReactNode;
  character?: BoardCharacterProps;
};

function BoardMenu({ seasonSlug, preview, character, views }: Omit<BoardBarProps, "title">) {
  const { t, locale } = useI18n();
  const nav = t.core.nav;
  const viewer = character?.viewer;
  const base = seasonSlug ? `/seasons/${encodeURIComponent(seasonSlug)}` : "";
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function dismiss(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", dismiss);
    };
  }, [open]);

  const links = [
    { href: "/", name: nav.home, icon: HomeIcon },
    (preview || seasonSlug) && { href: "/board", name: nav.board, icon: MapIcon },
    { href: base + "/leaderboard", name: nav.leaderboard, icon: TrophyIcon },
    { href: base + "/feed", name: nav.feed, icon: NewspaperIcon },
    { href: base + "/rules", name: nav.rules, icon: BookOpenIcon },
    { href: "/seasons", name: nav.seasons, icon: ArchiveBoxIcon },
    viewer && { href: "/notifications", name: t.notifications.bell, icon: BellIcon },
    viewer && { href: "/settings", name: nav.settings, icon: Cog6ToothIcon },
    viewer?.isStaff && { href: "/admin", name: nav.admin, icon: ShieldCheckIcon },
  ];
  return (
    <div className={styles.menu} ref={root}>
      <button type="button" ref={trigger} className={`hud-btn hud-btn-primary ${styles.toggle}`}
        aria-label={nav.menu} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {open ? <XMarkIcon aria-hidden /> : <Bars3Icon aria-hidden />}
        <span>{nav.menu}</span>
      </button>
      <nav id={id} hidden={!open} className={styles.dropdown} aria-label={nav.menu}>
        {views && <div className={styles.views} onClick={(e) => {
          if ((e.target as Element).closest("button")) {
            setOpen(false);
            trigger.current?.focus();
          }
        }}>{views}</div>}
        {links.map(link => link && (
          <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className={styles.link}>
            <link.icon aria-hidden />{link.name}
          </Link>
        ))}
        <div className={styles.account}>
          <LocaleSwitcher current={locale} />
          {viewer && <form action={logoutAction}>
            <ConfirmButton message={nav.logoutConfirm} danger={false} className={styles.link}>
              <ArrowRightOnRectangleIcon aria-hidden />{nav.logout}
            </ConfirmButton>
          </form>}
        </div>
      </nav>
    </div>
  );
}

export function BoardBar({ title, status, children, character = { viewer: null }, ...menu }: BoardBarProps) {
  const { t } = useI18n();
  return (
    <div className={styles.bar}>
      <BoardMenu {...menu} character={character} />
      {character.viewer && (
        <Link href="/dashboard" className="hud-btn inline-flex min-h-11 shrink-0 items-center gap-1 !px-2 text-sm">
          <Squares2X2Icon className="hidden size-4 text-amber sm:block" aria-hidden />{t.core.nav.dashboard}
        </Link>
      )}
      <div className={styles.title}>
        <h1 title={title}>{title}</h1>
        {status}
      </div>
      {children && <div className={styles.controls}>{children}</div>}
      <BoardCharacter {...character} />
    </div>
  );
}
