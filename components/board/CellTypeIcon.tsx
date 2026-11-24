import {
  ArrowsRightLeftIcon, BoltIcon, FireIcon, FlagIcon, GiftIcon, PuzzlePieceIcon, SignalIcon, TrophyIcon,
} from "@heroicons/react/24/outline";
import type { BoardCell } from "@/db/schema";

export function CellTypeIcon({
  type,
  className,
}: {
  type: BoardCell["cellType"];
  className?: string;
}) {
  const cls = className ?? "size-3.5";
  switch (type) {
    case "start":
      return <FlagIcon className={cls} aria-hidden />;
    case "finish":
      return <TrophyIcon className={cls} aria-hidden />;
    case "penalty":
      return <FireIcon className={cls} aria-hidden />;
    case "bonus":
      return <GiftIcon className={cls} aria-hidden />;
    case "teleport":
      return <ArrowsRightLeftIcon className={cls} aria-hidden />;
    case "event":
      return <BoltIcon className={cls} aria-hidden />;
    case "custom":
      return <PuzzlePieceIcon className={cls} aria-hidden />;
    default:
      return <SignalIcon className={cls + " opacity-40"} aria-hidden />;
  }
}
