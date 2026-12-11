import { useState } from "react";
import { nutritionValue, type NutritionDay } from "../../services/nutritionService";

const nutrients = {
  calories: { label: "Energy", unit: "kcal" },
  protein: { label: "Protein", unit: "g" },
  carbohydrates: { label: "Carbohydrates", unit: "g" },
  fat: { label: "Fat", unit: "g" },
  fiber: { label: "Fiber", unit: "g" },
};

export function NutrientRhythmChart({ days }: { days: NutritionDay[] }) {
  const [metric, setMetric] = useState<keyof typeof nutrients>("calories");
  const { label, unit } = nutrients[metric];
  const maximum = Math.max(1, ...days.map((day) => day.totals[metric] ?? 0));
  return (
    <section className="card">
      <div className="card-header">
        <h3>Daily breakdown</h3>
        <label className="form-label">Nutrient
          <select className="form-input" value={metric}
            onChange={(event) => setMetric(event.target.value as keyof typeof nutrients)}>
            {Object.entries(nutrients).map(([key, nutrient]) => (
              <option value={key} key={key}>{nutrient.label}</option>
            ))}
          </select>
        </label>
      </div>
      <ul className="weekly-nutrition-days">
        {days.map((day) => {
          const value = day.totals[metric];
          const date = new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
          return (
            <li key={day.date}>
              <time dateTime={day.date}>{date}</time>
              {day.mealCount > 0 && value !== null && (
                <meter aria-label={`${label} for ${date}`} min={0} max={maximum} value={value} />
              )}
              <strong>{day.mealCount === 0 ? "No meals" : nutritionValue(value, unit)}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
