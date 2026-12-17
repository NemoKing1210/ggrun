/** The two halves of the walkway meet above the river once the team repairs it. */
function Bridge({ complete }: { complete: boolean }) {
  return (
    <>
      <path fill={complete ? "#f5b960" : "#949786"} d="M0 0h144v88H0z" />
      <circle cx="92" cy="23" r="13" fill={complete ? "#fff2bc" : "#cdd1bd"} />
      <path fill="#fff5ce" opacity=".58" d="M14 11h20l5 4h13l4 3H5zm69 13h27l6 4H78Z" />
      <path fill={complete ? "#b77748" : "#637676"} d="M0 33 32 19l17 12L65 14l30 27 30-20 19 18v41H0Z" />
      <path fill="#455652" d="m0 26 18 2 28 17 10-7 12 13 24 6 22-24 30 3v39H0Z" />
      <path fill="#458895" d="m68 57 16 1-13 9 23 10 5 11H39l44-10-24-11Z" />
      <path fill="none" stroke="#abd8ca" strokeWidth="2" d="M71 60h7m-17 8h10m5 5h5m-8 7h15m-38 5h9m11 0h20" />
      <path fill="#2d3934" d="M0 34h40l7 6-1 16-10 10-2 22H0Zm144 0h-32l-7 7-5 25 7 11 2 11h35Z" />
      <path fill="#172525" d="M0 48h33l-9 13-9 3-4 24H0Zm144 0h-22l-5 13 12 10 1 17h14Z" />
      <path fill="#7e8d55" d="M0 34h42l5 6H0Zm144 0h-34l-6 6h40Z" />
      <path fill="#213f33" d="M2 34 8 21H5l5-12 5 12h-3l6 13Zm122 0 6-12h-3l6-14 6 14h-3l7 12Z" />
      <path stroke="#302622" strokeWidth="4" d="M33 18v28m79-28v28" />
      <path stroke="#dbc58e" strokeWidth="2" d="M30 22h6m73 0h6M30 28h6m73 0h6" />
      <g fill="none" stroke="#332d29" strokeWidth="2">
        <path d="M18 37 33 21m79 0 16 16" />
        {complete ? (
          <>
            <path d="M33 21q39 23 79 0M33 38q39 8 79 0M43 26v14m10-10v11m10-9v10m10-9v9m10-10v10m10-12v11m10-15v14" />
            <path stroke="#e4ab58" strokeWidth="5" d="M33 36q39 8 79 0" />
            <path strokeDasharray="1 4" strokeWidth="4" d="M35 36q37 8 75 0" />
          </>
        ) : (
          <>
            <path d="m33 21 20 14 2 17m57-31L94 36l-5 10 1 12M33 38l22 4 2 19m55-23-18 4-6 13" />
            <path stroke="#c28e57" strokeWidth="5" d="m33 36 21 4 2 14m56-18-17 4-6 11" />
            <path strokeDasharray="1 4" strokeWidth="4" d="m33 36 21 4 2 14m56-18-17 4-6 11" />
          </>
        )}
      </g>
      {complete && <path fill="#fff4b1" d="M30 16h6v5h-6zm79 0h6v5h-6zm-39 6 2-6 2 6 6 2-6 2-2 6-2-6-6-2Z" />}
    </>
  );
}

/** The completed observatory projects a star chart across the ridge. */
function Observatory({ complete }: { complete: boolean }) {
  return (
    <>
      <path fill="#242743" d="M0 0h144v88H0z" />
      <path fill="#49466b" d="M0 26 42 13l38 20 64-26v81H0Z" />
      <path fill="#77709b" d="m0 34 39-12 42 22 63-17v61H0Z" />
      <path fill="#fff1cd" d="M52 6h2v2h-2zm-15 9h2v2h-2zm38-5h2v2h-2zm50 18h2v2h-2zm-107 5h2v2h-2zm96-26h2v2h-2Z" />
      <path fill="#e1dcf0" d="M23 5a12 12 0 1 0 9 19A13 13 0 0 1 23 5Z" />
      <path fill="#3c4259" d="m0 41 22-11 20 24 14-9 32 14 35-27 21 15v41H0Z" />
      <path fill="#b9bfd2" d="m9 37 13-7 9 11-10-4-3 3-2-4Zm102 4 12-9 9 6-9-1-3 4-3-2Z" />
      <path fill="#1e2735" d="m0 51 24 8 9 7 16-4 54-3 16-9 25 6v32H0Z" />
      <path fill="#586377" d="m12 88 20-21 17-8h52l21 8 9 21Z" />
      <path fill="#283646" d="m38 88 21-26h45l15 5-23 4 16 17Z" />
      <path fill="#c6ced0" d="M43 42a26 26 0 0 1 52 0v19H43Z" />
      <path fill="#8294a8" d="M69 16c3 2 9 12 9 26v19h17V42a26 26 0 0 0-26-26Z" />
      <path fill="#3a475b" d="M39 41h60v5H39zm25 8h11v12H64Z" />
      <path fill={complete ? "#ffd875" : "#415163"} d="M48 50h10v5H48zm34 0h9v5h-9zm-15 1h5v10h-5Z" />
      <path fill="#b9c3cf" d="M65 61h9l-12 7h22l-9 7h23l-5 3H68l9-7H52Z" />
      {complete ? (
        <>
          <path fill="#111a31" d="m61 17 13 24h21q0-12-10-20l-14 5-5-10Z" />
          <path fill="#8adcf3" opacity=".48" d="M102 15 144 0v16l-37 7Z" />
          <path fill="#c4d2ec" stroke="#222e46" strokeWidth="2" d="M72 33 101 14l6 9-30 17Z" />
          <path stroke="#ffcb64" strokeWidth="5" d="m100 13 7 11" />
          <path stroke="#ffefaa" fill="none" d="M6 22 36 31l13-18L66 8l17 4" />
          <path fill="#fff4bf" d="m36 24 2 5 5 2-5 2-2 5-2-5-5-2 5-2zm13-16 1 4 4 1-4 1-1 4-1-4-4-1 4-1Zm15-2h4v4h-4zm17 4h4v4h-4zM4 20h4v4H4Z" />
        </>
      ) : <path fill="#4a536f" d="M62 17q-8 8-8 24h9q0-16 6-25Z" />}
    </>
  );
}

export function ExpeditionArt({ kind, completed, className = "w-24 shrink-0" }: {
  kind: "bridge" | "observatory";
  completed: boolean;
  className?: string;
}) {
  const Scene = kind === "bridge" ? Bridge : Observatory;
  return (
    <svg viewBox="0 0 144 88" aria-hidden
      className={`[clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] ${className}`}>
      <Scene complete={completed} />
    </svg>
  );
}
