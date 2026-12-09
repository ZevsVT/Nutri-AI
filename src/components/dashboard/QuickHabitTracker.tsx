import { useState } from "react";
import type { UserGoals } from "../../types";
import type { DailyHabits } from "../../services/habitService";
import { Button } from "../common/Button";

export function QuickHabitTracker({ habits, goals, disabled, onAddWater, onAddPlant }: {
  habits: DailyHabits;
  goals: UserGoals;
  disabled: boolean;
  onAddWater: (amountMl: number) => void;
  onAddPlant: (name: string) => void;
}) {
  const [plant, setPlant] = useState("");
  return (
    <>
      <div className="habit-item-row">
        <div>
          <h4>Hydration</h4>
          <p>{habits.waterMl} / {goals.waterMl} ml</p>
        </div>
        <div className="dropzone-actions">
          <Button size="sm" disabled={disabled} onClick={() => onAddWater(250)}>+250 ml</Button>
          <Button size="sm" disabled={disabled} onClick={() => onAddWater(500)}>+500 ml</Button>
        </div>
      </div>
      <div className="habit-item-row">
        <div>
          <h4>Plant variety</h4>
          <p>{habits.plants.length} / {goals.plantDiversityTarget} different plant foods</p>
          {habits.plants.length > 0 && <p>{habits.plants.join(", ")}</p>}
        </div>
      </div>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (disabled || !plant.trim()) return;
        onAddPlant(plant.trim());
        setPlant("");
      }}>
        <label className="form-label">Plant food
          <input className="form-input" maxLength={100} required value={plant}
            onChange={(event) => setPlant(event.target.value)} />
        </label>
        <Button type="submit" size="sm" disabled={disabled || !/\p{L}/u.test(plant)}>Add plant</Button>
      </form>
    </>
  );
}
