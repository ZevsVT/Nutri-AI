import type { SavedNutrition } from "./mealService";
import { apiRequest } from "./apiClient";

export interface AssistantTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantReply {
  message: string;
  mode: "ai" | "summary";
  evidence: {
    date: string;
    timeZone: string;
    mealCount: number;
    totals: SavedNutrition;
    targets: SavedNutrition;
  };
}

export async function askNutritionAssistant(message: string, history: AssistantTurn[], signal: AbortSignal) {
  return (await apiRequest<AssistantReply>("/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message, history: history.slice(-6) }),
    signal,
  })).data;
}
