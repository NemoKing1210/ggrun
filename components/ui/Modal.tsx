"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/shared/utils/cn";

const EXIT_MS = 160; // must match hud-backdrop-out / hud-panel-out durations

/**
 * Body scroll lock, shared across every modal instance.
 *
 * It has to be shared because modals overlap: the wheel opens while the
 * confirmation dialog that triggered it is still playing its 160ms exit
 * animation, so for a moment two are mounted. With a per-instance
 * save/restore the second one captured the *first one's* `hidden` as the
 * value to put back, and restored it after the last modal closed — leaving
 * the page permanently unscrollable, which reads to a player as the app
 * freezing right after "you got an effect".
 *
 * A counter fixes the general case: the first lock records the real original
 * style, the last unlock puts it back. Order of mounts and unmounts stops
 * mattering.
 */
let scrollLocks = 0;
let savedOverflow = "";
let savedPaddingRight = "";
const openPanels: { panel: HTMLElement; opener: HTMLElement | null }[] = [];
const focusable = "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=true]";

function trapTab(event: KeyboardEvent, panel: HTMLElement) {
  const controls = [...panel.querySelectorAll<HTMLElement>(focusable)].filter((el) =>
    (el.tabIndex >= 0 || (el.matches("summary") && !el.hasAttribute("tabindex"))) &&
    !el.matches(":disabled, input[type=hidden]") && !el.closest("[hidden], [inert]") &&
    el.checkVisibility?.({ visibilityProperty: true }) !== false);
  const active = document.activeElement;
  const insideControls = controls.some((el) => el === active);
  if (!insideControls || active === (event.shiftKey ? controls[0] : controls.at(-1))) {
    event.preventDefault();
    ((event.shiftKey ? controls.at(-1) : controls[0]) ?? panel).focus();
  }
}

function lockBodyScroll(): void {
  if (scrollLocks === 0) {
    savedOverflow = document.body.style.overflow;
    savedPaddingRight = document.body.style.paddingRight;
    // Compensate for the scrollbar the lock removes, or the page jumps.
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
  }
  scrollLocks += 1;
}

function unlockBodyScroll(): void {
  scrollLocks = Math.max(0, scrollLocks - 1);
  if (scrollLocks === 0) {
    document.body.style.overflow = savedOverflow;
    document.body.style.paddingRight = savedPaddingRight;
  }
}

/**
 * HUD modal with entrance (backdrop fade + panel scale/slide) and exit
 * animations. Rendered through a portal to document.body: "position: fixed"
 * is relative to the nearest ancestor with a transform/filter (e.g. the
 * page-transition wrapper retains one via animation fill-mode), so the overlay
 * must escape the React tree to be sized against the real viewport. Locks body
 * scroll,
 * closes on Escape and backdrop click, traps focus in the panel.
 *
 * `open` is controlled from the parent; the exit animation plays before
 * `onClose` result unmounts the content (parent keeps it mounted while
 * `open` is true). While closing, the last non-null children are rendered
 * so the panel does not collapse mid-animation.
 */
export function Modal({
  open,
  onClose,
  children,
  panelClassName,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  panelClassName?: string;
  labelledBy?: string;
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimer = useRef<number | null>(null);
  const lastChildrenRef = useRef(children);
  if (open) {
    lastChildrenRef.current = children;
  }

  // Mount / schedule exit
  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      closeTimer.current = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, EXIT_MS);
    }
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A reward may open over a map reference. Only the top panel owns the keyboard.
  useEffect(() => {
    if (!rendered) return;
    const onKey = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (e.defaultPrevented || !panel || openPanels.at(-1)?.panel !== panel) return;
      if (e.key === "Escape" && !closing) {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab") trapTab(e, panel);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rendered, closing, onClose]);

  // Scroll lock — see lockBodyScroll above for why it is shared, not per-instance.
  useEffect(() => {
    if (!rendered) return;
    lockBodyScroll();
    return unlockBodyScroll;
  }, [rendered]);

  // Keep the original opener even when a dialog underneath another one exits first.
  useEffect(() => {
    const panel = panelRef.current;
    if (!rendered || !panel) return;
    const entry = { panel, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null };
    openPanels.push(entry);
    panel.focus({ preventScroll: true });
    return () => {
      const index = openPanels.indexOf(entry);
      const above = openPanels[index + 1];
      if (above && panel.contains(above.opener)) above.opener = entry.opener;
      openPanels.splice(index, 1);
      if (above || (document.activeElement !== document.body && !panel.contains(document.activeElement))) return;
      const underlying = openPanels.at(-1)?.panel;
      const opener = entry.opener;
      const destination = opener?.isConnected && (!underlying || underlying.contains(opener)) ? opener : underlying;
      destination?.focus({ preventScroll: true });
    };
  }, [rendered]);

  if (!rendered) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={labelledBy}
      className={cn(
        "fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm",
        closing ? "animate-hud-backdrop-out" : "animate-hud-backdrop-in",
      )}
      onClick={() => {
        if (!closing) onClose();
      }}
    >
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          ref={panelRef}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "hud-card relative w-full max-w-lg p-5 outline-none sm:p-6",
            closing ? "animate-hud-panel-out" : "animate-hud-panel-in",
            panelClassName,
          )}
        >
          {lastChildrenRef.current}
        </div>
      </div>
    </div>,
    document.body,
  );
}
