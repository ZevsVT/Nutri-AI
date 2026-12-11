import { nutritionValue, type WeeklyNutrition } from "../../services/nutritionService";
import { nutrients } from "../common/NutritionSummary";

export function WeeklyGoalPanel({ insights }: { insights: WeeklyNutrition["personalInsights"] }) {
  return (
    <section className="card">
      <h3>How your week compares with your goals</h3>
      <p>Daily averages use logged days with complete data for each nutrient and compare them with your current targets.</p>
      <dl className="result-nutrition-grid">
        {nutrients.map(([nutrient, label, unit]) => {
          const comparison = insights.comparisons.find((entry) => entry.nutrient === nutrient);
          if (!comparison) return null;
          return (
            <div className="result-nutrient-tile" key={nutrient}>
              <dt>{label}</dt>
              <dd>
                {comparison.average === null ? "Average unknown" : `${nutritionValue(comparison.average, unit)} avg`}
                <br />
                <small>{nutritionValue(comparison.goal, unit)} target</small>
              </dd>
              <dd>
                <small>{comparison.daysWithData} of {insights.loggedDays} logged days covered</small>
                {comparison.daysWithData > 0 && (
                  <><br /><small>{comparison.daysAtOrAboveGoal} at or above target</small></>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
