import { useState } from "react";
import { Button } from "../common/Button";
import { EditGoalModal, goalFields } from "./EditGoalModal";
import type { AuthUser } from "../../services/authService";
import type { NutritionSettings } from "../../services/nutritionSettingsService";

function parseFoodNames(input: string) {
  const names = [...new Set(input.split(",").map((name) => name.trim()).filter(Boolean))];
  if (names.length > 25 || names.some((name) => name.length > 100)) {
    throw new Error("Enter up to 25 foods per list, with up to 100 characters per name.");
  }
  return names;
}

export function ProfileView({ user, settings, onSave, onExportData }: {
  user: AuthUser;
  settings: NutritionSettings;
  onSave: (update: Partial<NutritionSettings>) => Promise<void>;
  onExportData: () => void;
}) {
  const [editingGoals, setEditingGoals] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [timeZone, setTimeZone] = useState(settings.preferences.timeZone);
  const [diet, setDiet] = useState(settings.preferences.dietaryPreference ?? "");
  const [favorites, setFavorites] = useState(settings.preferences.foodPreferences.join(", "));
  const [exclusions, setExclusions] = useState(settings.preferences.foodExclusions.join(", "));
  const zones = new Set([settings.preferences.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone, "UTC", "Asia/Ho_Chi_Minh"]);

  async function savePreferences() {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const zone = timeZone.trim();
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
      } catch {
        throw new Error("Enter a valid time zone, such as Asia/Ho_Chi_Minh or UTC.");
      }
      const preferences = {
        timeZone: zone, dietaryPreference: diet.trim() || null,
        foodPreferences: parseFoodNames(favorites), foodExclusions: parseFoodNames(exclusions),
      };
      await onSave({ preferences });
      setTimeZone(preferences.timeZone);
      setDiet(preferences.dietaryPreference ?? "");
      setFavorites(preferences.foodPreferences.join(", "));
      setExclusions(preferences.foodExclusions.join(", "));
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save your preferences.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <div>
          <h2>Profile & settings</h2>
          <p>{user.name ? `${user.name} · ${user.email}` : user.email}</p>
        </div>
      </div>
      <div className="profile-view-split">
        <section className="profile-settings-group">
          <div className="card-header">
            <h3>Daily nutrition goals</h3>
            <Button size="sm" icon="edit" disabled={busy} onClick={() => setEditingGoals(true)}>Edit goals</Button>
          </div>
          <dl>
            {goalFields.map(({ key, label, unit }) => (
              <div className="habit-item-row" key={key}>
                <dt>{label}</dt><dd>{settings.goals[key].toLocaleString()} {unit}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="profile-settings-group">
          <h3>Diet and reporting preferences</h3>
          <form onSubmit={(event) => { event.preventDefault(); if (!busy) void savePreferences(); }}
            onChange={() => setSaved(false)}>
            <fieldset disabled={busy} style={{ border: 0, padding: 0 }}>
              <label className="form-label">Reporting time zone
                <input className="form-input" list="nutrition-time-zones" value={timeZone}
                  onChange={(event) => setTimeZone(event.target.value)} maxLength={64} required />
                <datalist id="nutrition-time-zones">
                  {[...zones].map((zone) => <option key={zone} value={zone} />)}
                </datalist>
              </label>
              <label className="form-label">Dietary style
                <input className="form-input" maxLength={120} value={diet} onChange={(event) => setDiet(event.target.value)} />
              </label>
              <label className="form-label">Preferred foods (comma separated)
                <textarea className="form-input" maxLength={2_550} value={favorites} onChange={(event) => setFavorites(event.target.value)} />
              </label>
              <label className="form-label">Allergies and exclusions (comma separated)
                <textarea className="form-input" maxLength={2_550} value={exclusions} onChange={(event) => setExclusions(event.target.value)} />
              </label>
            </fieldset>
            {error && <p role="alert">{error}</p>}
            {saved && <p role="status">Preferences saved.</p>}
            <Button variant="primary" type="submit" loading={busy}>Save preferences</Button>
          </form>
        </section>
      </div>
      <div>
        <Button icon="download" disabled={busy} onClick={onExportData}>Export nutrition settings and today’s habits</Button>
      </div>
      {editingGoals && <EditGoalModal goals={settings.goals}
        onClose={() => setEditingGoals(false)} onSaveGoals={(goals) => onSave({ goals })} />}
    </div>
  );
}
