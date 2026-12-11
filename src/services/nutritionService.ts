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
  personalInsights: {
    loggedDays: number;
    comparisons: Array<{
      nutrient: keyof SavedNutrition;
      goal: number;
      average: number | null;
      daysWithData: number;
      daysAtOrAboveGoal: number;
    }>;
  };
}

export function nutritionValue(value: number | null, unit: string) {
  return value === null
    ? "Unknown"
    : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}

export async function getDailyNutrition(date: string, signal: AbortSignal, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const query = new URLSearchParams({ date, timeZone });
  return (await apiRequest<DailyNutrition>(`/nutrition/daily?${query}`, { signal })).data;
}

export async function getWeeklyNutrition(ending: string, signal: AbortSignal, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const query = new URLSearchParams({ ending, timeZone });
  return (await apiRequest<WeeklyNutrition>(`/nutrition/weekly?${query}`, { signal })).data;
}

export function localDay(date = new Date(), timeZone?: string) {
  if (!timeZone) return localDateTime(date).slice(0, 10);
  const formatter = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
