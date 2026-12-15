import type {
  NutritionChatProvider,
  NutritionChatTurn,
} from "../../integrations/ai/openai-nutrition-chat.js";
import type { BusinessApiService } from "../api/api.service.js";
import { nutritionTargets } from "./goal-comparisons.js";
import { calendarDate } from "./calendar-day.js";
import { nutritionSafetyReply } from "./nutrition-safety.js";

const nutrients = [
  ["calories", "Energy", "kcal"],
  ["protein", "Protein", "g"],
  ["carbohydrates", "Carbohydrates", "g"],
  ["fat", "Fat", "g"],
  ["fiber", "Fiber", "g"],
] as const;

export async function answerNutritionQuestion(
  service: Pick<BusinessApiService, "nutritionSettings" | "dailyNutrition">,
  provider: NutritionChatProvider | undefined,
  userId: string,
  question: string,
  history: NutritionChatTurn[],
  now = new Date(),
  beforeProvider?: () => Promise<void>,
) {
  const { goals, preferences } = await service.nutritionSettings(userId);
  const timeZone = preferences.timeZone;
  const date = calendarDate(now, timeZone);
  const { mealCount, totals } = await service.dailyNutrition(
    userId,
    new Date(date),
    timeZone,
  );
  const targets = nutritionTargets(goals);
  const evidence = { date, timeZone, mealCount, totals, targets };
  const context = ["confirmed_meals", "daily_nutrition", "nutrition_goals"];
  const safetyReply = nutritionSafetyReply(question);
  if (safetyReply)
    return {
      message: safetyReply,
      mode: "summary" as const,
      context: [],
      evidence,
    };
  if (provider) await beforeProvider?.();
  const answer = await provider
    ?.answer(evidence, question, history)
    .catch(() => undefined);
  if (answer) {
    const blockedAnswer = nutritionSafetyReply(question, answer);
    return {
      message: blockedAnswer ?? answer,
      mode: blockedAnswer ? ("summary" as const) : ("ai" as const),
      context,
      evidence,
    };
  }

  const summary = nutrients.map(([key, label, unit]) => {
    const value = totals[key];
    return value === null
      ? `${label}: unknown from the saved meals`
      : `${label}: ${Number(value.toFixed(2))} / ${targets[key]} ${unit}`;
  });
  return {
    message:
      mealCount === 0
        ? "There are no confirmed meals for this day. Confirm a meal in the Food Diary to see its nutrition here."
        : [
            `Your diary contains ${mealCount} confirmed ${mealCount === 1 ? "meal" : "meals"} today.`,
            ...summary,
          ].join("\n"),
    mode: "summary" as const,
    context,
    evidence,
  };
}
