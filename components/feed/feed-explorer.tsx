"use client";

import { useEffect, useRef, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { MotionConfig, motion } from "framer-motion";
import { UserIcon } from "@heroicons/react/24/outline";

import type { Season } from "@/db/schema";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { FEED_FILTERS, matchesFeedFilter, type FeedFilterKey } from "@/lib/engine/feed/filters";
import { FadeSwitch } from "@/components/ui/motion";
import { usePresence, useRealtime, useRealtimeConnects, useRealtimeEvent } from "@/components/realtime/realtime-provider";
import { seasonRoom, type BoardEventBroadcast } from "@/lib/realtime/protocol";
import { FeedTimelineView } from "./feed-timeline-view";
import { FEED_LIMIT, isSerializedFeedRows, type SerializedFeedRow } from "./feed-wire";
import { concernsPlayer } from "./feed-turns";

async function fetchFeed(seasonId: string, filter: FeedFilterKey): Promise<SerializedFeedRow[]> {
  const params = new URLSearchParams({
    seasonId,
    filter,
    limit: String(FEED_LIMIT),
  });
  const res = await fetch(`/api/feed?${params.toString()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const body: unknown = await res.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("rows" in body) ||
    !isSerializedFeedRows(body.rows)
  ) {
    throw new Error("feed shape");
  }
  return body.rows;
}

function localFilter(rows: SerializedFeedRow[], filter: FeedFilterKey): SerializedFeedRow[] {
  if (filter === "all") return rows;
  return rows.filter((r) => matchesFeedFilter(r.eventType, filter));
}

function FilterTabs({
  filter,
  mine,
  canFilterMine,
  onChange,
}: {
  filter: FeedFilterKey;
  mine: boolean;
  canFilterMine: boolean;
  onChange: (next: FeedFilterKey, mine: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="hud-card mb-3 flex flex-wrap gap-2 p-3">
      {canFilterMine && (
        <button type="button" aria-pressed={mine} onClick={() => onChange(filter, !mine)}
          className={`hud-btn inline-flex min-h-10 items-center gap-2 text-sm ${mine ? "hud-btn-primary" : ""}`}>
          <UserIcon className="size-4" aria-hidden />{t.feed.mine}
        </button>
      )}
      {FEED_FILTERS.map((key) => {
        const isActive = filter === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onChange(key, mine)}
            aria-pressed={isActive}
            className={`relative min-h-10 border px-3 py-1.5 font-display text-sm uppercase tracking-wide transition [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] ${
              isActive
                ? "border-amber text-black"
                : "border-dim/20 bg-raised text-dim hover:border-amber/40 hover:text-amber"
            }`}
          >
            {isActive ? (
              <motion.span
                layoutId="feed-filter-pill"
                className="absolute inset-0 bg-amber shadow-[0_0_8px_rgba(242,169,0,0.35)] [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
                transition={{ duration: 0.18, ease: "easeOut" }}
                aria-hidden
              />
            ) : null}
            <span className="relative z-10">{t.feed.filters[key]}</span>
          </button>
        );
      })}
      {filter !== "all" || mine ? (
        <button
          type="button"
          onClick={() => onChange("all", false)}
          className="ml-auto inline-flex items-center border border-dim/20 bg-raised px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-dim hover:text-amber"
        >
          {t.feed.clearFilter} ×
        </button>
      ) : null}
    </div>
  );
}

interface FeedExplorerProps {
  seasonId: string;
  seasonSlug?: string;
  status?: Season["status"];
  viewerPlayerId?: string;
  initialRows: SerializedFeedRow[];
  initialFilter: FeedFilterKey;
  initialMine?: boolean;
}

function ExplorerInner({
  seasonId, seasonSlug, status = "active", viewerPlayerId, initialRows, initialFilter, initialMine,
}: FeedExplorerProps) {
  const { t } = useI18n();
  const [filter, setFilter] = useState<FeedFilterKey>(initialFilter);
  const [onlyMine, setOnlyMine] = useState(!!initialMine && !!viewerPlayerId);
  const mine = onlyMine && !!viewerPlayerId;
  function changeFilters(next: FeedFilterKey, personal: boolean) {
    setFilter(next);
    setOnlyMine(personal);
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("filter");
    else url.searchParams.set("filter", next);
    if (personal) url.searchParams.set("mine", "1");
    else url.searchParams.delete("mine");
    window.history.replaceState(null, "", url);
  }
  const queryClient = useQueryClient();
  const connects = useRealtimeConnects();
  const reconcileTimer = useRef<number | null>(null);
  const { connected } = useRealtime();
  const watchers = usePresence(seasonRoom(seasonId));

  const { data, isFetching, isError } = useQuery({
    queryKey: ["feed", seasonId, filter],
    queryFn: () => fetchFeed(seasonId, filter),
    // First paint reuses the server rows — no loading flash, no double fetch.
    // Scoped to the initial tab: a static value would seed every filter key
    // and, while fresh, suppress its fetch entirely.
    initialData: filter === initialFilter ? localFilter(initialRows, initialFilter) : undefined,
    placeholderData: () => localFilter(initialRows, filter),
    staleTime: 20_000,
    gcTime: 5 * 60_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  // Socket live layer: every `board:event` prepends an optimistic row into
  // each cached filter it matches (instant, animated via the timeline's
  // entrance), then a debounced server refetch reconciles temp ids. Polling
  // above stays as the offline fallback.
  useRealtimeEvent(seasonRoom(seasonId), "board:event", (payload: BoardEventBroadcast) => {
    if (payload.seasonId !== seasonId) return;
    const optimistic: SerializedFeedRow = {
      id: `live-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      seasonId: payload.seasonId,
      seasonPlayerId: payload.seasonPlayerId,
      eventType: payload.eventType as SerializedFeedRow["eventType"],
      payload: payload.payload,
      createdAt: payload.createdAt,
      username: payload.username,
      displayName: payload.displayName,
      avatarUrl: payload.avatarUrl,
      lastSeenAt: null,
    };
    // This TanStack major passes only the cached rows to the updater, so
    // enumerate the matching filter queries explicitly instead.
    const cached = queryClient.getQueriesData<SerializedFeedRow[]>({
      queryKey: ["feed", seasonId],
    });
    for (const [queryKey, old] of cached) {
      if (!old) continue;
      const keyFilter = queryKey[2] as FeedFilterKey | undefined;
      if (
        keyFilter !== "all" &&
        (keyFilter === undefined || !matchesFeedFilter(optimistic.eventType, keyFilter))
      ) {
        continue;
      }
      queryClient.setQueryData<SerializedFeedRow[]>(
        queryKey,
        [optimistic, ...old].slice(0, FEED_LIMIT),
      );
    }
    if (reconcileTimer.current !== null) window.clearTimeout(reconcileTimer.current);
    reconcileTimer.current = window.setTimeout(() => {
      reconcileTimer.current = null;
      void queryClient.invalidateQueries({ queryKey: ["feed", seasonId] });
    }, 2500);
  });

  useRealtimeEvent(seasonRoom(seasonId), "board:sync", (payload) => {
    if (payload.seasonId === seasonId) void queryClient.invalidateQueries({ queryKey: ["feed", seasonId] });
  });

  // Reconnect: events written while offline never arrive over the socket.
  const lastConnectSeen = useRef(connects);
  useEffect(() => {
    if (lastConnectSeen.current === connects) return;
    lastConnectSeen.current = connects;
    if (connects > 1) void queryClient.invalidateQueries({ queryKey: ["feed", seasonId] });
  }, [connects, queryClient, seasonId]);

  useEffect(
    () => () => {
      if (reconcileTimer.current !== null) window.clearTimeout(reconcileTimer.current);
    },
    [],
  );

  const filtered = data ?? localFilter(initialRows, filter);
  const rows = mine ? filtered.filter((row) => concernsPlayer(row, viewerPlayerId)) : filtered;
  const hasAny = initialRows.length > 0 || filtered.length > 0;

  return (
    <MotionConfig reducedMotion="user">
      <FilterTabs filter={filter} mine={mine} canFilterMine={!!viewerPlayerId} onChange={changeFilters} />

      {/* sync rail: fetch state on the left, socket presence on the right */}
      <div className="mb-3 flex min-h-6 flex-wrap items-center gap-2" aria-live="polite">
        {isFetching ? (
          <>
            <span
              className="inline-block size-1.5 animate-pulse bg-amber [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)]"
              aria-hidden
            />
            <span className="font-mono text-[10px] uppercase tracking-widest text-dim">
              {"// "}
              {t.feed.syncing}
            </span>
            <span className="hud-loader-progress h-1 min-w-24 flex-1" aria-hidden />
          </>
        ) : null}
        {!isFetching && isError ? (
          <span
            role="alert"
            className="font-mono text-[10px] uppercase tracking-widest text-danger"
          >
            {"// "}
            {t.feed.syncFailed}
          </span>
        ) : null}
        {!isFetching && !isError ? (
          <span className="font-mono text-[10px] uppercase tracking-widest text-dim">
            {"// "}
            {t.feed.filters[filter]}
            <span className="text-amber"> · {rows.length}</span>
          </span>
        ) : null}
        {Math.max(initialRows.length, filtered.length) >= FEED_LIMIT && (
          <span className="text-sm text-dim">{format(t.feed.window, { limit: FEED_LIMIT })}</span>
        )}
        {status === "active" && <span className="ml-auto inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest">
          <span
            className={`size-1.5 [clip-path:polygon(1px_0,100%_0,100%_calc(100%-1px),calc(100%-1px)_100%,0_100%,0_1px)] ${
              connected ? "animate-pulse bg-military" : "bg-danger"
            }`}
            aria-hidden
          />
          <span className={connected ? "text-military" : "text-danger"}>
            {connected ? t.feed.live : t.feed.offline}
          </span>
          {connected && watchers !== null && watchers > 1 ? (
            <span className="text-dim">· {format(t.feed.watching, { count: String(watchers) })}</span>
          ) : null}
        </span>}
      </div>

      <FadeSwitch viewKey={`${filter}:${mine}`}>
        <FeedTimelineView rows={rows} hasAny={hasAny} seasonSlug={seasonSlug}
          closed={status === "archived" || status === "finished"} onClearFilter={() => changeFilters("all", false)} />
      </FadeSwitch>
    </MotionConfig>
  );
}

/**
 * Live feed explorer: instant client-side tab switching with animated
 * transitions, backed by React Query (per-filter cache, 30s polling
 * fallback) with a socket layer on top — every `board:event` prepends an
 * optimistic row instantly and schedules a reconciling refetch.
 * The server still renders the first paint — `initialRows` doubles as the
 * query's initial data, so mounting never refetches.
 */
export function FeedExplorer(props: FeedExplorerProps) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ExplorerInner {...props} />
    </QueryClientProvider>
  );
}
