import { apiRequest } from "./apiClient";

export interface DailyHabits {
  waterMl: number;
  plants: string[];
}

export async function getDailyHabits(date: string, signal?: AbortSignal) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = new URLSearchParams({ date, timeZone });
  return (await apiRequest<DailyHabits>(`/habits/daily?${query}`, { signal })).data;
}

export async function logWater(entry: { amountMl: number; loggedAt: string; clientEntryId: string }, signal: AbortSignal) {
  await apiRequest("/water", { method: "POST", body: JSON.stringify(entry), signal });
}

export async function logPlant(name: string, date: string, signal: AbortSignal) {
  return (await apiRequest<{ added: boolean }>("/habits/plants", {
    method: "POST", body: JSON.stringify({ name, date }), signal,
  })).data;
}
