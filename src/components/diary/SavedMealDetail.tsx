import { useState } from "react";
import { ApiError } from "../../services/apiClient";
import { deleteMeal, localDateTime, mealPhotoUrl, mealTypes, updateMeal, type SavedMeal } from "../../services/mealService";
import { NutritionSummary } from "../common/NutritionSummary";
import { MealExplanation } from "../common/MealExplanation";
import { Button } from "../common/Button";
import { Modal } from "../common/Modal";

export function SavedMealDetail({ meal, timeZone, onClose, onUpdated, onDeleted, onExpired }: {
  meal: SavedMeal;
  timeZone?: string;
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
  onExpired: () => void;
}) {
  const [name, setName] = useState(meal.name);
  const [notes, setNotes] = useState(meal.notes ?? "");
  const [mealType, setMealType] = useState(meal.mealType);
  const [capturedAt, setCapturedAt] = useState(localDateTime(new Date(meal.capturedAt)));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [photoUnavailable, setPhotoUnavailable] = useState(false);
  const confirmed = meal.status === "CONFIRMED";
  const photoUrl = mealPhotoUrl(meal.imageReference);

  async function write(action: () => Promise<unknown>, done: () => void) {
    setError("");
    setBusy(true);
    try {
      await action();
      done();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      setError(failure instanceof Error ? failure.message : "Could not update this meal.");
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const date = new Date(capturedAt);
    if (!Number.isFinite(date.getTime())) {
      setError("Enter a valid date and time.");
      return;
    }
    const whenChanged = capturedAt !== localDateTime(new Date(meal.capturedAt));
    void write(() => updateMeal(meal.id, {
      name: name.trim(), notes,
      ...(mealType !== meal.mealType ? { mealType } : {}),
      ...(whenChanged ? { capturedAt: date.toISOString() } : {}),
    }), onUpdated);
  }

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={meal.name}
      subtitle={`${mealTypes[meal.mealType]} · ${new Date(meal.capturedAt).toLocaleString(undefined, { timeZone })} · ${meal.status.toLowerCase()}`} wide>
      {photoUrl && (photoUnavailable
        ? <p>Meal photo unavailable.</p>
        : <img src={photoUrl} crossOrigin="use-credentials" alt={`Photo of ${meal.name}`} onError={() => setPhotoUnavailable(true)}
          style={{ maxWidth: "100%", maxHeight: "18rem", objectFit: "contain" }} />)}
      {confirmed && <NutritionSummary totals={meal.totals} />}
      <ul>
        {meal.items.map((item) => (
          <li key={item.id}>
            {item.displayName} · {item.quantity} {item.unit}
            {item.provenance && ` · ${item.provenance.source} (${item.provenance.version})`}
          </li>
        ))}
      </ul>
      {confirmed && <MealExplanation key={meal.id} meal={meal} onExpired={onExpired} />}
      <form onSubmit={(event) => { event.preventDefault(); save(); }}>
        <fieldset disabled={busy || confirmDelete} style={{ border: 0, padding: 0 }}>
          <label className="form-label">Name<input className="form-input" value={name} required maxLength={160} onChange={(e) => setName(e.target.value)} /></label>
          <label className="form-label">Notes<textarea className="form-input" value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} /></label>
          <label className="form-label">
            Meal type
            <select className="form-input" value={mealType} onChange={(e) => setMealType(e.target.value as SavedMeal["mealType"])}>
              {Object.entries(mealTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="form-label">Date and time in device time zone<input className="form-input" value={capturedAt} type="datetime-local" required onChange={(e) => setCapturedAt(e.target.value)} /></label>
          <Button type="submit" variant="primary" disabled={!name.trim()}>Save changes</Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {confirmDelete ? (
        <>
          <p>Delete this meal from your diary?</p>
          <Button variant="danger" loading={busy} onClick={() => void write(() => deleteMeal(meal.id), onDeleted)}>Delete meal</Button>
          <Button disabled={busy} onClick={() => setConfirmDelete(false)}>Keep meal</Button>
        </>
      ) : <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete entry</Button>}
    </Modal>
  );
}
