import { Icon } from "../../icons";
import { mealTypes, type SavedMeal } from "../../services/mealService";
import { nutritionValue } from "../../services/nutritionService";
import { Button } from "../common/Button";

interface TodayMealsProps {
  meals: SavedMeal[];
  timeZone?: string;
  onSelectMeal: (id: string) => void;
  onAddMeal: () => void;
  onViewDiary: () => void;
}

export function TodayMeals({ meals, timeZone, onSelectMeal, onAddMeal, onViewDiary }: TodayMealsProps) {
  return (
    <section className="meals-section-panel">
      <div className="card-header">
        <h3>Logged meals</h3>
        <Button size="sm" variant="ghost" onClick={onViewDiary}>View full diary</Button>
      </div>
      <div className="meals-list-flow">
        {meals.length === 0 && <p>No confirmed meals today.</p>}
        {meals.map((meal) => (
          <button key={meal.id} type="button" className="meal-row-card"
            style={{ textAlign: "start" }} onClick={() => onSelectMeal(meal.id)}>
            <span className="meal-meta-content">
              <span className="meal-header-sub">
                <span>{mealTypes[meal.mealType]}</span>
                <time className="meal-time-stamp" dateTime={meal.capturedAt}>
                  {new Date(meal.capturedAt).toLocaleTimeString(undefined, { timeStyle: "short", timeZone })}
                </time>
              </span>
              <strong className="meal-title-text">{meal.name}</strong>
              <span className="meal-nutrients-pills">
                <span>{nutritionValue(meal.totals.calories, "kcal")}</span>
                <span>Protein {nutritionValue(meal.totals.protein, "g")}</span>
                <span>Fiber {nutritionValue(meal.totals.fiber, "g")}</span>
              </span>
            </span>
            <Icon name="chevron-right" size={16} />
          </button>
        ))}
        {meals.length > 0 && (
          <button type="button" className="meal-add-action-bar" onClick={onAddMeal}>
            <Icon name="plus" size={16} />
            Log another meal
          </button>
        )}
      </div>
    </section>
  );
}
