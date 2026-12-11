import { useEffect, useState } from "react";
import { ApiError } from "../../services/apiClient";
import { listVietnameseRecipes, type CatalogRecipe } from "../../services/recipeService";
import { Button } from "../common/Button";
import { RecipeDetailModal } from "./RecipeDetailModal";
import { MealPlanView } from "./MealPlanView";

export function RecipesView({ signedIn, timeZone, onEditPreferences, onExpired }: {
  signedIn: boolean;
  timeZone: string;
  onEditPreferences: () => void;
  onExpired: () => void;
}) {
  const [personalized, setPersonalized] = useState(signedIn);
  const [showPlan, setShowPlan] = useState(false);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: string; data: CatalogRecipe[] | null; totalPages: number }>();
  const [selected, setSelected] = useState<CatalogRecipe | null>(null);
  const key = `${personalized}:${page}:${retry}`;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (showPlan) return;
    const request = new AbortController();
    listVietnameseRecipes(personalized, page, request.signal).then(({ data, meta }) => {
      if (!request.signal.aborted) setResult({ key, data, totalPages: meta?.totalPages ?? 0 });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setResult({ key, data: null, totalPages: 0 });
    });
    return () => request.abort();
  }, [key, onExpired, page, personalized, showPlan]);

  function changeMode(next: boolean) {
    setShowPlan(false);
    setPersonalized(next);
    setPage(1);
  }

  return (
    <div className="view-container">
      <div className="view-header">
        <h2>Vietnamese recipes</h2>
        {signedIn && <Button onClick={onEditPreferences}>Edit food preferences</Button>}
      </div>
      {signedIn && (
        <div className="dropzone-actions">
          <Button aria-pressed={!showPlan && personalized} variant={!showPlan && personalized ? "primary" : "secondary"} onClick={() => changeMode(true)}>For you</Button>
          <Button aria-pressed={!showPlan && !personalized} variant={!showPlan && !personalized ? "primary" : "secondary"} onClick={() => changeMode(false)}>Browse all</Button>
          <Button aria-pressed={showPlan} variant={showPlan ? "primary" : "secondary"} onClick={() => setShowPlan(true)}>Meal plan</Button>
        </div>
      )}
      {showPlan ? <MealPlanView key={timeZone} timeZone={timeZone} onExpired={onExpired} /> : <>
        {personalized && <p>Suggestions use your preferred foods, exclusions, and supported dietary styles. Check ingredient labels for allergens.</p>}
        {!current && <p role="status">Loading recipes…</p>}
        {current?.data === null && (
          <p role="alert">Could not load recipes. <Button onClick={() => setRetry((value) => value + 1)}>Try again</Button></p>
        )}
        {current?.data?.length === 0 && (
          <p>{personalized ? "No published recipes match your preferences." : "There are no published Vietnamese recipes yet."}</p>
        )}
        <div className="recipe-cards-grid">
          {current?.data?.map((recipe) => (
            <article className="card" key={recipe.id}>
              <h3>{recipe.name.vi}</h3>
              {recipe.name.en && <p>{recipe.name.en}</p>}
              {recipe.description && <p>{recipe.description}</p>}
              {recipe.prepTime !== null && recipe.cookTime !== null && <p>{recipe.prepTime + recipe.cookTime} min · {recipe.servings} servings</p>}
              {!!recipe.matchedFoods?.length && <p>Includes {recipe.matchedFoods.join(", ")}</p>}
              <Button size="sm" onClick={() => setSelected(recipe)} aria-label={`View recipe for ${recipe.name.vi}`}>View recipe</Button>
            </article>
          ))}
        </div>
        {current && current.totalPages > 1 && (
          <div className="dropzone-actions">
            <Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {current.totalPages}</span>
            <Button disabled={page >= current.totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
        {selected && <RecipeDetailModal key={selected.id} recipe={selected} onClose={() => setSelected(null)} />}
      </>}
    </div>
  );
}
