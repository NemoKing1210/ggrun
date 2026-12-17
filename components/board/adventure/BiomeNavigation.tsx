import { UserIcon } from "@heroicons/react/24/solid";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import type { MapSector } from "./layout";
import { BiomeIcon } from "./BiomeIcon";
import styles from "./AdventureMap.module.css";

export function BiomeNavigation({ sectors, activeIndex, player, onSelect }: {
  sectors: readonly MapSector[];
  activeIndex: number;
  player?: { name: string; position: number };
  onSelect: (index: number) => void;
}) {
  const { t } = useI18n();
  const labels = t.board.adventure;
  const biomes = sectors.flatMap((sector, i) =>
    sector.landscape === sectors[i - 1]?.landscape ? [] : [{ landscape: sector.landscape, first: i }]);
  if (biomes.length < 2) return null;

  return <nav aria-label={labels.biomes} className={styles.biomes}>
    {biomes.map(({ landscape, first }, i) => {
      const last = (biomes[i + 1]?.first ?? sectors.length) - 1;
      const from = sectors[first].stops[0].cell.position;
      const to = sectors[last].stops.at(-1)!.cell.position;
      const cells = from === to ? format(labels.cell, { n: from }) : format(labels.range, { from, to });
      const hasPlayer = player && player.position >= from && player.position <= to;
      const playerLabel = hasPlayer ? format(labels.playerAt, { name: player.name, n: player.position }) : undefined;
      return <button type="button" key={first} data-biome={landscape}
        title={`${labels.landscapes[landscape]} · ${cells}`}
        aria-current={activeIndex >= first && activeIndex <= last ? "location" : undefined}
        onClick={() => onSelect(first)}>
        <BiomeIcon landscape={landscape} className={styles.biomeIcon} />
        <span className={styles.biomeText}><strong>{labels.landscapes[landscape]}</strong><small>{cells}</small></span>
        {playerLabel && <span className={styles.playerBiome} title={playerLabel}>
          <UserIcon aria-hidden="true" /><span className="sr-only">{playerLabel}</span>
        </span>}
      </button>;
    })}
  </nav>;
}
