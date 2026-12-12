"use client";

import { useEffect, useRef } from "react";

/**
 * Revalidates page data on window focus, tab visibility return, and a lightweight
 * 15s background interval, automatically pausing while a modal/drawer is open.
 */
export function useCrossAccountRefresh(
  onRefresh: () => void | Promise<void>,
  isPaused: boolean = false,
  intervalMs: number = 15000
) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    if (isPaused) return;

    const trigger = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refreshRef.current();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        trigger();
      }
    };

    window.addEventListener("focus", trigger);
    document.addEventListener("visibilitychange", handleVisibility);
    const timer = window.setInterval(trigger, intervalMs);

    return () => {
      window.removeEventListener("focus", trigger);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(timer);
    };
  }, [isPaused, intervalMs]);
}
