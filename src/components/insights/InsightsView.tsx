import { useEffect, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { getWeeklyNutrition, localDay, type WeeklyNutrition } from "../../services/nutritionService";
import { Button } from "../common/Button";
import { NutritionSummary } from "../common/NutritionSummary";
import { NutrientRhythmChart } from "./NutrientRhythmChart";
import { WeeklyGoalPanel } from "./WeeklyGoalPanel";

export function InsightsView({ revision, timeZone, onOpenDiary, onExpired }: {
  revision: number;
  timeZone: string;
  onOpenDiary: () => void;
  onExpired: () => void;
}) {
  const [ending, setEnding] = useState(() => localDay(new Date(), timeZone));
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; week: WeeklyNutrition | null }>();
  const key = `${ending}:${revision}:${retry}`;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!ending) return;
    const request = new AbortController();
    getWeeklyNutrition(ending, request.signal, timeZone).then((week) => {
      if (!request.signal.aborted) setResult({ key, week });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setResult({ key, week: null });
    });
    return () => request.abort();
  }, [ending, key, onExpired, timeZone]);

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h2>Weekly nutrition</h2>
          <p className="view-header-subtitle">Seven days of confirmed meals.</p>
        </div>
        <label className="form-label">Week ending
          <input className="form-input" type="date" value={ending} max={localDay(new Date(), timeZone)}
            onChange={(event) => setEnding(event.target.value)} />
        </label>
      </div>
      {!ending && <p>Choose an end date to view your week.</p>}
      {ending && !current && <p role="status">Loading weekly nutrition…</p>}
      {current?.week === null && (
        <section className="card">
          <p role="alert">Could not load weekly nutrition.</p>
          <Button onClick={() => setRetry((value) => value + 1)}>Try again</Button>
        </section>
      )}
      {current?.week && (
        current.week.mealCount === 0
          ? <section className="card">
              <p>No confirmed meals this week.</p>
              <Button onClick={onOpenDiary}>Open Food Diary</Button>
            </section>
          : <>
              <section className="card">
                <h3>Weekly totals</h3>
                <p>{current.week.days.filter((day) => day.mealCount > 0).length} of 7 days logged · {current.week.mealCount} confirmed meals</p>
                <NutritionSummary totals={current.week.totals} />
              </section>
              <WeeklyGoalPanel insights={current.week.personalInsights} />
              <NutrientRhythmChart days={current.week.days} />
            </>
      )}
    </div>
  );
}
