import type { Landscape } from "../adventure/layout";

function Pine({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <path fill="#183c37" d="M5 0h1v2h1v2h1v2H7v1h2v2H8v1h2v2H6v2H4v-2H0v-2h2V9H1V7h2V6H2V4h1V2h2Z" />
    <path fill="#347050" d="M4 1h1v3h1v2H4v1h2v1h1v1H4v1h2v1H1v-1h1V9h1V8H2V7h1V6h1V5H3V3h1Z" />
    <path fill="#8bb55c" d="M4 1h1v3H4zM3 4h1v1H3zM2 7h1V6h2v1H4v1H2zM1 10h2v1H1z" />
  </g>;
}

function Pass() {
  return <>
    <path fill="#264939" d="M2 26h6v-5h7v-4h39v4h5v4h4v4H49v2H13v-2H2Z" />
    <path fill="#354d5a" d="M5 24v-3h4v-4h4v-3h2v-3h3V8h2V6h3V3h2V1h4v3h2v3h3v3h2v2h2v-2h3V8h2V6h4v3h3v4h3v4h2v3h3v4Z" />
    <path fill="#6a8283" d="M6 22h3v-4h4v-4h3v-3h3V8h4V4h4v7h-2v5h-3v2h-4v3h-3v2H6ZM25 20v-3h2v-5h2v4h2v2h3v2ZM31 23v-3h3v-2h2v-4h4v-3h3V8h3v6h-2v2h-2v4h-3v3Z" />
    <path fill="#a3b7aa" d="M10 19h2v-3h3v-3h4v-3h4v3h-2v2h-2v2h-4v2h-2v2h-3ZM36 20h2v-4h3v-4h2v3h-1v3h-2v2Z" />
    <path fill="#b9d1d1" d="M16 12h2V9h2V6h3V3h2V1h4v3h2v3h3v3h2v3h-3v-2h-3V9h-3V7h-2v4h-4v-1h-2v2ZM39 13v-3h2V8h2V6h4v3h3v4h-2v-2h-4v2Z" />
    <path fill="#fff9df" d="M16 12h2V9h2V6h3V3h2V1h3v4h-2v2h-2v2h-3v1h-2v2ZM39 12v-2h2V8h2V6h3v3h-2v2h-2v1Z" />
    <path fill="#3a967f" d="M15 24h36v5h-6v2h-5v2H24v-2h-6v-3h-3Z" />
    <path fill="#8ac4ae" d="M19 25h23v1H19zM22 28h10v1H22zm14 1h9v1h-9ZM22 32h6v1h-6zM31 34h6v1h-6Z" />
    {/* Broken snow lines, scree and a cascade between the two summits. */}
    <g transform="scale(.5)">
      <path fill="#536b75" d="M56 16h3v3h4v4h3v3h4v4h-3v-2h-4v-3h-5v-3h-2zM91 23h3v4h4v4h4v5h-3v-3h-6v-3h-2zM36 42h7v-4h3v5H36zM84 43h6v-7h2v5h4v3H84z" />
      <path fill="#d0dfcc" d="M26 32h4v2h-4zM32 29h5v-3h4v2h-2v3h-7zM48 22h2v2h-2zM60 17h3v2h-3zM70 31h4v-4h5v3h-3v3h-6zM84 25h3v3h-3zM92 21h2v2h-2z" />
      <path fill="#24796e" d="M55 45h11v10h-9v-5h-2zM43 57h18v2H43zM68 62h11v2H68zM83 51h9v2h-9z" />
      <path fill="#5bafba" d="M65 34h6v4h-4v4h-4v11h-7V41h4v-3h5z" />
      <path fill="#dbf2d9" d="M65 34h4v1h-4zM61 39h4v1h-4zM56 42h5v1h-3v8h-2zM60 46h1v7h-1zM52 54h4v-2h3v2h5v1H52zM74 57h9v1h-9zM54 61h5v1h-5z" />
    </g>
    <Pine x={3} y={14} /><Pine x={9} y={18} /><Pine x={52} y={13} /><Pine x={46} y={18} />
  </>;
}

function Quarry() {
  return <>
    <path fill="#76442f" d="M0 29h5v-6h5v-8h4v-2h4v-3h5V6h4V4h8V2h5v3h4v4h5v3h4v8h2v4h5v4h4v3H0Z" />
    <path fill="#c36335" d="M11 22v-6h3v-3h4v-3h5V7h5V4h6v5h-3v4h5V8h4v2h5v4h6v8ZM2 28h4v-4h4v5H2Zm51-3h3v2h4v2h-7Z" />
    <path fill="#eba45c" d="M6 26v-3h4v2H8v1ZM14 13h5v-3h4V6h4V4h7v2h-5v2h-3v3h-4v2h-4v2h-4ZM34 4V2h5v3h-2V4Zm3 6h5v2h3v2h-8ZM52 24h4v2h-4Z" />
    <path fill="#402c2a" d="M3 31h58v2H3zm6 2h7v2H9zm20 0h7v2h-7zm19 0h7v2h-7ZM13 13h38v5h-2v4h-2v5h-4v4h-7v-4h-9v4h-7v-4h-3v-5h-2v-4h-2Z"/>
    <path fill="#a17553" d="M16 17h32v4h-2v4H18v-4h-2Z" />
    <path fill="#dda969" d="M16 17h21v2H16zm2 5h19v1H18Z" />
    <path fill="#6d4c43" d="M16 20h32v2H16zm21-3h11v3H37zm0 5h9v3h-9Z" />
    <path fill="#423839" d="M21 16h4v10h-4zm18 0h4v10h-4Z" />
    <path fill="#9b9383" d="M14 14h36v2H14zm8 4h1v6h-1zm18 0h1v6h-1zM21 28h4v2h-4zm17 0h4v2h-4ZM5 31h14v1H5zm25 0h9v1h-9Z" />
    <path fill="#e2d5a9" d="M14 14h20v1H14zm21 0h4v1h-4ZM22 18h1v1h-1zm18 0h1v1h-1Z" />
    <g transform="scale(.5)">
      <path fill="#94412d" d="M34 26v-5h7v-3h4v5h6v-4h4v7zM69 25v-6h5v4h8v3H69zM90 20h4v2h6v4h-5v-2h-5z" />
      <path fill="#f3b638" d="M43 24h4v-4h5v-3h6v5h-6v3h-9zM59 14v-4h7v2h4v4h-7v-2zM75 26v-4h5v-5h9v2h3v4h-7v3zM101 51h6v2h-6z" />
      <path fill="#fff2a6" d="M44 21h3v-2h4v2h-4v2h-3zM60 10h6v2h-6zM78 20h3v-3h5v2h-4v3h-4zM71 23h2v2h-2zM30 46h4v2h-4z" />
      <path fill="#503833" d="M31 35h9v1h-9zM55 39h8v-1h5v2H55zM54 48h11v1H54zM86 46h5v2h-5zM38 61h13v-1h2v-3h-2v-3H40v2h-2zM73 61h13v-1h2v-3h-2v-3H75v2h-2z" />
      <path fill="#b9ac8e" d="M42 56h6v4h-6zM77 56h6v4h-6zM53 34h14v1H53zM31 28h9v1h-9zM82 34h4v1h-4z" />
    </g>
  </>;
}

function Reeds({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <path fill="#224842" d="M1 10V4h1v3h1V2h1v6h1V6h2V3h1v5h1V5h2v5Z" />
    <path fill="#a2b951" d="M0 6h1v2h1v2H1V9H0ZM5 9V6h1V5h1v2H6v2ZM9 8V5h1v3Z" />
    <path fill="#e99f5c" d="M3 0h1v3H3zm4 1h1v3H7Z" />
  </g>;
}

function Marsh() {
  return <>
    <path fill="#205751" d="M0 29h7v-3h49v2h7v3h-9v2H37v2H18v-2H6v-2H0Z" />
    <path fill="#63a792" d="M4 30h18v1H4zm26 0h12v1H30zm13 3h7v1h-7ZM11 34h9v1h-9Zm15-1h8v1h-8Z" />
    <path fill="#392f2a" d="M14 29v-2h4v-2h4v-2h1v-5h-3v-2h-3v-6h4v4h4v2h2v-2h4v-3h4v6h-3v2h-3v6h2v2h6v2Z" />
    <path fill="#836039" d="M19 27h3v-2h2v-8h-2v-2h3v2h2v2h-1v5h-1v2h-2v1Zm9-11h3v-2h2v2h-2v1h-3Z" />
    <path fill="#1e483c" d="M5 22V10h2V8h3V5h5V3h7V1h10v2h5v2h5v3h3v4h2v10h-2v-6h-2v9h-2v-4h-2v-7h-3v5h-2v-6h-5v2h-4v-3h-5v2h-4v6h-2v-4h-2v8h-2v-8H7v6Z" />
    <path fill="#5b883e" d="M5 19v-9h2V8h3V5h5V3h7V1h10v2h5v2h5v3h2v4h2v5h-2v-4h-2v7h-2v-8h-3v-2h-2v5h-1v-4h-3V9h-2v3h-5v-2h-4V9h-3v4h-3v2h-1v-4h-2v9H9v-6H7v5Z" />
    <path fill="#a5b84f" d="M6 14v-4h2V8h3V5h4V3h7V1h8v2h-5v2h-6v2h-4v2h-4v2H8v3ZM21 9V7h5V5h6v2h-4v2ZM36 7h3v2h2v5h-1v-4h-4Z" />
    <Reeds x={3} y={19} /><Reeds x={48} y={16} /><Reeds x={51} y={20} />
    <path fill="#89ad51" d="M9 32h8v1H9zm25-1h8v1h-8zm5-1h8v2h-8zm9 4h9v1h-9Z" />
    <path fill="#dfa199" d="M38 27h2v1h3v-1h2v2h-2v1h-4v-1h-1Z" />
    <path fill="#fee2b8" d="M40 26h2v2h-2z" />
    <g transform="scale(.5)">
      <path fill="#377045" d="M26 23h4v-5h8v-4h5v3h-3v4h-7v9h-3v-7zM47 23v-5h6v-3h7v-2h6v2h-3v4h-6v3h-5v4h-5zM67 20h6v5h3v6h-3v-5h-6z" />
      <path fill="#bed565" d="M14 23v-5h4v-3h3v2h-2v4h-3v2zM22 12h6v-2h7v2h-6v2h-7zM41 6h4V4h7v2h-6v2h-5zM48 15h4v1h-4zM63 9h4v2h-4zM78 18h3v4h-2v-2h-1z" />
      <path fill="#779746" d="M17 29h2v9h-1v6h-2v-8h1zM24 33h2v6h-2zM28 34h2v11h-2zM66 27h2v8h-2zM80 29h2v10h-2zM88 32h2v13h-2z" />
      <path fill="#ecc177" d="M48 36h2v5h-2zM46 47h2v4h-2zM41 54h3v1h-3z" />
      <path fill="#f8e689" d="M8 32h2v2H8zM36 42h2v2h-2zM67 46h2v2h-2zM73 40h2v2h-2zM97 21h2v2h-2z" />
    </g>
  </>;
}

function Harbor() {
  return <>
    <path fill="#22415a" d="M4 29h3v-4h5v-2h6v-3h4v-3h5V11h-2V9h2V5h2V3h3V0h1v3h3v2h2v4h2v2h-2v6h1v4h6v-6h5v6h3v4h4v4h4v2h-8v2H14v-2H4Z" />
    <path fill="#c74a34" d="M25 25v-6h2v-8h11v8h2v6ZM27 6V5h2V3h7v2h2v1ZM43 20h3v-2h4v2h2v2h-9Z" />
    <path fill="#ef7c4a" d="M28 11h2v3h-2zm-2 8h3v4h-3zm3-15h4v1h-4Z" />
    <path fill="#f3e5c4" d="M27 14h11v5H27zm-2 9h15v4H25zm19-1h7v4h-7Z" />
    <path fill="#9d9990" d="M34 14h4v5h-4zm1 9h5v4h-5zm13-1h3v4h-3Z" />
    <path fill="#273640" d="M30 22h3v5h-3zm1-7h1v2h-1zm14 8h1v2h-1Z" />
    <path fill="#f6b953" d="M28 7h9v2h-9ZM16 7h9v1h-9zm-6 0h4v1h-4zm30 0h9v1h-9zm11 0h4v1h-4Z" />
    <path fill="#fff9cd" d="M31 6h3v3h-3Z" />
    <path fill="#586b70" d="M8 28h4v-4h6v-3h6v5h4v1h14v-2h7v1h6v2h3v2h-8v1H16v-1H8Z" />
    <path fill="#9cab94" d="M9 26h3v-2h7v-2h4v2h-3v2h-6v2H9zm14 2h7v1h-7zm18-1h5v1h-5Zm10 0h3v1h-3Z" />
    <path fill="#7dafb0" d="M3 31h9v1H3zm14 2h14v1H17zm20 1h8v1h-8zm12-3h11v1H49Z" />
    <g transform="scale(.5)">
      <path fill="#253b47" d="M50 20v-4h2v3h5v-2h1v2h12v-2h1v2h6v-3h2v5H50zM62 23h3v4h-3zM61 40h3v4h-3zM96 35h3v5h-3zM94 46h4v3h-4zM27 58h13v-4h4v5H27zM76 57h5v2h-5z" />
      <path fill="#f7c362" d="M58 14h3v2h-3zM68 14h3v2h-3zM62 31h2v2h-2zM90 46h2v2h-2zM95 46h2v2h-2z" />
      <path fill="#ad4436" d="M68 22h8v6h-8zM70 38h9v8h-9zM95 40h8v3h-8z" />
      <path fill="#e3dfc5" d="M32 32h3v2h4v-2h3v1h-2v2h-6v-2h-2zM17 26h3v2h3v-2h3v1h-2v2h-5v-2h-2zM102 25h4v2h4v-2h4v1h-3v2h-6v-2h-3zM30 59h6v1h-6zM44 47h4v1h-4zM85 54h3v1h-3zM59 67h18v1H59z" />
    </g>
  </>;
}

/** A second stop in the landscape, drawn on a 48 × 24 grid. */
export function Outpost({ landscape }: { landscape: Landscape }) {
  if (landscape === "pine-pass") return <>
    <path fill="#31533b" d="M1 18h5v-2h14v-3h16v3h9v3h3v2H34v2H13v-2H1Z" />
    <Pine x={3} y={5} /><Pine x={34} y={4} /><Pine x={39} y={8} />
    <path fill="#432f28" d="M10 14h2v-2h2v-2h2V8h2V6h9V3h4v5h2v2h2v2h2v2h2v2h-4v5H12v-5h-2Z" />
    <path fill="#b56634" d="M13 15h2v-2h2v-2h2V9h2v2h2v2h2v2h2v5H13Z" />
    <path fill="#76442d" d="M13 16h14v1H13zm0 2h14v1H13zm15-2h6v4h-6Z" />
    <path fill="#b73e27" d="M21 7h8v1h2v2h2v2h2v2h2v1H29v-2h-2v-2h-2V9h-2V8h-2Z" />
    <path fill="#e27b3f" d="M11 14h2v-2h2v-2h2V8h2V6h8v2h-6V7h-2v2h-2v2h-2v2h-2v2h-2zm15-4h5v1h-5zm4 3h4v1h-4Z" />
    <path fill="#392f26" d="M18 15h4v6h-4zm-4 0h3v3h-3zm9 0h3v3h-3zm6 1h3v3h-3Z" />
    <path fill="#fabc59" d="M14 15h2v2h-2zm9 0h2v2h-2zm6 1h2v2h-2zm-10-5h2v2h-2zM5 22h3v1H5zm32-1h1v1h-1Z" />
    <path fill="#c7d4be" d="M28 2h2v1h-2zm2-2h4v1h-4zM16 21h7v1h-7zM14 23h6v1h-6Z" />
  </>;
  if (landscape === "quarry") return <>
    <path fill="#703c30" d="M0 19h2v-4h3V9h4V6h6V2h9V0h6v4h5v3h4v5h4v5h4v4H0Z" />
    <path fill="#b45232" d="M4 16h2v-6h5V7h6V4h8V2h4v6h6v4h4v7h-7V9H14v10H4Z" />
    <path fill="#dc8141" d="M1 18h3v-4h3V9h4V7h6V3h7v3h-4v2h-5v2h-5v4H8v2H4v3H1zM25 1h4v1h-4zm8 7h4v3h-2v-1h-2zm6 7h3v2h3v2h-4v-2h-2Z" />
    <path fill="#3c2b29" d="M10 7h24v4h-2v9h-4v-1H16v1h-4v-9h-2ZM5 20h34v1H5zM10 23h27v1H10Z" />
    <path fill="#271f21" d="M16 18v-5h2v-2h8v2h2v5Z" />
    <path fill="#ab6840" d="M11 8h22v2H11zm2 3h2v8h-2zm16 0h2v8h-2zM17 16h11v1H17z" />
    <path fill="#ebae5c" d="M11 8h20v1H11zm2 4h1v4h-1zm16-1h1v5h-1zM7 15h2v3H7zm29-1h1v2h-1z" />
    <path fill="#c4b197" d="M18 17h2v2h-1v2h-2v2h-1v1h-3v-2h2v-2h2v-2h1zm6 0h2v1h1v2h2v2h2v2h-3v-1h-1v-2h-2v-2h-1Z" />
    <path fill="#ffe59a" d="M7 16h1v1H7zm28-2h1v2h-1zm-13 0h1v1h-1zm-5 5h2v1h-2Z" />
  </>;
  if (landscape === "wetlands") return <>
    <path fill="#225651" d="M1 19h9v-2h24v2h13v2h-9v2H9v-2H1Z" />
    <Reeds x={1} y={9} /><Reeds x={35} y={10} />
    <path fill="#432e24" d="M8 16h28v2H8zm4 2h2v3h-2zm16 0h2v3h-2zm4 0h2v2h-2zM12 16V9h17v7ZM7 9h3V7h3V5h3V3h3V1h3v2h3v2h3v2h3v2h3v2H7Z" />
    <path fill="#956038" d="M13 11h15v5H13zm-3 5h21v1H10zm11 1h5v2h2v2h3v2h-4v-1h-2v-2h-2v-2h-2Z" />
    <path fill="#283f35" d="M15 12h4v3h-4zm6 0h4v4h-4zM9 10V8h4V6h3V4h9v2h3v2h3v2h-4v2h-2v-2h-6v1h-3v-1Z" />
    <path fill="#819139" d="M9 9h2V7h3V5h3V3h3V1h1v2h3v2h3v2h3v2h-4V8h-4V7h-2v2h-2V8h-2v2h-3V9Z" />
    <path fill="#cbba5b" d="M12 7h2V5h3V3h3v2h-2v1h-2v1h-2v1h-2zm8-1h2v1h-2zm3 1h2v1h-2zm-2 10h5v1h-5zm2 2h5v1h-5zm2 2h6v1h-6Z" />
    <path fill="#ffd778" d="M15 12h3v2h-3zm17 0h2v2h-2zM6 5h1v1H6zm33 3h1v1h-1Z" />
    <path fill="#87bc95" d="M3 21h5v1H3zm11 1h6v1h-6zm14 1h6v1h-6zm7-3h7v1h-7Z" />
  </>;
  return <>
    <path fill="#22485b" d="M1 17h6v-2h38v3h-5v3H29v2H11v-2H1Z" />
    <path fill="#523927" d="M3 14h40v4H3zm3 4h2v3H6zm12 0h2v3h-2zm11 0h2v2h-2zm10 0h2v2h-2Z" />
    <path fill="#c5864d" d="M3 14h40v2H3zm2-3h3v4H5zm29 0h2v4h-2zm5 0h3v4h-3Z" />
    <path fill="#283747" d="M8 14V7h3V5h3V3h3V1h6v2h3v2h3v2h2v2h-2v5Z" />
    <path fill="#d25d38" d="M13 6h2V4h3V2h5v2h3v2h2v2H12V7h1Z" />
    <path fill="#e0b782" d="M10 9h17v5H10zm-5 2h3v1H5zm29 0h2v1h-2zm5 0h3v1h-3zM10 15h9v1h-9zm13 0h6v1h-6Z" />
    <path fill="#486074" d="M11 10h3v3h-3zm5 0h5v4h-5zm7 0h3v3h-3Z" />
    <path fill="#f7e3b2" d="M12 10h1v2h-1zm11 0h2v1h-2zM31 3h2v2h2V3h2v1h-1v2h-4V4h-1zm8 4h2v1h2V7h2v1h-1v1h-4V8h-1Z" />
    <path fill="#81b5b4" d="M0 20h5v1H0zm7 1h7v1H7zm9 2h9v1h-9zm12-3h6v1h-6zm12-1h7v1h-7Z" />
  </>;
}

/** Small vignettes are secondary to the main clearing. They share its palette and light source. */
export function Scenery({ landscape }: { landscape: Landscape }) {
  if (landscape === "pine-pass") return <>
    <path fill="#2a593f" d="M1 12h22v2H1z" />
    <Pine x={0} y={2} /><Pine x={7} y={0} /><Pine x={14} y={2} />
  </>;
  if (landscape === "quarry") return <>
    <path fill="#663a2c" d="M0 13h2V9h3V6h2V3h7v2h2v5h2V8h4v4h2v2H0Z" />
    <path fill="#c56736" d="M2 12V9h3V6h3V4h5v4h-2v2H9v2ZM16 12h2V9h3v2h-2v1Z" />
    <path fill="#e69f56" d="M4 10V8h2V6h2V3h5v2h-3v2H8v2H6v1ZM16 12h2V9h2v1h-1v2Z" />
  </>;
  if (landscape === "wetlands") return <>
    <path fill="#234f4c" d="M0 11h24v2H0zM6 14h9v1H6Z" />
    <Reeds x={1} y={1} /><Reeds x={8} y={3} />
    <path fill="#88a853" d="M14 12h9v1h-9zM3 14h6v1H3Z" />
  </>;
  return <>
    <path fill="#213d53" d="M3 11h19v1h-2v2H6v-1H4v-1H3ZM12 0h1v11h-1Z" />
    <path fill="#eee2be" d="M4 10V8h2V6h2V4h2V2h1v8Zm10 0V4h1v2h2v2h2v2Z" />
    <path fill="#b9b3a5" d="M9 6h2v4H9zm5 2h2v2h-2Z" />
    <path fill="#de7653" d="M13 0h5v1h-2v1h-3Z" />
    <path fill="#82bec0" d="M0 13h4v1H0zm4 1h10v1H4zm13 1h5v1h-5Z" />
  </>;
}

/** Low-lying details for the narrower gaps between two roads, 24 × 16. */
export function Accent({ landscape }: { landscape: Landscape }) {
  if (landscape === "pine-pass") return <>
    <path fill="#2f5337" d="M1 12h5V9h12v2h5v3H1Z" />
    <path fill="#653b25" d="M4 13V9h2V5h11v3h3v5Z" />
    <path fill="#a96330" d="M5 10h10v2H5zm2-4h9v2H7Z" />
    <path fill="#edb765" d="M6 9h3v3H6zm2-4h3v3H8zm4 4h3v3h-3z" />
    <path fill="#875331" d="M7 10h1v1H7zm2-4h1v1H9zm4 4h1v1h-1Z" />
    <path fill="#b3bf5b" d="M2 9h2v3H3v-1H2zm17-2h1v2h1v2h-1v-1h-1zm2 3h2v1h-2Z" />
  </>;
  if (landscape === "quarry") return <>
    <path fill="#753b2d" d="M0 13h3v-3h3V8h3V4h4v5h3V6h3v6h4v2H0Z" />
    <path fill="#eb872b" d="M4 12V9h3v2h1v2H5v-1zm5-5h1V4h3v7h-3V9H9zm5 3h2V7h3v3h-1v2h-4Z" />
    <path fill="#ffcc47" d="M4 10V9h2v2H5v-1zm6-6h2v5h-1V7h-1zm5 5h1V7h2v2h-1v1h-2zM8 12h3v1H8Z" />
    <path fill="#ffebae" d="M10 4h2v1h-2zm6 3h1v1h-1zm3-6h1v1h1v1h-1v1h-1V3h-1V2h1Z" />
  </>;
  if (landscape === "wetlands") return <>
    <path fill="#1e5550" d="M0 10h16v2H0zm12 3h10v2H12Zm6-7h5v2h-5Z" />
    <path fill="#76a044" d="M3 9h8V8h4v2h-2v1H5v-1H3zm9 3h4v1h2v-1h4v2H12zm6-7h5v2h-5Z" />
    <path fill="#c6cb70" d="M3 8h4v1H3zm10 4h3v1h-3zm5-7h3v1h-3Z" />
    <path fill="#d56d89" d="M6 5h2v1h4V5h2v2h-2v2H8V7H6Z" />
    <path fill="#ffcec3" d="M9 4h2v3H9zm-2 2h2v1H7zm4 0h2v1h-2Z" />
  </>;
  return <>
    <path fill="#1c4458" d="M3 12h4v-2h2V5h2V2h2v3h2v5h2v2h5v1H3Z" />
    <path fill="#c94930" d="M10 5h4v5h2v2H8v-2h2zM11 1h2v2h-2Z" />
    <path fill="#f3dda7" d="M10 7h4v2h-4zm1-6h1v1h-1Z" />
    <path fill="#86c1bf" d="M2 11h5v1H2zm5 2h6v1H7zm8 1h6v1h-6Z" />
  </>;
}

export function Landmark({ landscape }: { landscape: Landscape }) {
  const Scene = {
    "pine-pass": Pass, quarry: Quarry, wetlands: Marsh, waterfront: Harbor,
    elderwood: Pass, forge: Quarry, moonmarsh: Marsh, citadel: Harbor,
  }[landscape];
  return <Scene />;
}
