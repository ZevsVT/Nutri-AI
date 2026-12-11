import { Button } from "../common/Button";
import type { UserGoals } from "../../types";
import type { SavedNutrition } from "../../services/mealService";
import { nutritionValue } from "../../services/nutritionService";
import { getPercent } from "../../services/nutritionEngine";

interface DailyHeroProps {
  onAnalyze: () => void;
  totals: SavedNutrition;
  goals: UserGoals;
  mealCount: number;
}

export function DailyHero({ onAnalyze, totals, goals, mealCount }: DailyHeroProps) {
  const caloriePercent = totals.calories === null ? null : getPercent(totals.calories, goals.calories);
  const macros = [
    { label: "Protein", value: totals.protein, target: goals.protein, unit: "g", color: "var(--nutrient-protein-bar)" },
    { label: "Carbs", value: totals.carbohydrates, target: goals.carbs, unit: "g", color: "var(--nutrient-carbs-bar)" },
    { label: "Fat", value: totals.fat, target: goals.fat, unit: "g", color: "var(--nutrient-fat-bar)" },
  ];

  return (
    <section className="dashboard-hero-card">
      <div className="hero-text-content">
        <h3>{mealCount === 0 ? "Log your first meal today" : "Your meals today"}</h3>
        {mealCount > 0 && <p>{mealCount} {mealCount === 1 ? "meal" : "meals"} confirmed</p>}
        <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
          <Button
            variant="primary"
            size="md"
            icon="scan"
            onClick={onAnalyze}
            className="animate-pulse-glow"
          >
            Log a meal
          </Button>
        </div>
      </div>

      <div
        className="daily-summary-panel"
      >
        <div className="daily-summary-panel__header">
          <div>
            <strong>Energy and macros</strong>
          </div>
        </div>

        <div className="calorie-summary">
          <div className="calorie-summary__value"><strong>{nutritionValue(totals.calories, "kcal")}</strong></div>
          <span className="calorie-summary__total">Daily target {nutritionValue(goals.calories, "kcal")}</span>
          {caloriePercent !== null && <div className="calorie-summary__track"><span style={{ width: `${caloriePercent}%` }} /></div>}
        </div>

        <div className="macro-summary-list">
          {macros.map((macro) => {
            const percent = macro.value === null ? null : getPercent(macro.value, macro.target);
            return (
              <div className="macro-summary-row" key={macro.label}>
                <div className="macro-summary-row__label"><span><i style={{ backgroundColor: macro.color }} />{macro.label}</span><strong>{nutritionValue(macro.value, macro.unit)}<small> / {macro.target} {macro.unit}</small></strong></div>
                {percent !== null && <div className="macro-summary-row__track"><span style={{ width: `${percent}%`, backgroundColor: macro.color }} /></div>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
