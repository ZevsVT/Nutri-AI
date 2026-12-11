import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { explainMeal, type SavedMeal, type SavedMealExplanation } from "../../services/mealService";
import { nutritionValue } from "../../services/nutritionService";
import { Button } from "./Button";
import { nutrients } from "./NutritionSummary";

export function MealExplanation({ meal, onExpired }: { meal: SavedMeal; onExpired: () => void }) {
  const [result, setResult] = useState<SavedMealExplanation>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController>(null);
  useEffect(() => () => requestRef.current?.abort(), []);

  async function load() {
    if (requestRef.current) return;
    const request = new AbortController();
    requestRef.current = request;
    setLoading(true);
    setError("");
    try {
      const explanation = await explainMeal(meal.id, request.signal);
      if (!request.signal.aborted) setResult(explanation);
    } catch (failure) {
      if (request.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : "Could not explain this meal.");
    } finally {
      requestRef.current = null;
      if (!request.signal.aborted) setLoading(false);
    }
  }

  return (
    <section aria-label="Meal explanation">
      {!result && (
        <>
          <Button size="sm" loading={loading} onClick={() => void load()}>
            {loading ? "Explaining meal" : error ? "Retry explanation" : "Explain this meal"}
          </Button>
          <p>When AI is available, it receives nutrient values and the number of meal items.</p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div aria-live="polite">
          <h4>{result.mode === "ai" ? "AI meal explanation" : "Saved nutrition breakdown"}</h4>
          <p>{result.overview}</p>
          {result.evidence.contributors.length > 0 && (
            <>
              <p>Largest recorded contributor by nutrient</p>
              <ul>
                {nutrients.map(([key, label, unit]) => {
                  const contribution = result.evidence.contributors.find((entry) => entry.nutrient === key);
                  const item = meal.items.find((entry) => entry.id === contribution?.itemId);
                  return contribution && item && (
                    <li key={key}>{label} · {item.displayName} · {nutritionValue(contribution.value, unit)}</li>
                  );
                })}
              </ul>
            </>
          )}
          {result.evidence.missing.length > 0 && (
            <p>Missing from the saved nutrition: {nutrients
              .filter(([key]) => result.evidence.missing.includes(key))
              .map(([, label]) => label).join(", ")}.</p>
          )}
        </div>
      )}
    </section>
  );
}
