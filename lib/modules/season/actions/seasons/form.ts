/** Both season forms submit the same visual settings. Missing fields allow a clone or legacy edit to inherit them. */
export function readMapFields(form: FormData): { visualTheme?: string; route?: unknown } | { error: "formConfigInvalidJson" } {
  const fields: { visualTheme?: string; route?: unknown } = {};
  if (form.has("board_visualTheme")) fields.visualTheme = String(form.get("board_visualTheme"));
  if (form.has("board_route")) {
    try {
      fields.route = JSON.parse(String(form.get("board_route"))) as unknown;
    } catch {
      return { error: "formConfigInvalidJson" };
    }
  }
  return fields;
}

export function parseSeasonSettingsForm(formData: FormData): {
  config: unknown;
  rulesMd?: string | null;
  /** The season's catalog rows as the wizard submitted them; undefined = not submitted. */
  catalog?: unknown;
  error?: string;
} {
  const rawRulesMode = String(formData.get("rulesMode") ?? "auto").toLowerCase();
  const rulesMode: "auto" | "manual" = rawRulesMode === "manual" ? "manual" : "auto";
  const rulesMdRaw = formData.has("rulesMd") ? String(formData.get("rulesMd") ?? "") : undefined;
  const rulesMd = rulesMode === "manual" ? rulesMdRaw : undefined;

  const legacy = formData.get("config");
  const structured = formData.get("structured");
  let config: unknown;

  if (structured === "1") {
    const map = readMapFields(formData);
    if ("error" in map) return { config: null, rulesMd, error: map.error };
    const parseIntOrNull = (key: string): number | null => {
      const v = formData.get(key);
      if (v === null || String(v).trim() === "") return null;
      const n = Number(v);
      return Number.isNaN(n) ? null : n;
    };
    const parseIntOr = (key: string, fallback: number): number => {
      const v = formData.get(key);
      if (v === null || String(v).trim() === "") return fallback;
      const n = Number(v);
      return Number.isNaN(n) ? fallback : n;
    };
    const parseBool = (key: string, fallback = false): boolean => {
      const v = formData.get(key);
      if (v === null) return fallback;
      const s = String(v).toLowerCase();
      return s === "true" || s === "1" || s === "on" || s === "yes";
    };
    const parseArray = (key: string): string[] => {
      const raw = formData.get(key);
      if (raw === null) {
        const all = formData.getAll(key);
        if (all.length > 1) return all.map((x) => String(x).trim()).filter(Boolean);
        return [];
      }
      const s = String(raw).trim();
      if (!s) return [];
      if (s.startsWith("[")) {
        try {
          const arr = JSON.parse(s);
          if (Array.isArray(arr)) return arr.map((x) => String(x).trim()).filter(Boolean);
        } catch {}
      }
      return s.split(",").map((x) => x.trim()).filter(Boolean);
    };

    const genres = parseArray("genres");
    const platforms = parseArray("platforms");
    const tags = parseArray("tags");
    const esrb = parseArray("esrb");

    // Provider depends on the *normalized* source: an unknown source falls back
    // to catalog, and catalog pins the provider to internal, so a leftover
    // provider value cannot survive a source that does not use one.
    const rawSource = String(formData.get("gamePool_source") || "catalog").toLowerCase();
    const gamePoolSource =
      rawSource === "catalog" || rawSource === "api" || rawSource === "hybrid" ? rawSource : "catalog";
    const rawProvider = String(formData.get("gamePool_provider") || "internal").toLowerCase();
    const allowedProviders: Record<string, true> = {
      rawg: true,
      igdb: true,
      steam: true,
      freetogame: true,
      gamespot: true,
      internal: true,
    };
    const gamePoolProvider =
      gamePoolSource === "catalog" ? "internal" : allowedProviders[rawProvider] ? rawProvider : "internal";

    config = {
      dice: {
        sides: parseIntOr("dice_sides", 6),
        passDiceCount: parseIntOr("dice_passDiceCount", 1),
        dropDiceCount: parseIntOr("dice_dropDiceCount", 2),
        dropStreakMultiplier: parseBool("dice_dropStreakMultiplier", true),
      },
      points: {
        startingBalance: parseIntOr("points_startingBalance", 0),
        bonusAddsToRollOnPass: parseBool("points_bonusAddsToRollOnPass", true),
        resetBalanceAfterUse: parseBool("points_resetBalanceAfterUse", true),
      },
      board: {
        ...map,
        size: parseIntOr("board_size", 40),
        loop: parseBool("board_loop", false),
        ...(parseBool("board_bypasses", false) ? { bypasses: true } : {}),
        ...(parseBool("board_crossroads", false) ? { crossroads: true } : {}),
        bonusCount: parseIntOr("board_bonusCount", 4),
        penaltyCount: parseIntOr("board_penaltyCount", 4),
        teleportCount: parseIntOr("board_teleportCount", 2),
        eventCount: parseIntOr("board_eventCount", 3),
        distribution: String(formData.get("board_distribution") || "random"),
        regenerateOnSave: parseBool("board_regenerateOnSave", false),
        perCellGenre: parseBool("board_perCellGenre", false),
      },
      rerolls: {
        allowed: parseBool("rerolls_allowed", true),
        limitPerGame: parseIntOr("rerolls_limitPerGame", 1),
        requireApproval: parseBool("rerolls_requireApproval", true),
        ...(parseBool("rerolls_technicalReplacements", false) ? { technicalReplacements: true } : {}),
      },
      ...(formData.has("moderation_completionRequireApproval")
        ? { moderation: { completionRequireApproval: parseBool("moderation_completionRequireApproval", false) } }
        : {}),
      rules: { mode: rulesMode },
      // One JSON field rather than dozens of flattened inputs: `tagLimits` is
      // keyed by tag, so its shape is not known at compile time. The admin
      // controls are still visual — this is only the wire format, and
      // IeeConfigSchema validates it on the way in. Omitted entirely when the
      // form did not carry it, so an older client cannot wipe tuned settings
      // (updateSeasonSettings carries the stored value over in that case).
      ...(() => {
        const raw = formData.get("iee");
        if (raw === null) return {};
        try {
          return { iee: JSON.parse(String(raw)) as unknown };
        } catch {
          return {};
        }
      })(),
      gamePool: {
        source: gamePoolSource,
        provider: gamePoolProvider,
        templateId: (() => {
          const v = formData.get("gamePool_templateId");
          const s = v ? String(v).trim() : "";
          return s ? s : null;
        })(),
        filters: {
          genres, platforms, tags,
          metacriticMin: parseIntOrNull("filters_metacriticMin"),
          metacriticMax: parseIntOrNull("filters_metacriticMax"),
          ratingMin: (() => {
            const v = formData.get("filters_ratingMin");
            if (v === null || String(v).trim() === "") return null;
            const n = Number(v);
            return Number.isNaN(n) ? null : n;
          })(),
          ratingMax: (() => {
            const v = formData.get("filters_ratingMax");
            if (v === null || String(v).trim() === "") return null;
            const n = Number(v);
            return Number.isNaN(n) ? null : n;
          })(),
          yearMin: parseIntOrNull("filters_yearMin"),
          yearMax: parseIntOrNull("filters_yearMax"),
          esrb,
          players: String(formData.get("filters_players") || "any"),
          onlyWithCover: parseBool("filters_onlyWithCover", false),
          ordering: String(formData.get("filters_ordering") || "-metacritic"),
          searchQuery: (() => {
            const v = formData.get("filters_searchQuery");
            const s = v ? String(v).trim() : "";
            return s ? s : null;
          })(),
          // Always sent, `null` included: an absent key is how the schema
          // recognises a season saved before primary tags existed.
          primaryTag: (() => {
            const v = formData.get("filters_primaryTag");
            const s = v ? String(v).trim() : "";
            return s ? s : null;
          })(),
        },
        catalog: {
          allowManualAdd: parseBool("catalog_allowManualAdd", true),
        },
        maxCandidates: parseIntOr("gamePool_maxCandidates", 20),
        cacheTtlHours: parseIntOr("gamePool_cacheTtlHours", 24),
        autoFetchOnRoll: parseBool("gamePool_autoFetchOnRoll", false),
      },
    };
  } else if (legacy !== null && String(legacy).trim() !== "") {
    const configRaw = String(legacy || "{}");
    try {
      config = JSON.parse(configRaw);
    } catch {
      return { config: null, error: "formConfigInvalidJson", rulesMd };
    }
  } else {
    return { config: null, error: "formUnknown", rulesMd };
  }

  return { config, rulesMd, ...readCatalog(formData) };
}

/**
 * The season's catalog (spec §4.2) travels as one JSON field next to the
 * config. Absent — an older client, or a form without the IEE stage — means
 * "leave the catalog alone", never "empty it".
 */
function readCatalog(formData: FormData): { catalog?: unknown; error?: string } {
  const raw = formData.get("ieeCatalog");
  if (raw === null) return {};
  try {
    return { catalog: JSON.parse(String(raw)) as unknown };
  } catch {
    return { error: "formConfigInvalidJson" };
  }
}
