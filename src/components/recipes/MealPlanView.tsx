import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { getMealPlan, saveMealPlan, type MealPlanInput, type PlanMealType, type SavedMealPlan } from "../../services/mealPlanService";
import { localDay, nutritionValue } from "../../services/nutritionService";
import type { CatalogRecipe } from "../../services/recipeService";
import { mealTypes } from "../../services/mealService";
import { Button } from "../common/Button";
import { RecipeDetailModal } from "./RecipeDetailModal";

const planSlots: PlanMealType[] = ["BREAKFAST", "LUNCH", "DINNER"];

export function MealPlanView({ timeZone, onExpired }: { timeZone: string; onExpired: () => void }) {
  const [draft, setDraft] = useState<MealPlanInput>(() => ({
    startDate: localDay(new Date(), timeZone), days: 7, servings: 2, mealTypes: planSlots,
  }));
  const [plan, setPlan] = useState<SavedMealPlan | null | undefined>();
  const [readError, setReadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<CatalogRecipe | null>(null);
  const writeRequest = useRef<AbortController>(null);
  useEffect(() => () => writeRequest.current?.abort(), []);

  useEffect(() => {
    const request = new AbortController();
    getMealPlan(request.signal).then((result) => {
      if (request.signal.aborted) return;
      setPlan(result);
      if (result) setDraft({ startDate: result.startDate, days: result.days, servings: result.servings, mealTypes: result.mealTypes });
    }).catch((failure: unknown) => {
      if (request.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setReadError("Could not load your saved meal plan.");
    });
    return () => request.abort();
  }, [onExpired, retry]);

  async function generate() {
    if (writeRequest.current || !draft.mealTypes.length) return;
    const request = new AbortController();
    writeRequest.current = request;
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      const result = await saveMealPlan(draft, request.signal);
      if (!request.signal.aborted) {
        setPlan(result);
        setSaved(true);
      }
    } catch (failure) {
      if (request.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setSaveError(failure instanceof Error ? failure.message : "Could not save your meal plan.");
    } finally {
      writeRequest.current = null;
      if (!request.signal.aborted) setSaving(false);
    }
  }

  if (readError) return <p role="alert">{readError} <Button onClick={() => { setReadError(""); setRetry((value) => value + 1); }}>Try again</Button></p>;
  if (plan === undefined) return <p role="status">Loading your meal plan…</p>;

  const dates = [...new Set(plan?.entries.map((entry) => entry.date) ?? [])];
  return (
    <div className="view-container">
      <section className="card">
        <h3>Your meal plan</h3>
        <p>Generate a plan using your saved dietary preferences and food exclusions. Review ingredient labels for allergens.</p>
        <form onChange={() => setSaved(false)} onSubmit={(event) => { event.preventDefault(); void generate(); }}>
          <fieldset disabled={saving} style={{ border: 0, padding: 0 }}>
            <div className="dropzone-actions">
              <label className="form-label">Start date
                <input className="form-input" type="date" required value={draft.startDate}
                  onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
              </label>
              <label className="form-label">Days
                <input className="form-input" type="number" min={1} max={7} step={1} required value={draft.days || ""}
                  onChange={(event) => setDraft({ ...draft, days: Number(event.target.value) })} />
              </label>
              <label className="form-label">Servings per meal
                <input className="form-input" type="number" min={1} max={8} step={1} required value={draft.servings || ""}
                  onChange={(event) => setDraft({ ...draft, servings: Number(event.target.value) })} />
              </label>
            </div>
            <fieldset>
              <legend>Meals to plan</legend>
              <div className="dropzone-actions">
                {planSlots.map((type) => (
                  <label key={type}>
                    <input type="checkbox" checked={draft.mealTypes.includes(type)}
                      onChange={(event) => setDraft({
                        ...draft, mealTypes: event.target.checked
                          ? [...draft.mealTypes, type] : draft.mealTypes.filter((meal) => meal !== type),
                      })} />
                    {mealTypes[type]}
                  </label>
                ))}
              </div>
            </fieldset>
          </fieldset>
          {saveError && <p role="alert">{saveError}</p>}
          <Button variant="primary" type="submit" loading={saving} disabled={!draft.mealTypes.length}>
            {plan ? "Replace saved plan" : "Generate and save plan"}
          </Button>
          {saved && <p role="status">Meal plan saved.</p>}
        </form>
      </section>
      {plan && (
        <section className="card">
          <h3>Saved plan</h3>
          <p>{plan.servings} {plan.servings === 1 ? "serving" : "servings"} per meal · Daily energy goal {nutritionValue(plan.energyGoal, "kcal")}</p>
          <p>Recipe nutrition varies by ingredient data and serving. Your energy goal is shown for reference.</p>
          <div className="recipe-cards-grid">
            {dates.map((date) => (
              <section key={date} className="card">
                <h4><time dateTime={date}>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</time></h4>
                <dl>
                  {plan.entries.filter((entry) => entry.date === date).map((entry) => {
                    const recipe = plan.recipes.find((item) => item.id === entry.recipeId);
                    return <div key={entry.mealType}>
                      <dt>{mealTypes[entry.mealType]}</dt>
                      <dd>{recipe ? <Button size="sm" variant="ghost" onClick={() => setSelected(recipe)}>{recipe.name.vi}</Button> : "No matching recipe"}</dd>
                    </div>;
                  })}
                </dl>
              </section>
            ))}
          </div>
          {selected && <RecipeDetailModal key={selected.id} recipe={selected}
            initialServings={plan.servings} onClose={() => setSelected(null)} />}
        </section>
      )}
    </div>
  );
}
