import type { NutritionTotals } from "../api/api.service.js";
import type { NutritionSettingsUpdate } from "../api/api.schemas.js";

export function nutritionTargets(
  goals: NonNullable<NutritionSettingsUpdate["goals"]>,
) {
  return {
    calories: goals.calories,
    protein: goals.protein,
    carbohydrates: goals.carbs,
    fat: goals.fat,
    fiber: goals.fiber,
  };
}

export function weeklyGoalComparisons(
  days: Array<{ totals: NutritionTotals; mealCount: number }>,
  targets: ReturnType<typeof nutritionTargets>,
) {
  const loggedDays = days.filter((day) => day.mealCount > 0);
  const comparisons = (
    Object.keys(targets) as Array<keyof NutritionTotals>
  ).map((nutrient) => {
    const values = loggedDays.flatMap((day) => {
      const value = day.totals[nutrient];
      return value === null ? [] : [value];
    });
    const goal = targets[nutrient];
    return {
      nutrient,
      goal,
      average:
        values.length > 0
          ? values.reduce((sum, value) => sum + value, 0) / values.length
          : null,
      daysWithData: values.length,
      daysAtOrAboveGoal: values.filter((value) => value >= goal).length,
    };
  });
  return { loggedDays: loggedDays.length, comparisons };
}
