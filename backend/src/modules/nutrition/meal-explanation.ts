import { AppError } from "../../common/errors/app-error.js";
import type { NutritionChatProvider } from "../../integrations/ai/openai-nutrition-chat.js";
import type { MealDto } from "../api/api.service.js";

const nutrients = [
  "calories",
  "protein",
  "carbohydrates",
  "fat",
  "fiber",
] as const;

export async function explainConfirmedMeal(
  meal: MealDto,
  provider?: NutritionChatProvider,
) {
  if (meal.status !== "CONFIRMED") {
    throw new AppError(
      "INVALID_STATE",
      "Confirm this meal before requesting its explanation",
    );
  }
  const missing = nutrients.filter(
    (nutrient) => meal.totals[nutrient] === null,
  );
  const contributors = nutrients.flatMap((nutrient) => {
    if (meal.totals[nutrient] === null) return [];
    let largest: { itemId: string; value: number } | undefined;
    for (const item of meal.items) {
      const value = item.nutrition?.[nutrient];
      if (value != null && value > (largest?.value ?? 0)) {
        largest = { itemId: item.id, value };
      }
    }
    return largest ? [{ nutrient, ...largest }] : [];
  });
  const evidence = {
    mealId: meal.id,
    totals: meal.totals,
    missing,
    contributors,
  };
  const overview = await provider
    ?.answer(
      {
        totals: meal.totals,
        missing,
        itemCount: meal.items.length,
        largestContributions: contributors.map(({ nutrient, value }) => ({
          nutrient,
          value,
        })),
      },
      "Explain this one confirmed meal in up to three short sentences. Use only the recorded totals and nutrition coverage. Do not compare it to daily targets or guess effects on the person.",
      [],
    )
    .catch(() => undefined);
  return {
    mode: overview ? ("ai" as const) : ("snapshot" as const),
    overview:
      overview ??
      "This breakdown uses the portions and nutrition values saved when you confirmed the meal.",
    evidence,
  };
}
