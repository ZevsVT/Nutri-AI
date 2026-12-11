import { apiRequest } from "./apiClient";
import type { SavedMeal } from "./mealService";

export interface CatalogRecipe {
  id: string;
  name: { vi: string; en: string | null };
  description: string | null;
  cuisine: string | null;
  servings: number;
  prepTime: number | null;
  cookTime: number | null;
  dietTags: string[];
  mealTypes: SavedMeal["mealType"][];
  instructions: string[];
  ingredients: Array<{ name: string; quantity: number; unit: string }>;
  matchedFoods?: string[];
  nutrition: { calories: string; protein: string; carbohydrates: string; fat: string; fiber: string } | null;
}

export async function listVietnameseRecipes(personalized: boolean, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ page: String(page), pageSize: "12" });
  if (!personalized) query.set("cuisine", "Vietnamese");
  const path = personalized ? "/recipes/recommendations" : "/recipes";
  return apiRequest<CatalogRecipe[]>(`${path}?${query}`, { signal });
}
