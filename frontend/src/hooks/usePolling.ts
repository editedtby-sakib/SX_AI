import { useCallback, useEffect, useRef, useState } from "react";

/** Calls `fn` now and every `intervalMs` (paused while the tab is hidden). */
export function usePolling<T>(fn: () => Promise<T>, intervalMs: number, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const refresh = useCallback(async () => {
    try {
      const result = await fnRef.current();
      setData(result);
      setError(null);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    if (!intervalMs) return;
    const id = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [refresh, intervalMs, enabled]);

  return { data, error, loading, refresh, setData };
}

export function useClock(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
