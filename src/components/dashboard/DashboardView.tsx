import { useEffect, useState } from "react";
import type { UserGoals, View } from "../../types";
import { ApiError } from "../../services/apiClient";
import { getDailyNutrition, localDay } from "../../services/nutritionService";
import { Button } from "../common/Button";
import { DailyHero } from "./DailyHero";
import { MetricGrid } from "./MetricGrid";
import { TodayMeals } from "./TodayMeals";
import { QuickHabitTracker } from "./QuickHabitTracker";
import { useDailyHabits } from "./useDailyHabits";

interface DashboardViewProps {
  goals: UserGoals;
  revision: number;
  onSelectMeal: (id: string) => void;
  onNavigate: (view: View) => void;
  onExpired: () => void;
}

type DailyResult = { key: string } & (
  | { data: Awaited<ReturnType<typeof getDailyNutrition>> }
  | { error: string }
);

export function DashboardView({
  goals,
  revision,
  onSelectMeal,
  onNavigate,
  onExpired,
}: DashboardViewProps) {
  const [day, setDay] = useState(localDay);
  const habits = useDailyHabits(day, onExpired);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<DailyResult | null>(null);
  const key = `${day}:${revision}:${retry}`;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    let timeout: number;
    function updateDay() {
      window.clearTimeout(timeout);
      const now = new Date();
      setDay(localDay(now));
      const next = new Date(now);
      next.setHours(24, 0, 0, 0);
      timeout = window.setTimeout(updateDay, next.getTime() - now.getTime());
    }
    updateDay();
    window.addEventListener("focus", updateDay);
    return () => {
      window.removeEventListener("focus", updateDay);
      window.clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    getDailyNutrition(day, request.signal).then((data) => {
      if (!request.signal.aborted) setResult({ key, data });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setResult({ key, error: "Could not load today’s nutrition." });
    });
    return () => request.abort();
  }, [day, key, onExpired]);

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h2>Today’s nutrition</h2>
          <p className="view-header-subtitle">
            {new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "full" })}
          </p>
        </div>
      </div>

      {!current && <p role="status">Loading today’s nutrition…</p>}
      {current && "error" in current && (
        <section className="card">
          <p role="alert">{current.error}</p>
          <Button onClick={() => setRetry((value) => value + 1)}>Try again</Button>
        </section>
      )}
      {current && "data" in current && (
        <>
          <DailyHero onAnalyze={() => onNavigate("analyze")} totals={current.data.totals}
            goals={goals} mealCount={current.data.mealCount} />
          <MetricGrid totals={{ ...current.data.totals, water: habits.current?.data?.waterMl ?? null }} goals={goals} />
        </>
      )}
      <div className="dashboard-content-split">
        {current && "data" in current && (
          <TodayMeals meals={current.data.meals} onSelectMeal={onSelectMeal}
            onAddMeal={() => onNavigate("analyze")} onViewDiary={() => onNavigate("diary")} />
        )}
        <section className="habit-tracker-card">
          <h3>Daily habits</h3>
          {!habits.current && <p role="status">Loading today’s habits…</p>}
          {habits.current?.data === null && (
            <p role="alert">Could not load today’s habits. <Button onClick={habits.reload}>Try again</Button></p>
          )}
          {habits.current?.data && (
            <QuickHabitTracker habits={habits.current.data} goals={goals}
              disabled={habits.busy || !!habits.retry} onAddWater={habits.addWater} onAddPlant={habits.addPlant} />
          )}
          {habits.busy && <p role="status">Saving habit…</p>}
          {habits.retry && (
            <div role="alert">
              <p>Could not confirm the save.</p>
              <Button onClick={habits.retry}>Retry save</Button>
              <Button onClick={habits.cancelRetry}>Refresh habits</Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
