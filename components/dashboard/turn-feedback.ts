"use client";

import { createContext, useCallback, useContext, useEffect } from "react";

import type { BoardJourney, WheelOutcome } from "@/lib/engine";

export interface TurnFeedbackResult {
  journey?: BoardJourney;
  wheel?: WheelOutcome;
}

/** The dashboard stays mounted when a finished turn removes the form that submitted it. */
export const TurnFeedbackContext = createContext<{
  confirmedTurnId?: string;
  goal?: number | null;
  holdInventory: () => () => void;
  capture<T extends TurnFeedbackResult>(result: Promise<T>): Promise<T>;
} | null>(null);

/** Nested previews release only their own hold on the pending reward. */
export function useInventoryOverlay(open: boolean) {
  const hold = useContext(TurnFeedbackContext)?.holdInventory;
  useEffect(() => {
    if (open) return hold?.();
  }, [open, hold]);
}

export function useTurnFeedbackAction<T extends TurnFeedbackResult>(
  action: (previous: T, form: FormData) => Promise<T>,
  standaloneWheel?: (wheel: WheelOutcome) => void,
) {
  const feedback = useContext(TurnFeedbackContext);
  return useCallback(async (previous: T, form: FormData) => {
    const result = action(previous, form);
    if (feedback) return feedback.capture(result);
    const completed = await result;
    if (completed.wheel && completed.wheel.kind !== "fallback") standaloneWheel?.(completed.wheel);
    return completed;
  }, [action, feedback, standaloneWheel]);
}
