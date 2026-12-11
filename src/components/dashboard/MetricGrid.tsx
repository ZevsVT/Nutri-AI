import { Icon, type IconName } from "../../icons";
import type { UserGoals } from "../../types";
import { getPercent } from "../../services/nutritionEngine";
import { nutritionValue } from "../../services/nutritionService";
import type { SavedNutrition } from "../../services/mealService";

interface MetricGridProps {
  totals: Pick<SavedNutrition, "calories" | "protein" | "fiber"> & { water: number | null };
  goals: UserGoals;
}

interface MetricItemProps {
  icon: IconName;
  type: "calories" | "protein" | "fiber" | "water";
  label: string;
  value: string;
  target: string;
  progress: number | null;
  note: string;
}

function MetricItem({ icon, type, label, value, target, progress, note }: MetricItemProps) {
  return (
    <article className="metric-card">
      <div className="metric-card-top">
        <div>
          <span className="metric-label-text">{label}</span>
          <div className="metric-value-row">
            <span className="metric-number">{value}</span>
            <span className="metric-target-text">/ {target}</span>
          </div>
        </div>
        <div className={`metric-icon-box metric-icon-box--${type}`}>
          <Icon name={icon} size={18} />
        </div>
      </div>
      <div>
        {progress !== null && <div className="metric-progress-track">
          <div
            className={`metric-progress-fill metric-progress-fill--${type}`}
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>}
        <p style={{ fontSize: "0.6875rem", color: "var(--text-muted)", marginTop: "6px" }}>
          {note}
        </p>
      </div>
    </article>
  );
}

export function MetricGrid({ totals, goals }: MetricGridProps) {
  const calPercent = totals.calories === null ? null : getPercent(totals.calories, goals.calories);
  const proteinPercent = totals.protein === null ? null : getPercent(totals.protein, goals.protein);
  const fiberPercent = totals.fiber === null ? null : getPercent(totals.fiber, goals.fiber);
  const waterPercent = totals.water === null ? null : getPercent(totals.water, goals.waterMl);

  return (
    <section className="metric-cards-grid" aria-label="Today's nutrition summary">
      <MetricItem
        icon="flame"
        type="calories"
        label="Energy (Calories)"
        value={nutritionValue(totals.calories, "kcal")}
        target={`${goals.calories} kcal`}
        progress={calPercent}
        note={totals.calories === null ? "Incomplete meal nutrition" : `${nutritionValue(Math.max(0, goals.calories - totals.calories), "kcal")} remaining`}
      />
      <MetricItem
        icon="utensils"
        type="protein"
        label="Protein"
        value={nutritionValue(totals.protein, "g")}
        target={`${goals.protein} g`}
        progress={proteinPercent}
        note={proteinPercent === null ? "Incomplete meal nutrition" : `${proteinPercent}% of daily target`}
      />
      <MetricItem
        icon="leaf"
        type="fiber"
        label="Fiber"
        value={nutritionValue(totals.fiber, "g")}
        target={`${goals.fiber} g`}
        progress={fiberPercent}
        note={fiberPercent === null ? "Incomplete meal nutrition" : `${fiberPercent}% of daily target`}
      />
      <MetricItem
        icon="water"
        type="water"
        label="Hydration"
        value={totals.water === null ? "Unavailable" : `${(totals.water / 1000).toFixed(1)} L`}
        target={`${(goals.waterMl / 1000).toFixed(1)} L`}
        progress={waterPercent}
        note={totals.water === null ? "Water total unavailable" : `${Math.max(0, goals.waterMl - totals.water)} ml to goal`}
      />
    </section>
  );
}
