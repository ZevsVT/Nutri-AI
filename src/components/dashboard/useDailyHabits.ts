import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { getDailyHabits, logPlant, logWater, type DailyHabits } from "../../services/habitService";

type HabitWrite = (signal: AbortSignal) => Promise<unknown>;

export function useDailyHabits(day: string, timeZone: string, onExpired: () => void) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data: DailyHabits | null }>();
  const [busy, setBusy] = useState(false);
  const [retryWrite, setRetryWrite] = useState<HabitWrite | null>(null);
  const writing = useRef<AbortController>(null);
  const key = `${day}:${timeZone}:${revision}`;
  const current = result?.key === key ? result : undefined;
  const reload = () => setRevision((value) => value + 1);

  useEffect(() => () => writing.current?.abort(), []);

  useEffect(() => {
    const request = new AbortController();
    getDailyHabits(day, timeZone, request.signal).then((data) => {
      if (!request.signal.aborted) setResult({ key, data });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setResult({ key, data: null });
    });
    return () => request.abort();
  }, [day, key, onExpired, timeZone]);

  async function write(action: HabitWrite) {
    if (writing.current) return;
    const request = new AbortController();
    writing.current = request;
    setBusy(true);
    setRetryWrite(null);
    try {
      await action(request.signal);
      if (!request.signal.aborted) reload();
    } catch (error) {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setRetryWrite(() => action);
    } finally {
      writing.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return {
    current,
    busy,
    reload,
    retry: retryWrite ? () => void write(retryWrite) : null,
    cancelRetry: () => { setRetryWrite(null); reload(); },
    addWater: (amountMl: number) => {
      const entry = { amountMl, loggedAt: new Date().toISOString(), clientEntryId: crypto.randomUUID() };
      void write((signal) => logWater(entry, signal));
    },
    addPlant: (name: string) => void write((signal) => logPlant(name, day, signal)),
  };
}
