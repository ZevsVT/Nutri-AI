import { useState } from "react";
import { Modal } from "../common/Modal";
import type { CatalogRecipe } from "../../services/recipeService";

export function RecipeDetailModal({ recipe, initialServings = recipe.servings, onClose }: {
  recipe: CatalogRecipe;
  initialServings?: number;
  onClose: () => void;
}) {
  const [chosenServings, setChosenServings] = useState(String(initialServings));
  const servings = Number(chosenServings);
  const scale = Number.isInteger(servings) && servings > 0 && servings <= 50 ? servings / Math.max(1, recipe.servings) : 1;

  return (
    <Modal isOpen onClose={onClose} title={recipe.name.vi} subtitle={recipe.name.en ?? undefined} wide>
      {recipe.description && <p>{recipe.description}</p>}
      <label className="form-label">Servings
        <input className="form-input" type="number" min={1} max={50} step={1} value={chosenServings}
          onChange={(event) => setChosenServings(event.target.value)} />
      </label>
      <h4>Ingredients</h4>
      {recipe.ingredients.length > 0 ? (
        <ul>
          {recipe.ingredients.map(({ name, quantity, unit }, index) => (
            <li key={index}>{name} · {(quantity * scale).toLocaleString(undefined, { maximumFractionDigits: 2 })} {unit}</li>
          ))}
        </ul>
      ) : <p>Ingredient details are unavailable.</p>}
      <h4>Instructions</h4>
      {recipe.instructions.length > 0 ? (
        <ol>{recipe.instructions.map((step, index) => <li key={index}>{step}</li>)}</ol>
      ) : <p>Cooking instructions are unavailable.</p>}
      {recipe.nutrition === null && <p>Nutrition data is unavailable for this recipe.</p>}
    </Modal>
  );
}
