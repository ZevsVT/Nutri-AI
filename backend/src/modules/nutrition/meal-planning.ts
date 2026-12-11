import { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import type { rankVietnameseRecipes } from "./recipe-recommendations.js";

const slot = z.enum(["BREAKFAST", "LUNCH", "DINNER"]);
export const mealPlanSchema = z
  .object({
    startDate: z.iso
      .date()
      .refine((value) => value >= "0001-01-01" && value <= "9999-12-25"),
    days: z.number().int().min(1).max(7),
    servings: z.number().int().min(1).max(8),
    mealTypes: z
      .array(slot)
      .min(1)
      .max(3)
      .refine(
        (value) => new Set(value).size === value.length,
        "Choose each meal once",
      ),
  })
  .strict();

export type MealPlanInput = z.infer<typeof mealPlanSchema>;
const planSnapshotSchema = mealPlanSchema.extend({
  entries: z
    .array(
      z.object({
        date: z.iso.date(),
        mealType: slot,
        recipeId: z.uuid().nullable(),
      }),
    )
    .min(1)
    .max(21),
});
export type MealPlanSnapshot = z.infer<typeof planSnapshotSchema>;
type RankedRecipes = ReturnType<typeof rankVietnameseRecipes>;

export function planMeals(
  input: MealPlanInput,
  recipes: RankedRecipes,
): MealPlanSnapshot {
  const timesSelected = new Map<string, number>();
  const mealTypes = slot.options.filter((type) =>
    input.mealTypes.includes(type),
  );
  const entries = Array.from({ length: input.days }, (_, offset) => {
    const day = new Date(input.startDate);
    day.setUTCDate(day.getUTCDate() + offset);
    const date = day.toISOString().slice(0, 10);
    const selectedToday = new Set<string>();
    return mealTypes.map((mealType) => {
      const choices = recipes.filter((recipe) =>
        recipe.mealTypes.includes(mealType),
      );
      choices.sort(
        (left, right) =>
          Number(selectedToday.has(left.id)) -
            Number(selectedToday.has(right.id)) ||
          (timesSelected.get(left.id) ?? 0) -
            (timesSelected.get(right.id) ?? 0),
      );
      const recipeId = choices[0]?.id ?? null;
      if (recipeId) {
        selectedToday.add(recipeId);
        timesSelected.set(recipeId, (timesSelected.get(recipeId) ?? 0) + 1);
      }
      return { date, mealType, recipeId };
    });
  }).flat();
  if (!entries.some((entry) => entry.recipeId)) {
    throw new AppError(
      "NUTRITION_DATA_UNAVAILABLE",
      "No published recipes match these meal times and preferences",
    );
  }
  return { ...input, mealTypes, entries };
}

export function mealPlanDto(
  snapshot: unknown,
  recipes: RankedRecipes,
  energyGoal: number,
) {
  const plan = planSnapshotSchema.parse(snapshot);
  const eligibleIds = new Set(recipes.map((recipe) => recipe.id));
  const entries = plan.entries.map((entry) => ({
    ...entry,
    recipeId:
      entry.recipeId && eligibleIds.has(entry.recipeId) ? entry.recipeId : null,
  }));
  const selectedIds = new Set(entries.map((entry) => entry.recipeId));
  return {
    ...plan,
    entries,
    energyGoal,
    recipes: recipes.filter((recipe) => selectedIds.has(recipe.id)),
  };
}
