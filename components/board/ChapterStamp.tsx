import type { RouteChapter } from "@/lib/engine/board/milestones";
import { BiomeIcon, biomeColor } from "./adventure/BiomeIcon";
import { landscapes } from "./adventure/layout";

/** Chapter credit is cosmetic. Pair the seal with a text label in its host control. */
export function ChapterStamp({ chapter }: { chapter: RouteChapter }) {
  const landscape = landscapes[chapter.theme][chapter.slot];
  return (
    <span aria-hidden className="relative inline-grid size-9 shrink-0 -rotate-6 place-items-center"
      style={{ color: biomeColor[landscape] }}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 size-full" fill="none" stroke="currentColor">
        <path strokeWidth="1.5" d="M8 2h20l6 6v20l-6 6H8l-6-6V8Z" />
        <path strokeDasharray="2 2" d="M9 5h18l4 4v18l-4 4H9l-4-4V9Z" />
      </svg>
      <BiomeIcon landscape={landscape} className="size-5" />
    </span>
  );
}
