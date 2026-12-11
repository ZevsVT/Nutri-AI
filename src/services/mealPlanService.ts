import { apiRequest } from "./apiClient";
import type { CatalogRecipe } from "./recipeService";

export type PlanMealType = "BREAKFAST" | "LUNCH" | "DINNER";

export interface MealPlanInput {
  startDate: string;
  days: number;
  servings: number;
  mealTypes: PlanMealType[];
}

export interface SavedMealPlan extends MealPlanInput {
  energyGoal: number;
  entries: Array<{ date: string; mealType: PlanMealType; recipeId: string | null }>;
  recipes: CatalogRecipe[];
}

export async function getMealPlan(signal: AbortSignal) {
  return (await apiRequest<SavedMealPlan | null>("/meal-plan", { signal })).data;
}

export async function saveMealPlan(input: MealPlanInput, signal: AbortSignal) {
  return (await apiRequest<SavedMealPlan>("/meal-plan", { method: "POST", body: JSON.stringify(input), signal })).data;
}
