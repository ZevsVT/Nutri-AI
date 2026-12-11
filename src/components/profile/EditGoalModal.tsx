import { useState } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import type { UserGoals } from "../../types";

export const goalFields = [
  { key: "calories", label: "Energy", unit: "kcal", max: 20_000 },
  { key: "protein", label: "Protein", unit: "g", max: 2_000 },
  { key: "carbs", label: "Carbohydrates", unit: "g", max: 2_000 },
  { key: "fat", label: "Fat", unit: "g", max: 2_000 },
  { key: "fiber", label: "Fiber", unit: "g", max: 2_000 },
  { key: "waterMl", label: "Water", unit: "ml", max: 20_000 },
  { key: "plantDiversityTarget", label: "Plant variety", unit: "foods", max: 100 },
] as const satisfies ReadonlyArray<{ key: keyof UserGoals; label: string; unit: string; max: number }>;

export function EditGoalModal({ onClose, goals, onSaveGoals }: {
  onClose: () => void;
  goals: UserGoals;
  onSaveGoals: (goals: UserGoals) => Promise<void>;
}) {
  const [draft, setDraft] = useState(goals);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onSaveGoals(draft);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save your goals.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Edit daily nutrition goals">
      <form onSubmit={(event) => { event.preventDefault(); if (!busy) void save(); }}>
        <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
          {goalFields.map(({ key, label, unit, max }) => (
            <label key={key} className="form-label">{label} ({unit})
              <input className="form-input" type="number" min={1} max={max} step={1} required
                value={draft[key] || ""} onChange={(event) =>
                  setDraft({ ...draft, [key]: Number(event.target.value) })} />
            </label>
          ))}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" loading={busy}>Save goals</Button>
      </form>
    </Modal>
  );
}
