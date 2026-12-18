"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowPathIcon, CubeIcon, EyeIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { getPeerInventoryAction } from "@/lib/modules/iee/actions/peer-inventory";
import type { PeerInventory } from "@/lib/modules/iee/service/peer-inventory";
import { InventoryContents } from "./InventoryContents";
import { effectMood, MoodMeter } from "./MoodMeter";
import { useInventoryOverlay } from "./turn-feedback";

type Player = {
  seasonPlayerId: string;
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  position: number;
};

type Props = { player: Player; compact?: boolean };
type Result = PeerInventory | null | "loading" | "error";

function PeerContents({ bag }: { bag: PeerInventory }) {
  const [selectedId, setSelectedId] = useState<string>();
  // Keys are local to this snapshot. No other player's instance IDs cross the wire.
  const items = bag.items.map((row, i) => ({ ...row, id: `item-${i}` }));
  const statuses = bag.statuses.map((row, i) => ({ ...row, id: `effect-${i}` }));
  const selected = items.find((item) => item.id === selectedId)
    ?? statuses.find((effect) => effect.id === selectedId)
    ?? items[0] ?? statuses[0];
  return (
    <div className="@container min-w-0 border-t border-[#55554a] pt-4">
      <InventoryContents items={items} statuses={statuses} selected={selected}
        onSelect={setSelectedId} peer={{ itemsHidden: bag.itemsHidden }} />
    </div>
  );
}

export function PeerInventoryButton(props: Props) {
  return <Inspection key={props.player.seasonPlayerId} {...props} />;
}

export const peerPanelClassName = "@container max-w-5xl p-3 sm:p-5";

function Inspection({ player, compact }: Props) {
  const { t } = useI18n();
  const p = t.iee.panel;
  const name = player.displayName || player.username;
  const title = format(p.peer.title, { name });
  const [open, setOpen] = useState<boolean>();
  const close = () => setOpen(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={!!open}
        title={title} aria-label={title}
        className={`hud-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 text-xs ${compact ? "min-w-11 !px-2" : "!px-3"}`}>
        <CubeIcon className="size-4 shrink-0 text-amber" aria-hidden />
        <span className={compact ? "hidden @min-[22rem]/roster:inline" : undefined}>{p.inventory}</span>
      </button>
      {open !== undefined && (
        <Modal open={open} onClose={close} labelledBy={title} panelClassName={peerPanelClassName}>
          <PeerInventoryView player={player} title={title} onClose={close} />
        </Modal>
      )}
    </>
  );
}

/** Mount inside the active dialog so a map token can open the same read-only view directly. */
export function PeerInventoryView({ player, title, onClose, children }: {
  player: Player;
  title: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const p = t.iee.panel;
  const name = player.displayName || player.username;
  const [result, setResult] = useState<Result>("loading");
  const pending = useRef(false);
  useInventoryOverlay(true);

  const inspect = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setResult("loading");
    try {
      setResult(await getPeerInventoryAction(player.seasonPlayerId));
    } catch {
      setResult("error");
    } finally {
      pending.current = false;
    }
  }, [player.seasonPlayerId]);

  useEffect(() => { void inspect(); }, [inspect]);

  return (
    <>
      <div className="sticky top-0 z-10 flex min-w-0 items-center gap-2 border-b border-amber/40 bg-raised pb-2">
        <h2 className="min-w-0 flex-1 truncate font-display text-lg uppercase tracking-wider text-amber">{title}</h2>
        <button type="button" className="hud-btn !p-2.5" aria-label={p.peer.refresh}
          title={p.peer.refresh} disabled={result === "loading"} onClick={inspect}>
          <ArrowPathIcon className={`size-5 ${result === "loading" ? "motion-safe:animate-spin" : ""}`} aria-hidden />
        </button>
        <button type="button" className="hud-btn !p-2.5" aria-label={t.core.dashboard.close} onClick={onClose}>
          <XMarkIcon className="size-5" aria-hidden />
        </button>
      </div>
      <div className="grid items-center gap-3 py-4 @min-[38rem]:grid-cols-2">
        <div className="flex min-w-0 items-center gap-3">
          <AvatarBadge square size="lg" name={name} seed={player.username} src={player.avatarUrl} className="shrink-0" />
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 text-base">
              <Link href={`/players/${encodeURIComponent(player.username)}`} className="font-semibold [overflow-wrap:anywhere] hover:text-amber hover:underline">@{player.username}</Link>
              <span className="ammo-counter text-amber">#{player.position}</span>
            </p>
            <span className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wide text-zinc-300">
              <EyeIcon className="size-4 text-amber" aria-hidden />{p.peer.readOnly}
            </span>
          </div>
        </div>
        {result && typeof result === "object" && <MoodMeter {...effectMood(result.statuses)} />}
      </div>
      {children}
      {result && typeof result === "object"
        ? <PeerContents bag={result} />
        : <p role={result === "error" ? "alert" : "status"} className="border border-dashed border-dim/40 p-5 text-center text-zinc-300">
            {result === "error" ? p.peer.error : result === "loading" ? p.peer.loading : p.peer.unavailable}
          </p>}
    </>
  );
}
