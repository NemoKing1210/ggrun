"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownIcon, ChatBubbleLeftRightIcon, PaperAirplaneIcon, XMarkIcon } from "@heroicons/react/24/outline";

import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";
import { cn } from "@/lib/shared/utils/cn";
import { AvatarFallback } from "@/components/ui/AvatarFallback";
import { useRealtime, useRealtimeConnects, useRealtimeEvent } from "@/components/realtime/realtime-provider";
import { CHAT_ROOM, type ChatMessageBroadcast } from "@/lib/realtime/protocol";
import { CHAT_LIMIT, onChatDraft, type ChatDraft } from "./draft";

type ChatMsg = {
  id: string;
  userId: string;
  content: string;
  createdAt: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  role: string;
};

/** One socket-delivered new-message alert stacked above the launcher. */
type ChatAlert = { id: string; msg: ChatMsg; ts: number };

const PAGE_SIZE = 30;
const POLL_MS = 5000;
/** Two messages by one author closer than this form a "run" — later packets drop the repeated identity. */
const RUN_MS = 7 * 60 * 1000;
/** Launcher alerts: how many stack above the button, how long each lives. */
const ALERT_MAX = 3;
const ALERT_TTL_MS = 7000;

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function formatDayLabel(iso: string, locale: string | null): string {
  const d = new Date(iso);
  const now = new Date();
  // today / yesterday check
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, now)) {
    try { return new Intl.DateTimeFormat(locale ?? undefined, { day: "2-digit", month: "long" }).format(d) + " — TODAY"; } catch { return "TODAY"; }
  }
  if (isSameDay(d, yesterday)) {
    try { return new Intl.DateTimeFormat(locale ?? undefined, { day: "2-digit", month: "long" }).format(d) + " — YESTERDAY"; } catch { return "YESTERDAY"; }
  }
  try {
    return new Intl.DateTimeFormat(locale ?? undefined, { day: "2-digit", month: "short", year: "numeric" }).format(d).toUpperCase();
  } catch { return d.toLocaleDateString(); }
}
function timeLabel(iso: string, locale: string | null): string {
  const d = new Date(iso);
  const now = Date.now();
  const diff = now - d.getTime();
  if (diff < 60_000) return "now";
  if (diff < 3600_000) return `${Math.floor(diff / 60000)}m`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600000)}h`;
  try {
    return new Intl.DateTimeFormat(locale ?? undefined, { hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    return d.toLocaleTimeString();
  }
}

/** Deterministic 4-hex callsign for a packet — the same message id always stamps the same tag. */
function txTag(id: string): string {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).toUpperCase().padStart(4, "0").slice(0, 4);
}

/** Role → name ink + origin-rail colour. Danger red for admin is deliberate (docs/DESIGN.md §2). */
const ROLE_ACCENT: Record<string, { text: string; rail: string }> = {
  admin: { text: "text-red-400", rail: "bg-red-400" },
  judge: { text: "text-violet-400", rail: "bg-violet-400" },
};
const PLAYER_ACCENT = { text: "text-amber", rail: "bg-amber" };

/** Three ascending bars — the packet's signal-strength mark, inked for TX / faded for RX. */
function SignalBars({ own }: { own: boolean }) {
  return (
    <span aria-hidden className="flex h-2.5 items-end gap-[2px]">
      <span className={cn("w-[2px]", own ? "h-1.5 bg-black/60" : "h-1.5 bg-amber/40")} />
      <span className={cn("w-[2px]", own ? "h-[7px] bg-black/60" : "h-[7px] bg-amber/30")} />
      <span className={cn("w-[2px]", own ? "h-2.5 bg-black/60" : "h-2.5 bg-amber/20")} />
    </span>
  );
}

/** Log-tape break between days — hairline rule, diamond nodes, stamped date chip. */
function DayDivider({ iso, locale }: { iso: string; locale: string | null }) {
  const labelText = formatDayLabel(iso, locale);
  return (
    <div className="my-4 flex items-center gap-2.5" role="separator" aria-label={labelText}>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#242420]" aria-hidden />
      <span className="size-1.5 rotate-45 border border-amber/40 bg-[#0a0a08]" aria-hidden />
      <span className="border border-[#2a2a21] bg-[#121210] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.22em] text-dim/70 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
        {labelText}
      </span>
      <span className="size-1.5 rotate-45 border border-amber/40 bg-[#0a0a08]" aria-hidden />
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#242420]" aria-hidden />
    </div>
  );
}

type ChatPacketProps = {
  msg: ChatMsg;
  /** First packet of an author run — carries avatar + name; later packets drop the repeat. */
  first: boolean;
  own: boolean;
  locale: string | null;
  youLabel: string;
  onNavigate: () => void;
};

/**
 * One transmission = one framed packet. The class strip carries the direction
 * code, the packet tag and the time; own packets invert it to amber ink and
 * mirror to the right — the channel's single signature move.
 */
function ChatPacket({ msg, first, own, locale, youLabel, onNavigate }: ChatPacketProps) {
  const label = msg.displayName ?? msg.username;
  const accent = ROLE_ACCENT[msg.role] ?? PLAYER_ACCENT;

  return (
    <article
      className={cn(
        "relative w-fit max-w-[86%] border transition-colors duration-150",
        "[clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]",
        own
          ? "ml-auto border-amber/35 bg-[#171208] hover:border-amber/55"
          : "mr-auto border-[#20201a] bg-[#121210] hover:border-amber/20 hover:bg-[#16160f]",
      )}
    >
      {/* origin rail — mirrors from the left edge to the right for own packets */}
      <span aria-hidden className={cn("absolute inset-y-0 w-[2px]", own ? "right-0 bg-amber" : "left-0 " + accent.rail)} />

      {/* class strip: direction · callsign · time */}
      <div className={cn("flex items-center gap-2 px-2.5 py-1", own ? "bg-amber" : "border-b border-[#1e1e18] bg-black/25")}>
        <SignalBars own={own} />
        <span className={cn("font-mono text-[9px] uppercase tracking-[0.22em]", own ? "font-semibold text-black/80" : "text-dim/45")}>
          {own ? "TX" : "RX"}
        </span>
        <span className={cn("font-mono text-[9px] tracking-[0.18em]", own ? "text-black/45" : "text-dim/25")}>#{txTag(msg.id)}</span>
        <span className={cn("ml-auto font-mono text-[10px] tracking-widest tabular-nums", own ? "text-black/60" : "text-dim/45")}>
          {timeLabel(msg.createdAt, locale)}
        </span>
      </div>

      <div className="px-3 py-2">
        {first && (
          <div className={cn("mb-1.5 flex items-center gap-2", own && "flex-row-reverse")}>
            <Link href={`/players/${msg.username}`} onClick={onNavigate} className="shrink-0">
              {msg.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={msg.avatarUrl}
                  alt={label}
                  className="size-7 object-cover ring-1 ring-white/5 [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]"
                />
              ) : (
                <AvatarFallback
                  seed={msg.userId ?? msg.username}
                  name={label}
                  className="size-7 ring-1 ring-white/5 [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]"
                  emojiClassName="text-sm"
                />
              )}
            </Link>
            <span className="flex min-w-0 items-baseline gap-1.5">
              <Link
                href={`/players/${msg.username}`}
                onClick={onNavigate}
                className={cn("truncate font-display text-[12px] uppercase tracking-wide hover:underline", own ? "text-amber" : accent.text)}
              >
                {own ? youLabel : label}
              </Link>
              <span className="truncate font-mono text-[10px] tracking-widest text-dim/50">@{msg.username}</span>
            </span>
          </div>
        )}
        <p className="break-words whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-zinc-200">{msg.content}</p>
      </div>
    </article>
  );
}

type ChatAlertCardProps = {
  msg: ChatMsg;
  locale: string | null;
  tag: string;
  ariaLabel: string;
  onOpen: () => void;
};

/**
 * New-transmission alert — the socket `chat:message` mirror raised above the
 * launcher while the drawer is shut. Same packet anatomy as the list, shrunk
 * to a header strip + identity + two-line preview; the whole card is one
 * button that opens the drawer.
 */
function ChatAlertCard({ msg, locale, tag, ariaLabel, onOpen }: ChatAlertCardProps) {
  const label = msg.displayName ?? msg.username;
  const accent = ROLE_ACCENT[msg.role] ?? PLAYER_ACCENT;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={ariaLabel}
      className="animate-hud-rise pointer-events-auto relative w-full border border-amber/40 bg-gradient-to-br from-[#171208] to-[#0a0a08] p-2.5 text-left shadow-[0_10px_30px_rgba(0,0,0,0.7),0_0_18px_rgb(var(--hud-amber-glow)/0.16)] transition-colors hover:border-amber/75 [clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]"
    >
      {/* origin rail — same left-edge rail as an incoming packet */}
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[2px] bg-amber" />
      {/* class strip: direction · tag · time */}
      <span className="flex items-center gap-2 border-b border-amber/15 pb-1.5">
        <SignalBars own={false} />
        <span className="truncate font-mono text-[9px] uppercase tracking-[0.22em] text-amber/80">{tag}</span>
        <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums tracking-widest text-dim/50">{timeLabel(msg.createdAt, locale)}</span>
      </span>
      <span className="mt-2 flex items-start gap-2">
        {msg.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={msg.avatarUrl}
            alt=""
            className="size-7 shrink-0 object-cover ring-1 ring-white/5 [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]"
          />
        ) : (
          <AvatarFallback
            seed={msg.userId ?? msg.username}
            name={label}
            className="size-7 ring-1 ring-white/5 [clip-path:polygon(3px_0,100%_0,100%_calc(100%-3px),calc(100%-3px)_100%,0_100%,0_3px)]"
            emojiClassName="text-sm"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span className={cn("truncate font-display text-[12px] uppercase tracking-wide", accent.text)}>{label}</span>
            <span className="truncate font-mono text-[10px] tracking-widest text-dim/45">@{msg.username}</span>
          </span>
          <span className="mt-0.5 line-clamp-2 break-words font-mono text-[12px] leading-snug text-zinc-200">{msg.content}</span>
        </span>
      </span>
    </button>
  );
}

export function GlobalChat({ isAuthenticated = false, currentUserId = null }: { isAuthenticated?: boolean; currentUserId?: string | null }) {
  const { t, locale } = useI18n();
  const chatT = t.chat;
  const { socket, connected } = useRealtime();
  const connects = useRealtimeConnects();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [{ draft, suggestion }, setComposer] = useState<{ draft: ChatDraft; suggestion?: ChatDraft }>({ draft: { text: "" } });
  const input = draft.text;
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  /** Socket-delivered alerts raised above the launcher while the drawer is shut. */
  const [alerts, setAlerts] = useState<ChatAlert[]>([]);
  /** userId → who is typing right now (socket `chat:typing`, expires in 3.5s). */
  const [typists, setTypists] = useState<Record<string, { name: string; ts: number }>>({});
  const lastTypingSentRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const topSentinelRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const initialLoaded = useRef(false);
  /** Ids already merged into `msgs` — the dedupe gate for socket/live arrivals. */
  const knownIdsRef = useRef<Set<string>>(new Set());
  /** `open` mirrored for the socket handler, which outlives re-renders. */
  const openRef = useRef(false);
  /** Pointer over the alert stack holds the expiry timer (reading pause). */
  const alertsHoverRef = useRef(false);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "instant" as ScrollBehavior });
  }, []);

  const fetchPage = useCallback(async (before: string | null, append: "replace" | "prepend") => {
    const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (before) qs.set("before", before);
    const res = await fetch(`/api/chat?${qs.toString()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { messages: ChatMsg[]; hasMore: boolean; nextBefore: string | null };
    // API returns messages oldest->newest for the page; normalized to ChatMsg with string date
    const mapped = data.messages.map((m) => ({ ...m, createdAt: new Date(m.createdAt).toISOString() }));
    if (append === "replace") {
      for (const m of mapped) knownIdsRef.current.add(m.id);
      setMsgs(mapped);
      setHasMore(data.hasMore);
      setNextBefore(data.nextBefore);
      // after replace, scroll to bottom if first load
      requestAnimationFrame(() => scrollToBottom());
    } else {
      // prepend older messages, keep scroll position stable
      const el = listRef.current;
      const prevHeight = el?.scrollHeight ?? 0;
      const prevTop = el?.scrollTop ?? 0;
      const toAdd = mapped.filter((m) => !knownIdsRef.current.has(m.id));
      for (const m of toAdd) knownIdsRef.current.add(m.id);
      setMsgs((prev) => [...toAdd, ...prev]);
      setHasMore(data.hasMore);
      setNextBefore(data.nextBefore);
      requestAnimationFrame(() => {
        if (!el) return;
        const newHeight = el.scrollHeight;
        el.scrollTop = prevTop + (newHeight - prevHeight);
      });
    }
  }, [scrollToBottom]);

  // initial load when panel opens first time or immediately for polling unread? Load lazily on open.
  useEffect(() => {
    if (!open || initialLoaded.current) return;
    initialLoaded.current = true;
    setLoading(true);
    fetchPage(null, "replace").finally(() => setLoading(false));
  }, [open, fetchPage]);

  // observer for lazy loading older messages
  useEffect(() => {
    if (!open || !hasMore || loadingMore) return;
    const sentinel = topSentinelRef.current;
    const root = listRef.current;
    if (!sentinel || !root) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && nextBefore) {
          setLoadingMore(true);
          fetchPage(nextBefore, "prepend").finally(() => setLoadingMore(false));
        }
      },
      { root, threshold: 0.1 },
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [open, hasMore, nextBefore, loadingMore, fetchPage, msgs.length]);

  // track if at bottom for auto-scroll and unread
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const onScroll = () => {
      const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      atBottomRef.current = atBottom;
      if (atBottom) setUnread(0);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [open]);

  // Live messages over sockets. The subscription is permanent: while the
  // drawer is shut the same event feeds the unread badge and the launcher
  // alerts. The HTTP poll below stays a fallback for when the socket is
  // disconnected (custom `dev:turbo`/`dev:next` servers, reconnect storms).
  const appendLive = useCallback((incoming: ChatMsg[]) => {
    if (incoming.length === 0) return;
    const fresh = incoming.filter((n) => !knownIdsRef.current.has(n.id));
    if (fresh.length === 0) return;
    for (const n of fresh) knownIdsRef.current.add(n.id);
    setMsgs((prev) => {
      // merge and keep sorted by time, cap to avoid unbounded growth (keep last 300)
      const merged = [...prev, ...fresh].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
      return merged.length > 300 ? merged.slice(-300) : merged;
    });
    // Unread counts whenever the reader cannot see the arrival: drawer shut,
    // or open but scrolled up (the sticky "N new" chip).
    if (!openRef.current || !atBottomRef.current) {
      setUnread((n) => n + fresh.length);
    } else {
      requestAnimationFrame(() => scrollToBottom(true));
    }
  }, [scrollToBottom]);

  /** Latest page merged over the live list — closes the offline gap. */
  const fetchLatest = useCallback(async () => {
    const qs = new URLSearchParams({ limit: String(PAGE_SIZE) });
    const res = await fetch(`/api/chat?${qs.toString()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { messages: ChatMsg[] };
    appendLive(data.messages.map((m) => ({ ...m, createdAt: new Date(m.createdAt).toISOString() })));
  }, [appendLive]);

  // Reconnect backfill: anything published while offline never arrives over
  // the socket, so merge the latest page on every fresh connect.
  const lastConnectSeen = useRef(connects);
  useEffect(() => {
    if (lastConnectSeen.current === connects) return;
    lastConnectSeen.current = connects;
    if (!open || msgs.length === 0) return;
    void fetchLatest();
  });
  useRealtimeEvent(CHAT_ROOM, "chat:message", (m: ChatMessageBroadcast) => {
    // Own POST already appended optimistically — the id guard drops the echo.
    if (knownIdsRef.current.has(m.id)) return;
    const msg: ChatMsg = { ...m, createdAt: new Date(m.createdAt).toISOString() };
    appendLive([msg]);
    // Raise the launcher alert for someone else's message, and only while the
    // drawer is shut — an open drawer shows the packet in place.
    if (!openRef.current && m.userId !== currentUserId) {
      setAlerts((prev) => [...prev, { id: msg.id, msg, ts: Date.now() }].slice(-ALERT_MAX));
    }
  });
  useRealtimeEvent(open ? CHAT_ROOM : null, "chat:typing", (hint) => {
    if (hint.userId === currentUserId) return;
    setTypists((prev) => ({
      ...prev,
      [hint.userId]: { name: hint.displayName ?? hint.username, ts: Date.now() },
    }));
  });

  // typing hints expire — nobody "types" for longer than 3.5s without a refresh
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 3500;
      setTypists((prev) => {
        const next: typeof prev = {};
        let changed = false;
        for (const [k, v] of Object.entries(prev)) {
          if (v.ts >= cutoff) next[k] = v;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open ]);

  // launcher alerts expire on their own; hovering the stack holds them (reading pause)
  useEffect(() => {
    if (alerts.length === 0) return;
    const id = window.setInterval(() => {
      if (alertsHoverRef.current) return;
      const cutoff = Date.now() - ALERT_TTL_MS;
      setAlerts((prev) => {
        const next = prev.filter((a) => a.ts >= cutoff);
        return next.length === prev.length ? prev : next;
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [alerts.length]);

  // fallback poll for new messages — only while the socket is down
  useEffect(() => {
    if (!open || connected) return;
    const id = window.setInterval(async () => {
      if (msgs.length === 0) {
        fetchPage(null, "replace");
        return;
      }
      void fetchLatest();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [open, connected, msgs, fetchPage, fetchLatest]);

  // when opening, ensure scrolled to bottom; opening also consumes the badge and the alerts
  useEffect(() => {
    if (!open) return;
    setUnread(0);
    setAlerts([]);
    requestAnimationFrame(() => scrollToBottom());
  }, [open, scrollToBottom]);

 // block page scroll when panel open (body lock + iOS touch guard)
 useEffect(() => {
 if (!open) return;
 const prevBody = document.body.style.overflow;
 const prevHtml = document.documentElement.style.overflow;
 const prevPad = document.body.style.paddingRight;
 const scrollbarW = window.innerWidth - document.documentElement.clientWidth;
 document.body.style.overflow = "hidden";
 document.documentElement.style.overflow = "hidden";
 document.body.style.overscrollBehavior = "none";
 if (scrollbarW > 0) document.body.style.paddingRight = `${scrollbarW}px`;
 // iOS: keep long messages and drafts scrollable without moving the page.
 const onTouchMove = (e: TouchEvent) => {
 const t = e.target as Node | null;
 if (t && (listRef.current?.contains(t) || composerRef.current?.contains(t))) return;
 e.preventDefault();
 };
 document.addEventListener("touchmove", onTouchMove, { passive: false });
 return () => {
 document.body.style.overflow = prevBody;
 document.documentElement.style.overflow = prevHtml;
 document.body.style.paddingRight = prevPad;
 document.body.style.overscrollBehavior = "";
 document.removeEventListener("touchmove", onTouchMove);
 };
 }, [open]);

  // Esc to close + autofocus composer
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    // focus composer next frame
    const frame = requestAnimationFrame(() => composerRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return onChatDraft((incoming) => {
      setOpen(true);
      setComposer((current) => current.draft.text && current.draft.text !== incoming.text
        ? { ...current, suggestion: incoming }
        : { draft: incoming });
      if (openRef.current) composerRef.current?.focus();
    });
  }, [isAuthenticated]);

  /** Announce "I am typing" — client-throttled to one emit per 2.5s (the
  server throttles again per socket, so bursts can never spam the room). */
  const sendTypingHint = useCallback(() => {
    if (!isAuthenticated || !connected || !socket) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2500) return;
    lastTypingSentRef.current = now;
    socket.emit("chat:typing");
  }, [isAuthenticated, connected, socket]);

  const typingNames = useMemo(
    () => Object.values(typists).map((v) => v.name).slice(0, 3),
    [typists],
  );

  /** Each message is its own packet; a run of same-author packets only marks the first. */
  const items = useMemo(() => {
    const out: Array<{ msg: ChatMsg; dayIso: string | null; first: boolean }> = [];
    let lastDay = "";
    let lastAuthor: string | null = null;
    let lastTime = 0;
    for (const m of msgs) {
      const t = +new Date(m.createdAt);
      const d = new Date(m.createdAt);
      const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const newDay = dayKey !== lastDay;
      const first = newDay || lastAuthor !== m.userId || t - lastTime > RUN_MS;
      out.push({ msg: m, dayIso: newDay ? m.createdAt : null, first });
      lastDay = dayKey;
      lastAuthor = m.userId;
      lastTime = t;
    }
    return out;
  }, [msgs]);

  const canSend = isAuthenticated && input.trim().length > 0 && input.trim().length <= CHAT_LIMIT && !sending;
  const combined = suggestion ? (input ? input + "\n" : "") + suggestion.text : "";

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed) {
      setError(chatT.emptyContent);
      return;
    }
    if (trimmed.length > CHAT_LIMIT) {
      setError(chatT.tooLong);
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          setError(chatT.loginHint);
          return;
        }
        if (res.status === 429) {
          setError(chatT.rateLimited);
          return;
        }
        if (data?.error === "CONTENT_TOO_LONG") {
          setError(chatT.tooLong);
          return;
        }
        setError(chatT.error);
        return;
      }
      const msg = data.message as ChatMsg;
      const normalized = { ...msg, createdAt: new Date(msg.createdAt).toISOString() };
      knownIdsRef.current.add(normalized.id);
      setMsgs((prev) => {
        // The socket echo can land before this response — never render the same id twice.
        if (prev.some((p) => p.id === normalized.id)) return prev;
        const next = [...prev, normalized].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
        return next.length > 300 ? next.slice(-300) : next;
      });
      // The response can arrive after a new draft was typed or opened from HQ.
      setComposer((current) => current.draft === draft ? { ...current, draft: { text: "" } } : current);
      requestAnimationFrame(() => scrollToBottom(true));
    } catch {
      setError(chatT.error);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Floating button — HUD tactical, animated amber breathing */}
      <div className="chat-launcher group/btn fixed bottom-5 right-5 z-40 flex items-center">
        {/* hover label (desktop) */}
        <span
          className={[
            "pointer-events-none absolute right-full mr-3 hidden whitespace-nowrap border border-amber/30 bg-[#0e0e0d] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-amber shadow-[0_4px_16px_rgba(0,0,0,0.6)] transition-all duration-200 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] sm:block",
            open ? "translate-x-2 opacity-0" : "translate-x-0 opacity-0 group-hover/btn:opacity-100 group-hover/btn:translate-x-0",
          ].join(" ")}
          aria-hidden
        >
          {unread > 0 ? `${unread > 99 ? "99+" : unread} · ${chatT.title}` : chatT.title} <span className="opacity-60">— {chatT.hint}</span>
        </span>

        {/* Socket alerts — new transmissions raised above the launcher */}
        <div
          className="absolute bottom-full right-0 mb-3 flex w-[min(21rem,calc(100vw-2.5rem))] flex-col gap-2"
          aria-live="polite"
          onMouseEnter={() => {
            alertsHoverRef.current = true;
          }}
          onMouseLeave={() => {
            alertsHoverRef.current = false;
          }}
        >
          {alerts.map((a) => (
            <ChatAlertCard
              key={a.id}
              msg={a.msg}
              locale={locale}
              tag={chatT.notifyTag}
              ariaLabel={format(chatT.notifyAria, { name: a.msg.displayName ?? a.msg.username, text: a.msg.content })}
              onOpen={() => setOpen(true)}
            />
          ))}
        </div>

        <div className="relative">
          {/* ping ring when unread */}
          {unread > 0 && !open && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 animate-chat-ping border-2 border-amber [clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]"
            />
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? chatT.close : chatT.title}
            aria-expanded={open}
            className={[
              "relative flex size-14 items-center justify-center border-2 bg-gradient-to-br from-[#1e1e18] to-[#0a0a08] text-amber shadow-[0_8px_28px_rgba(0,0,0,0.6)] transition-all duration-200 [clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)]",
              "hover:scale-[1.07] hover:from-amber hover:to-[var(--hud-amber-border)] hover:text-black hover:shadow-[0_10px_36px_rgb(var(--hud-amber-glow)/0.45)] active:scale-[0.97]",
              open ? "border-amber bg-amber text-black shadow-[0_0_24px_rgb(var(--hud-amber-glow)/0.5)]" : "animate-chat-amber",
            ].join(" ")}
          >
            {/* corner ticks */}
            <span className="pointer-events-none absolute left-0 top-0 h-2.5 w-2.5 border-l-2 border-t-2 border-amber/70 group-hover/btn:border-black/30" aria-hidden />
            <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-amber/70 group-hover/btn:border-black/30" aria-hidden />
            {/* inner highlight */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-[2px] border border-white/10 [clip-path:polygon(8px_0,100%_0,100%_calc(100%-8px),calc(100%-8px)_100%,0_100%,0_8px)] opacity-30 group-hover/btn:opacity-20"
            />
            {/* icon morph */}
            <span className="relative flex items-center justify-center">
              <ChatBubbleLeftRightIcon
                className={[
                  "size-7 drop-shadow-[0_1px_6px_rgb(var(--hud-amber-glow)/0.35)] transition-all duration-200",
                  open ? "scale-0 rotate-90 opacity-0" : "scale-100 rotate-0 opacity-100 group-hover/btn:scale-110 group-hover/btn:-rotate-3",
                ].join(" ")}
                aria-hidden
              />
              <XMarkIcon
                className={[
                  "absolute size-7 transition-all duration-200",
                  open ? "scale-100 rotate-0 opacity-100" : "scale-0 -rotate-90 opacity-0",
                ].join(" ")}
                aria-hidden
              />
            </span>
            {/* unread badge */}
            {unread > 0 && !open && (
              <span className="absolute -right-1.5 -top-1.5 flex min-h-[22px] min-w-[22px] items-center justify-center rounded-full bg-amber px-1 py-0.5 font-mono text-[11px] font-bold leading-none text-black shadow-[0_2px_12px_rgb(var(--hud-amber-glow)/0.65)] animate-chat-badge">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
            {/* active dot when open */}
            {open && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" aria-hidden />}
          </button>
        </div>
      </div>

      {/* Panel — slides from right — HUD tactical */}
      <div
        aria-hidden={!open}
        inert={!open}
        className={[
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l-2 border-amber/25 bg-[#0a0a08] shadow-[0_0_48px_rgba(0,0,0,0.85),0_0_24px_rgba(242,169,0,0.10)] transition-transform duration-300 ease-out",
          "[clip-path:polygon(12px_0,100%_0,100%_100%,0_100%,0_12px)]",
          open ? "translate-x-0" : "translate-x-full",
        ].join(" ")}
      >
        {/* hazard tape + top glow */}
        <div className="hazard-tape h-[3px] shrink-0 opacity-90" aria-hidden />
        <div className="h-px shrink-0 bg-gradient-to-r from-transparent via-amber/30 to-transparent" aria-hidden />
        {/* Header — amber tinted, with live indicator */}
        <div className="flex items-center justify-between gap-3 border-b border-amber/10 bg-gradient-to-r from-[#151510] via-[#1a1a12] to-[#151510] px-4 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-9 items-center justify-center border border-amber/25 bg-amber/10 text-amber shadow-[0_0_12px_rgba(242,169,0,0.18)] [clip-path:polygon(5px_0,100%_0,100%_calc(100%-5px),calc(100%-5px)_100%,0_100%,0_5px)] shrink-0">
              <ChatBubbleLeftRightIcon className="size-[18px]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-display text-[13px] uppercase tracking-[0.18em] text-amber leading-none">{chatT.title}</p>
                {connected ? (
                  <span className="hidden sm:inline-flex items-center gap-1.5 border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-emerald-400">
                    <span className="size-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)] animate-pulse" aria-hidden />
                    LIVE
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-1.5 border border-amber/20 bg-amber/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-amber">
                    <span className="size-1.5 rounded-full bg-amber animate-pulse" aria-hidden />
                    {chatT.reconnecting}
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono text-[11px] uppercase tracking-widest text-dim/80 flex items-center gap-2">
                <span>{chatT.hint}</span>
                <span className="size-1 rounded-full bg-dim/30 hidden sm:inline-block" aria-hidden />
                <span className="text-dim/60">{msgs.length > 0 ? format(chatT.messageCount, { count: String(msgs.length) }) : '—'}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={chatT.close}
            className="inline-flex size-9 items-center justify-center border border-[#2a2a21] bg-[#1c1c18] text-dim hover:border-amber/30 hover:bg-amber hover:text-black transition-colors [clip-path:polygon(5px_0,100%_0,100%_calc(100%-5px),calc(100%-5px)_100%,0_100%,0_5px)] shrink-0"
          >
            <XMarkIcon className="size-5" />
          </button>
        </div>

        {/* Messages */}
        <div ref={listRef} className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[#080807] px-3 py-3 scrollbar-thin">
          {/* top sentinel for lazy loading */}
          <div ref={topSentinelRef} className="h-px shrink-0" aria-hidden />
          {hasMore && msgs.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!nextBefore || loadingMore) return;
                setLoadingMore(true);
                fetchPage(nextBefore, "prepend").finally(() => setLoadingMore(false));
              }}
              disabled={loadingMore}
              className="mx-auto mb-3 inline-flex items-center gap-1.5 border border-amber/20 bg-[#1a1a14] px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-dim hover:border-amber/30 hover:text-amber disabled:opacity-60 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
            >
              {loadingMore ? chatT.loading : chatT.loadMore}
            </button>
          )}

          {loading ? (
            <div className="space-y-2 py-6">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "animate-pulse border border-[#1e1e18] bg-[#121210] [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]",
                    i === 1 ? "ml-auto w-[68%]" : "w-[82%]",
                  )}
                >
                  <div className="flex items-center gap-2 border-b border-[#1e1e18] bg-black/25 px-2.5 py-1">
                    <div className="size-2 bg-[#242420]" />
                    <div className="h-2 w-16 bg-[#242420]" />
                    <div className="ml-auto h-2 w-8 bg-[#1e1e18]" />
                  </div>
                  <div className="space-y-2 px-3 py-2.5">
                    <div className="h-2.5 w-full bg-[#1e1e18]" />
                    <div className="h-2.5 w-3/5 bg-[#1a1a16]" />
                  </div>
                </div>
              ))}
            </div>
          ) : msgs.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-14 text-center">
              <div className="flex size-12 items-center justify-center border border-amber/15 bg-amber/5 text-amber/60 [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]">
                <ChatBubbleLeftRightIcon className="size-6" />
              </div>
              <p className="mt-4 font-display text-xs uppercase tracking-[0.16em] text-dim">{chatT.empty}</p>
              <p className="mt-1.5 max-w-[26ch] font-mono text-[11px] leading-relaxed text-dim/60">{chatT.hint}</p>
            </div>
          ) : (
            <div className="flex flex-col">
              {items.map(({ msg, dayIso, first }) => (
                <Fragment key={msg.id}>
                  {dayIso && <DayDivider iso={dayIso} locale={locale} />}
                  <div className={first ? "mt-4 first:mt-0" : "mt-1"}>
                    <ChatPacket
                      msg={msg}
                      first={first}
                      own={currentUserId !== null && msg.userId === currentUserId}
                      locale={locale}
                      youLabel={chatT.you}
                      onNavigate={() => setOpen(false)}
                    />
                  </div>
                </Fragment>
              ))}
            </div>
          )}

          {unread > 0 && (
            <button
              type="button"
              onClick={() => {
                setUnread(0);
                scrollToBottom(true);
              }}
              className="sticky bottom-2 z-10 mx-auto mt-3 inline-flex items-center gap-1.5 border border-amber/20 bg-amber px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-widest text-black shadow-[0_2px_0_rgba(0,0,0,0.45)] hover:bg-amber/90 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]"
            >
              {format(chatT.newMessages, { count: String(unread) })}
              <ArrowDownIcon className="size-3.5" aria-hidden />
            </button>
          )}
        </div>

        {/* Composer — HUD inset */}
        <div className="shrink-0 border-t border-amber/10 bg-gradient-to-b from-[#151510] to-[#10100e] p-3">
          {error && <p className="mb-2 border-l-2 border-red-500/40 bg-red-500/5 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-red-300">{error}</p>}
          {typingNames.length > 0 && (
            <p className="mb-2 flex items-center gap-2 font-mono text-[11px] tracking-widest text-amber/80" aria-live="polite">
              <span className="inline-flex gap-1" aria-hidden>
                <span className="size-1 rounded-full bg-amber animate-bounce [animation-delay:0ms]" />
                <span className="size-1 rounded-full bg-amber animate-bounce [animation-delay:150ms]" />
                <span className="size-1 rounded-full bg-amber animate-bounce [animation-delay:300ms]" />
              </span>
              {typingNames.length === 1
                ? format(chatT.typingOne, { name: typingNames[0]! })
                : format(chatT.typingMany, { names: typingNames.join(", ") })}
            </p>
          )}
          {isAuthenticated && suggestion && (
            <div className="mb-2 border-l-2 border-amber/50 bg-amber/5 px-3 py-2">
              <div role="status" className="text-base leading-snug text-zinc-200">
                <p className="font-mono text-xs uppercase tracking-widest text-amber">{chatT.suggestion}</p>
                <p className="line-clamp-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{suggestion.text}</p>
                {combined.length > CHAT_LIMIT && <p className="text-amber">{chatT.noRoom}</p>}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="hud-btn min-h-11 text-sm" disabled={sending || combined.length > CHAT_LIMIT}
                  onClick={() => {
                    setComposer({ draft: { text: combined, shortened: draft.shortened || suggestion.shortened } });
                    composerRef.current?.focus();
                  }}>
                  {chatT.insert}
                </button>
                <button type="button" className="hud-btn min-h-11 text-sm"
                  onClick={() => { setComposer({ draft }); composerRef.current?.focus(); }}>
                  {chatT.dismiss}
                </button>
              </div>
            </div>
          )}
          {isAuthenticated && draft.shortened && <p className="mb-2 text-base text-amber" role="status">{chatT.shortened}</p>}
          <div className="relative">
            <textarea
              ref={composerRef}
              disabled={!isAuthenticated}
              aria-label={chatT.hint}
              value={isAuthenticated ? input : ""}
              onChange={(e) => {
                const text = e.target.value;
                setComposer((current) => ({ ...current, draft: { text } }));
                sendTypingHint();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (canSend) handleSend();
                }
              }}
              rows={3}
              maxLength={CHAT_LIMIT}
              placeholder={isAuthenticated ? chatT.placeholder : chatT.loginHint}
              className="min-h-[64px] max-h-36 w-full resize-none border border-[#2a2a21] bg-[#080807] px-3.5 py-3 pr-[56px] font-mono text-[13px] leading-relaxed text-zinc-100 placeholder:text-dim/50 focus:border-amber/30 focus:outline-none focus:ring-1 focus:ring-amber/15 disabled:opacity-60 disabled:cursor-not-allowed [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)]"
            />
            <div className="pointer-events-none absolute inset-0 border border-transparent [clip-path:polygon(6px_0,100%_0,100%_calc(100%-6px),calc(100%-6px)_100%,0_100%,0_6px)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)]" aria-hidden />
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              aria-label={chatT.send}
              className="absolute bottom-3 right-2 inline-flex size-9 items-center justify-center border border-amber bg-amber text-black shadow-[0_4px_14px_rgba(242,169,0,0.30)] hover:bg-amber/90 hover:shadow-[0_6px_18px_rgba(242,169,0,0.35)] active:scale-[0.96] disabled:opacity-40 disabled:shadow-none [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)] transition-all"
            >
              <PaperAirplaneIcon className="size-[18px] translate-x-px" />
            </button>
          </div>
          {(() => {
            const len = isAuthenticated ? input.length : 0;
            const pct = len / CHAT_LIMIT;
            const col = pct > 0.95 ? "text-red-400" : pct > 0.8 ? "text-amber" : "text-dim/60";
            return (
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className={"font-mono text-[10px] tracking-widest transition-colors " + col}>{len}/{CHAT_LIMIT}</p>
                <p className="font-mono text-[10px] tracking-widest text-dim/40 hidden sm:block">{chatT.newlineHint}</p>
              </div>
            );
          })()}
          {!isAuthenticated && (
            <p className="mt-2 flex items-center gap-2 border border-amber/15 bg-amber/5 px-2.5 py-1.5 font-mono text-[10px] tracking-widest text-amber/80 [clip-path:polygon(4px_0,100%_0,100%_calc(100%-4px),calc(100%-4px)_100%,0_100%,0_4px)]">
              <span className="size-1.5 rounded-full bg-amber animate-pulse" aria-hidden />
              {chatT.loginHint} —{" "}
              <Link href="/login" className="underline decoration-dotted underline-offset-2 hover:text-amber">
                {chatT.loginAction}
              </Link>
            </p>
          )}
        </div>
      </div>

      {/* Backdrop when open */}
      {open && <button aria-label={chatT.close} onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px]" />}
    </>
  );
}
