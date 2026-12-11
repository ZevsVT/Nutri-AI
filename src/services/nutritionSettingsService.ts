import type { UserGoals } from "../types";
import { apiRequest } from "./apiClient";

export interface NutritionPreferences {
  timeZone: string;
  dietaryPreference: string | null;
  foodPreferences: string[];
  foodExclusions: string[];
}

export interface NutritionSettings {
  goals: UserGoals;
  preferences: NutritionPreferences;
}

export async function getNutritionSettings(signal: AbortSignal) {
  return (await apiRequest<NutritionSettings>("/profile/nutrition", { signal })).data;
}

export async function updateNutritionSettings(update: Partial<NutritionSettings>, signal: AbortSignal) {
  return (await apiRequest<NutritionSettings>("/profile/nutrition", {
    method: "PATCH", body: JSON.stringify(update), signal,
  })).data;
}
