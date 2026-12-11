import { apiRequest } from "./apiClient";
import { API_BASE_URL } from "./apiBaseUrl";

export interface MealEntryInput {
  foodId: string;
  displayName?: string;
  quantity: number;
  unit: string;
}

export interface SavedNutrition {
  calories: number | null;
  protein: number | null;
  carbohydrates: number | null;
  fat: number | null;
  fiber: number | null;
}

export interface SavedMeal {
  id: string;
  name: string;
  mealType: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK" | "OTHER";
  status: string;
  notes: string | null;
  capturedAt: string;
  confirmedAt: string | null;
  imageReference: string | null;
  totals: SavedNutrition;
  items: Array<MealEntryInput & {
    id: string;
    nutrition?: SavedNutrition;
    provenance?: { source: string; version: string; servingAmount: number; servingUnit: string };
  }>;
}

export const mealTypes = {
  BREAKFAST: "Breakfast", LUNCH: "Lunch", DINNER: "Dinner", SNACK: "Snack", OTHER: "Other",
} satisfies Record<SavedMeal["mealType"], string>;

type MealMetadata = Pick<SavedMeal, "name" | "mealType" | "capturedAt"> & { notes?: string };

export function localDateTime(value = new Date()) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export async function listMeals(filters: {
  page: number;
  day: string;
  timeZone: string;
  mealType: string;
  status: string;
}, signal: AbortSignal) {
  const query = new URLSearchParams({ page: String(filters.page), pageSize: "20" });
  if (filters.day) {
    query.set("date", filters.day);
    query.set("timeZone", filters.timeZone);
  }
  if (filters.mealType) query.set("mealType", filters.mealType);
  if (filters.status) query.set("status", filters.status);
  return apiRequest<SavedMeal[]>(`/meals?${query}`, { signal });
}

export async function createMeal(input: MealMetadata & { items: MealEntryInput[] }) {
  return (await apiRequest<SavedMeal>("/meals", {
    method: "POST", body: JSON.stringify(input),
  })).data;
}

export async function updateMeal(id: string, input: Partial<MealMetadata>) {
  return (await apiRequest<SavedMeal>(`/meals/${id}`, {
    method: "PATCH", body: JSON.stringify(input),
  })).data;
}

export async function deleteMeal(id: string) {
  await apiRequest(`/meals/${id}`, { method: "DELETE" });
}

export interface CatalogFood {
  id: string;
  name: { vi: string; en: string | null };
  servingUnit?: string | null;
  nutrition?: { servingAmount: number; servingUnit: string };
}

export async function searchCatalog(query: string, signal: AbortSignal) {
  const params = new URLSearchParams({ q: query, locale: "vi", pageSize: "12" });
  return (await apiRequest<CatalogFood[]>(`/foods/search?${params}`, { signal })).data;
}

export async function readMeal(id: string, signal?: AbortSignal) {
  return (await apiRequest<SavedMeal>(`/meals/${id}`, { signal })).data;
}

export interface SavedMealExplanation {
  mode: "ai" | "snapshot";
  overview: string;
  evidence: {
    mealId: string;
    totals: SavedNutrition;
    missing: Array<keyof SavedNutrition>;
    contributors: Array<{ nutrient: keyof SavedNutrition; itemId: string; value: number }>;
  };
}

export async function explainMeal(id: string, signal: AbortSignal) {
  return (await apiRequest<SavedMealExplanation>(`/meals/${encodeURIComponent(id)}/explanation`, { method: "POST", signal })).data;
}

export function mealPhotoUrl(reference: string | null) {
  const id = /^storage:\/\/object\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.exec(reference ?? "")?.[1];
  return id ? `${API_BASE_URL}/api/v1/storage/objects/${id}` : null;
}
