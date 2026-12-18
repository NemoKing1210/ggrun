import { memo, useId } from "react";
import type { BoardTheme } from "@/lib/engine/types";
import { landscapes, type Landscape } from "../adventure/layout";
import type { layoutField } from "./layout";
import { Accent, Landmark, Outpost, Scenery } from "./Landmark";
import styles from "./RouteField.module.css";

type World = ReturnType<typeof layoutField>;
type Panel = World["terrain"][number];

// Centres and available space between roads, in the lanes' 1000 × 710 coordinates.
type Slot = [x: number, y: number, width: number, height?: number];
type Clearing = { landmark: Slot; outpost: Slot; scenery: Slot[]; accents: Slot[] };
const clearings: Clearing[] = [
  {
    landmark: [409, 410, 342, 166], outpost: [762, 173, 194, 125],
    scenery: [[109, 405, 86], [175, 423, 106], [239, 405, 59], [663, 183, 75], [886, 171, 90],
      [641, 427, 63], [753, 403, 112], [830, 438, 83], [182, 634, 87], [865, 594, 92]],
    accents: [[173, 125, 62], [468, 228, 66], [693, 454, 60], [696, 614, 81]],
  },
  {
    landmark: [660, 463, 336, 230], outpost: [232, 415, 198, 123],
    scenery: [[141, 174, 123], [823, 153, 114], [485, 510, 75], [869, 408, 101], [910, 541, 70]],
    accents: [[220, 199, 61], [743, 197, 72], [148, 458, 59], [835, 545, 74], [535, 395, 62]],
  },
  {
    landmark: [676, 294, 340, 166], outpost: [231, 523, 191, 131],
    scenery: [[170, 92, 81], [222, 302, 81], [361, 310, 97], [869, 312, 86], [115, 549, 82],
      [350, 543, 70], [551, 603, 79], [804, 476, 62]],
    accents: [[292, 108, 72], [150, 326, 77], [444, 328, 72], [809, 254, 61], [360, 595, 65], [766, 590, 58]],
  },
  {
    landmark: [325, 244, 342, 230], outpost: [211, 531, 182, 127],
    scenery: [[133, 156, 79], [519, 294, 82], [746, 291, 133], [847, 254, 66], [841, 510, 98]],
    accents: [[109, 299, 68], [491, 158, 53], [671, 336, 52], [318, 482, 54], [769, 558, 55]],
  },
];
const smallClearings: Clearing[] = [
  {
    landmark: [235, 156, 352, 235], outpost: [806, 401, 241, 161],
    scenery: [[467, 196, 125], [503, 105, 76], [100, 397, 131], [204, 417, 102], [474, 551, 170],
      [591, 596, 104], [681, 460, 92], [862, 594, 94], [897, 321, 78]],
    accents: [[211, 320, 91], [451, 458, 79], [695, 274, 84], [740, 563, 112]],
  },
  {
    landmark: [230, 554, 352, 235], outpost: [764, 229, 245, 163],
    scenery: [[116, 324, 121], [462, 136, 154], [905, 313, 102], [442, 546, 110], [806, 432, 141]],
    accents: [[221, 357, 91], [570, 181, 79], [854, 99, 77], [698, 382, 86], [448, 626, 71]],
  },
  {
    landmark: [770, 554, 352, 235], outpost: [279, 147, 267, 155],
    scenery: [[111, 223, 114], [458, 171, 129], [881, 344, 134], [136, 413, 125], [467, 566, 76],
      [550, 525, 104], [748, 252, 86]],
    accents: [[299, 266, 91], [529, 241, 85], [225, 445, 103], [494, 633, 89], [772, 359, 103]],
  },
  {
    landmark: [765, 156, 352, 235], outpost: [188, 403, 242, 188],
    scenery: [[501, 177, 141], [556, 523, 112], [843, 369, 157], [143, 574, 103], [306, 536, 72]],
    accents: [[214, 287, 72], [479, 288, 64], [766, 442, 59], [417, 570, 81], [208, 610, 56]],
  },
];
const ground = {
  "pine-pass": "#477952", quarry: "#a16b40", wetlands: "#39786a", waterfront: "#326b86",
  elderwood: "#385348", forge: "#724b43", moonmarsh: "#454765", citadel: "#485878",
};
const coast = "M18 45H40V22H164V14H282V24H535V14H765V22H952V34H980V165H970V250H981V421H973V496H982V658H959V683H801V696H682V685H436V696H200V685H43V666H19V521H29V390H18V266H26V165H18Z";

// Each biome has a different silhouette beneath the roads. These layers turn with
// the island in portrait, while the sprites and the ripples stay upright.
function Relief({ landscape }: { landscape: Landscape }) {
  if (landscape === "pine-pass") return <>
    <path fill="#558858" d="M7 64h12v-5h8v-7h19v-4h22v-5h11v-6h11v-3h26v6h-8v5H94v7H74v4H59v6H41v6H20v4H7ZM83 106h11v-5h14v-5h9v-9h12v-8h11v-5h29v11h-15v5h-24v6h-8v7h-14v5H83Z" />
    <path fill="#376a48" d="M7 34V12h18V8h27v4h20v4h15v6H70v6H56v5H43v6H28v5H14v5H7ZM6 92V76h7v-5h13v3h15v8h14v5H35v7H19v-2ZM115 132v-8h14v-5h9v-6h7v-5h11v-8h12V89h12v-9h12v49h-20v6h-23v-3Z" />
    <path fill="#285944" d="M9 33V17h20v-6h18v5h15v6H50v4H32v6H19v4H9ZM147 128v-6h9v-5h12v-8h8v-9h14v24h-21v4ZM12 89V79h9v-4h8v6h8v4H27v4Z" />
    <path fill="#75a45b" d="M6 105h15v-4h12v-5h16v3h-6v4H29v5H16v4H6ZM117 69h6v-8h18v-6h15v-6h9v-6h11v-7h16v9h-11v8h-12v7h-16v6h-17v6h-19Z" />
    <path fill="#31755b" d="M65 94h22v-5h18v-5h13v-9h9v-7h20v-4h12v-9h14v-8h11v-6h10v13h-12v5h-13v8h-10v7h-23v5h-8v8h-12v5h-15v5H82v3H65Z" />
    <path fill="#419487" d="M72 94h19v-4h16v-5h12v-9h9v-7h21v-4h12v-9h14v-8h11v-5h8v7h-15v8h-13v9h-12v4h-21v7h-7v9h-14v4H99v4H81v3h-9Z" />
    <path fill="#82b895" d="M87 95h9v1h-9zM111 86h5v1h-5zM120 80h4v1h-4zM136 69h7v1h-7zM165 58h4v1h-4zM181 50h6v1h-6Z" />
  </>;
  if (landscape === "quarry") return <>
    <path fill="#864b37" d="M8 135V71h8v-5h16v5h12v5h15v4h12v7h9v11h7v6h14v5h9v8h10v8h9v10h-23v-3H39v3ZM98 7h44v3h22V7h22v7h7v39h-11v-6h-15v-7h-12v-5h-18v-4h-8v-8h-13v-7H98Z" />
    <path fill="#b9703d" d="M8 133V76h14v-5h8v5h11v5h14v4h12v7h9v11h7v6h15v6h9v8h11v8H29v2ZM105 9h30v4h35v-3h18v6h4v31h-9v-5h-14v-7h-12v-5h-18v-4h-7v-8h-14v-5h-13Z" />
    <path fill="#d08a4e" d="M8 77h14v-5h8v5h10v2H28v-4h-5v4H8zM43 81h12v4h9v2H52v-4h-9zM68 92h8v11h5v2h-7V94h-6zM83 109h14v2H83zM100 115h7v8h11v2h-13v-7h-5zM133 18h4v7h12v2h-16zM166 35h8v2h-8zM182 42h10v2h-10Z" />
    <path fill="#8f4c33" d="M9 130V89h19v5h16v6h9v7h9v7h19v6h9v8H42v2ZM148 16h31v-4h8v6h4v15h-9v-6h-22v-4h-12Z" />
    <path fill="#b16940" d="M10 128V96h16v5h14v6h9v6h9v7h16v5H31v3ZM158 19h26v3h-26zM7 25h12v-4h19v6h5v9h-7v7H22v-3H7ZM147 80h15v-7h12v-6h17v17h-10v4h-26v6h-8Z" />
    <path fill="#d8995b" d="M9 95h16v2H9zM39 106h9v2h-9zM51 112h7v6h-2v-4h-5zM7 24h12v-4h12v2H21v4H7zM152 79h10v-7h11v2h-9v7h-12Z" />
  </>;
  if (landscape === "wetlands") return <>
    <path fill="#4a845f" d="M8 118V78h10v-5h14v4h17v6h15v7h12v19H65v7H47v9H27v-7ZM92 7h49v4h17V7h30v8h4v37h-11v5h-21v-5h-17v-6h-17v-7h-12V28h-9V16H92Z" />
    <path fill="#31695a" d="M6 40V18h15v-7h25v5h13v7h20v5h11v7H68v5H51v5H30v-5ZM73 132v-11h14v-6h10v-7h16v-7h14v-9h11v-4h16V78h17v-7h20v61Z" />
    <path fill="#2a605c" d="M7 26h15v9h15v7h13v7h17v6h29v-7h19v5h22v5h-13v6h-20v5H83v-5H71v4H53v-5H33v-7H18v-8H7ZM78 135v-7h13v-10h11v-10h14v-5h14v-8h16v-9h14v-6h17v-8h16v16h-11v6h-14v8h-20v9h-16v7h-19v5h-10v12Z" />
    <path fill="#377f7b" d="M7 30h12v10h15v6h15v5h17v7h28v-2h10v4H91v3H80v-2H67v3H54v-5H35v-6H20v-8H7ZM89 134v-6h6v-9h11v-8h14v-5h12v-8h16v-9h16v-6h16v-7h13v8h-14v6h-14v8h-20v9h-16v6h-17v5h-11v16Z" />
    <path fill="#66a16c" d="M9 83h13v-4h14v2H24v4H9zM47 86h8v3h11v8h-3v-6h-9v-3h-7zM53 109h12v2H53zM123 35h12v5h11v3h-14v-6h-9zM162 46h13v2h-13zM135 118h10v-4h15v3h-13v4h-12Z" />
  </>;
  return <>
    <path fill="#285775" d="M7 87V67h17v-6h23v5h11v8h20v7h14v13h27v6h19v8h26v6h28v13h-21v7h-37v-3H83v4H65v-10H53v-9H41v-7H27v-8H15V87ZM118 10h52V7h20v5h3v48h-13v6h-17v-9h-13V47h-11V35h-16V23h-5Z" />
    <path fill="#224e6a" d="M17 81h15v-9h19v8h20v6h11v12h17v7h15v5h23v6h15v10h-48v5H75v-13H61v-7H47v-8H32v-9H17ZM144 15h43v35h-21v-8h-10V30h-12Z" />
    <path fill="#3c858f" d="M7 60V11h6V7h23v7h12v6h14v7h21v6h10v7h12v10H92v7H75v-4H61v-5H49v-7H30v6H19v13ZM136 89h12v-6h15v-6h12v-7h17v35h-16v-5h-23v-4h-17ZM7 128v-21h17v6h12v7h14v12H29v-4Z" />
    <path fill="#62a499" d="M7 45V13h13V9h11v8h13v6h14v7h21v6h11v7H75v-4H55v-5H29v5H16v6ZM155 89h10v-7h14v-6h14v17h-21v-4ZM8 124v-10h11v6h11v4Z" />
    <path fill="#b6ae7d" d="M7 36V14h10v6h14v6h13v4H22v6ZM176 86v-5h9v-3h7v11h-6v-3Z" />
    <path fill="#647b6c" d="M7 31V17h6v7h13v4h-7v3ZM186 81h6v4h-6Z" />
    <path fill="#8ac4be" d="M14 37h7v1h-7zM32 30h11v1H32zM48 33h6v1h-6zM65 39h9v1h-9zM166 81h9v1h-9zM178 87h6v1h-6zM10 111h6v1h-6Z" />
  </>;
}

// Group the little flecks of light into a single path rather than a node per blade of grass.
function texture(landscape: Landscape, index: number, portrait: boolean) {
  const motifs = landscape === "waterfront" ? ["h22v3h-22zm9 6h8v2h-8z", "h11v3h-11z", "h14v3h-14zm19 0h7v3h-7z"]
    : landscape === "quarry" ? ["h5v4h-5zm11 3h8v4h-8z", "h13v3h-13z", "h6v4h-6zm4-3h4v3h-4z"]
    : landscape === "wetlands" ? ["h14v3h-14zm9 5h10v2h-10z", "h8v3h-8z", "v-8h3v8zm6-6h3v6h-3z"]
    : ["v-6h3v6zm7 0v-10h3v10zm7 0v-4h3v4z", "h7v4h-7z", "h4v4h-4zm8 3h6v3h-6z"];
  return Array.from({ length: 135 }, (_, i) => {
    const x = 49 + (i * 197 + index * 313) % 876;
    const y = 47 + (i * 83 + i * i * 4) % 611;
    return `M${portrait ? y : x} ${portrait ? x : y}${motifs[i % motifs.length]}`;
  }).join("");
}

function Island({ panel, index, dense, portrait }: {
  panel: Panel; index: number; dense: boolean; portrait: boolean;
}) {
  const { landscape, width, height } = panel;
  const { landmark, outpost, scenery, accents } = (dense ? clearings : smallClearings)[index];
  const id = useId();
  const sx = (portrait ? height : width) / 1000;
  const sy = (portrait ? width : height) / 710;
  // Only transpose the ground in portrait. Keep landmarks upright with square pixels.
  function slot([u, v, dw, dh = dw * .85]: Slot) {
    const left = (u - dw / 2) * sx;
    const top = (v - dh / 2) * sy;
    return portrait ? { x: top, y: left, width: dh * sy, height: dw * sx }
      : { x: left, y: top, width: dw * sx, height: dh * sy };
  }
  const tiny = Math.min(width, height) < 218;
  return (
    <svg aria-hidden className={styles.paint} shapeRendering="crispEdges">
      <g transform={portrait ? `matrix(0 ${sx} ${sy} 0 0 0)` : `scale(${sx} ${sy})`}>
        <path d={coast} stroke="#2b687d" strokeWidth="23" />
        <path d={coast} stroke="#559695" strokeWidth="13" />
        <path d={coast} stroke="#a4bd94" strokeWidth="5" fill={ground[landscape]} />
        <g transform="scale(5)"><Relief landscape={landscape} /></g>
      </g>
      <g transform={portrait ? `scale(${sy} ${sx})` : `scale(${sx} ${sy})`}>
        <defs><path id={`${id}-flecks`} d={texture(landscape, index, portrait)} /></defs>
        <use href={`#${id}-flecks`} x="2" y="3" fill="#132f34" opacity=".24" />
        <use href={`#${id}-flecks`} fill="#fff1b7" opacity=".28" />
      </g>
      <svg {...slot(landmark)} viewBox="0 0 64 36">
        <Landmark landscape={landscape} />
      </svg>
      <svg {...slot(outpost)} viewBox="0 0 48 24">
        <Outpost landscape={landscape} />
      </svg>
      <defs>
        <symbol id={`${id}-scene`} viewBox="0 0 24 16"><Scenery landscape={landscape} /></symbol>
        {!tiny && <symbol id={`${id}-accent`} viewBox="0 0 24 16"><Accent landscape={landscape} /></symbol>}
      </defs>
      {scenery.map(place => <use key={place[0]} href={`#${id}-scene`} {...slot(place)} />)}
      {!tiny && accents.map(place => <use key={place[0]} href={`#${id}-accent`} {...slot(place)} />)}
    </svg>
  );
}

export const Terrain = memo(function Terrain({ theme, world }: { theme: BoardTheme; world: World }) {
  const atlas = theme === "expedition" && world.four && (world.forks.length > 0 ||
    world.regions.every(r => r.to - r.from === 5));
  return <div aria-hidden className={styles.terrain}>
    {world.terrain.map((panel, i) => {
      const { from, landscape, x, y, width, height } = panel;
      const index = landscapes[theme].findIndex(name => landscape === name);
      const paint = theme === "expedition"
        ? { backgroundImage: "url(/adventure/overworld.webp)", backgroundSize: "200% 200%",
          backgroundPosition: `${index % 2 * 100}% ${index > 1 ? 100 : 0}%` }
        : { backgroundImage: `url(/adventure/${landscape}.webp)`, backgroundSize: "cover", backgroundPosition: "center" };
      return <div key={from} className={styles.region} style={{ left: x, top: y, width, height, background: atlas ? undefined : ground[landscape] }}>
        {atlas ? <Island panel={panel} index={i} dense={!!world.forks.length} portrait={world.portrait} /> :
          <div className={styles.scenery} style={paint} />}
      </div>;
    })}
  </div>;
});
