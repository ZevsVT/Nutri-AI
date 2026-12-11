import { Button } from "../common/Button";
import { MealExplanation } from "../common/MealExplanation";
import { NutritionSummary } from "../common/NutritionSummary";
import type { SavedMeal } from "../../services/mealService";

export function ResultState({ meal, onReset, onExpired }: { meal: SavedMeal; onReset: () => void; onExpired: () => void }) {
  return (
    <section className="card">
      <h3>{meal.name}</h3>
      <p role="status">Meal saved to your food diary.</p>
      <NutritionSummary totals={meal.totals} />
      <ul>
        {meal.items.map((item) => (
          <li key={item.id}>
            <strong>{item.displayName}</strong> · {item.quantity} {item.unit}
            {item.provenance && <p>{item.provenance.source} ({item.provenance.version})</p>}
          </li>
        ))}
      </ul>
      <MealExplanation key={meal.id} meal={meal} onExpired={onExpired} />
      <Button onClick={onReset}>Log another meal</Button>
    </section>
  );
}
