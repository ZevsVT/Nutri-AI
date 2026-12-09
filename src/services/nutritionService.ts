import { apiRequest } from "./apiClient";
import { localDateTime, type SavedMeal, type SavedNutrition } from "./mealService";

interface DailyNutrition {
  totals: SavedNutrition;
  mealCount: number;
  meals: SavedMeal[];
}

export interface NutritionDay {
  date: string;
  totals: SavedNutrition;
  mealCount: number;
}

export interface WeeklyNutrition {
  days: NutritionDay[];
  totals: SavedNutrition;
  mealCount: number;
}

export function nutritionValue(value: number | null, unit: string) {
  return value === null
    ? "Unknown"
    : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}

export async function getDailyNutrition(date: string, signal: AbortSignal) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = new URLSearchParams({ date, timeZone });
  return (await apiRequest<DailyNutrition>(`/nutrition/daily?${query}`, { signal })).data;
}

export async function getWeeklyNutrition(ending: string, signal: AbortSignal) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const query = new URLSearchParams({ ending, timeZone });
  return (await apiRequest<WeeklyNutrition>(`/nutrition/weekly?${query}`, { signal })).data;
}

export const localDay = (date = new Date()) => localDateTime(date).slice(0, 10);
