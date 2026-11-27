import type { Landscape } from "./layout";

export const biomeColor: Record<Landscape, string> = {
  "pine-pass": "#afc486", elderwood: "#afc486",
  quarry: "#edb478", forge: "#edb478",
  wetlands: "#89d2c8", moonmarsh: "#89d2c8",
  waterfront: "#88c5e9", citadel: "#c5b1e7",
};

// Cartographic symbols stay legible beside the route even without biome colours.
const symbols: Record<Landscape, string> = {
  "pine-pass": "M7 3 2.5 10H5l-3.5 6h11L9 10h2.5L7 3Zm0 13v4m9-17-3.5 6h2l-2 4h3L13 17h9l-3-5h2l-3-4h1.5L16 3Z",
  quarry: "m2 19 6-10 3 4 4-9 7 15H2Zm8-4h4v-3h4m-5 5h5",
  wetlands: "M6 16V6m0 4L3 7m9 10V4m0 8 3-4m3 8V7M5 4h2v4H5zm6-2h2v5h-2zm6 3h2v4h-2zM2 19q2.5-2 5 0t5 0 5 0 5 0",
  waterfront: "M3 18V6h3v11m12 0V6h3v12M6 8l6 3 6-3m-6 3v6M2 20q2.5-2 5 0t5 0 5 0 5 0",
  elderwood: "M12 3c-3.5 0-5.5 2.3-5.5 5-2.4.2-4 1.9-4 4.2C2.5 15 5 17 8 16.5c2 .8 5.8.8 8 0 3 .5 5.5-1.6 5.5-4.3 0-2.3-1.6-4-4-4.2C17.5 5.3 15.5 3 12 3Zm0 18v-9m0 4-3-2m3 1 3-3m-5 9h4",
  forge: "M3 9h11V6h6v4l-5 3H9l-4-2-2-2Zm7 4c1 2 1 4-1 5l-3 2h13l-3-2c-2-1-2-3-1-5",
  moonmarsh: "M18 3a7.6 7.6 0 0 0-5 11.8A7.8 7.8 0 0 1 18 3ZM3 18v-6m0 3 3-3m12 5 2-5m-1 3-2-2M2 20q2.5-2 5 0t5 0 5 0 5 0",
  citadel: "M3 20V6h3v3h3V6h6v3h3V6h3v14H3Zm6 0v-4a3 3 0 0 1 6 0v4M10 6V3h4v3",
};

export function BiomeIcon({ landscape, className }: { landscape: Landscape; className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" className={className} style={{ color: biomeColor[landscape] }}>
    <path d={symbols[landscape]} />
  </svg>;
}
