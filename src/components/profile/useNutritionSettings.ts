import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { getNutritionSettings, updateNutritionSettings, type NutritionSettings } from "../../services/nutritionSettingsService";

export function useNutritionSettings(userId: string | undefined, onExpired: () => void) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data: NutritionSettings | null }>();
  const request = useRef<AbortController>(null);
  const key = `${userId}:${retry}`;
  const current = userId && result?.key === key ? result : undefined;

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    request.current = controller;
    getNutritionSettings(controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setResult({ key, data: null });
    });
    return () => {
      controller.abort();
      request.current = null;
    };
  }, [key, userId, onExpired]);

  async function save(update: Partial<NutritionSettings>) {
    const signal = request.current?.signal;
    if (!signal || !current?.data) throw new Error("Sign in to save your nutrition settings.");
    try {
      const data = await updateNutritionSettings(update, signal);
      if (!signal.aborted) setResult({ key, data });
    } catch (error) {
      if (!signal.aborted && error instanceof ApiError && error.status === 401) onExpired();
      throw error;
    }
  }

  return { current, save, reload: () => setRetry((value) => value + 1) };
}
