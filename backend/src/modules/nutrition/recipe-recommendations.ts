import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { normalizeFoodText } from "../foods/food-taxonomy.js";
import type { NutritionSettingsUpdate } from "../api/api.schemas.js";

export const recipeDetails = {
  nutrition: true,
  ingredients: {
    include: { food: { select: { nameVi: true, nameEn: true } } },
  },
} satisfies Prisma.RecipeInclude;

const ingredientGuide = z.array(
  z.object({
    name: z.string().min(1),
    quantity: z.number().positive(),
    unit: z.string().min(1),
    keywords: z.array(z.string()),
  }),
);

export function recipeDto(
  recipe: Prisma.RecipeGetPayload<{ include: typeof recipeDetails }>,
) {
  const guide = ingredientGuide.safeParse(recipe.ingredientGuide);
  const ingredients = guide.success
    ? guide.data
    : recipe.ingredients.map((item) => ({
        name: item.food.nameEn ?? item.food.nameVi,
        quantity: Number(item.quantity),
        unit: item.unit,
        keywords: [
          item.food.nameVi,
          ...(item.food.nameEn ? [item.food.nameEn] : []),
        ],
      }));
  return {
    id: recipe.id,
    name: { vi: recipe.nameVi, en: recipe.nameEn },
    description: recipe.description,
    cuisine: recipe.cuisine,
    servings: recipe.servings,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
    difficulty: recipe.difficulty,
    dietTags: recipe.dietTags,
    mealTypes: recipe.mealTypes,
    instructions: recipe.instructions,
    ingredients,
    nutrition: recipe.nutrition,
  };
}

export type RecipeDto = ReturnType<typeof recipeDto>;

function normalizedPhrase(value: string) {
  return normalizeFoodText(value)
    .replace(/đ/g, "d")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const supportedDiets = new Map([
  ["vegan", "vegan"],
  ["thuan chay", "vegan"],
  ["an thuan chay", "vegan"],
  ["vegetarian", "vegetarian"],
  ["an chay", "vegetarian"],
  ["pescatarian", "pescatarian"],
  ["pescetarian", "pescatarian"],
]);

function totalTime(recipe: RecipeDto) {
  return recipe.prepTime === null || recipe.cookTime === null
    ? Infinity
    : recipe.prepTime + recipe.cookTime;
}

export function rankVietnameseRecipes(
  recipes: RecipeDto[],
  preferences: NonNullable<NutritionSettingsUpdate["preferences"]>,
) {
  const diet = supportedDiets.get(
    normalizedPhrase(preferences.dietaryPreference ?? ""),
  );
  return recipes
    .flatMap((recipe) => {
      if (
        recipe.cuisine !== "Vietnamese" ||
        recipe.ingredients.length === 0 ||
        (diet && !recipe.dietTags.includes(diet))
      )
        return [];
      const names = recipe.ingredients
        .flatMap(({ name, keywords }) => [name, ...keywords])
        .map(normalizedPhrase);
      const includesFood = (food: string) => {
        const term = normalizedPhrase(food);
        return (
          term !== "" && names.some((name) => ` ${name} `.includes(` ${term} `))
        );
      };
      if (preferences.foodExclusions.some(includesFood)) return [];
      return [
        {
          ...recipe,
          matchedFoods: preferences.foodPreferences.filter(includesFood),
        },
      ];
    })
    .sort(
      (left, right) =>
        right.matchedFoods.length - left.matchedFoods.length ||
        totalTime(left) - totalTime(right) ||
        left.id.localeCompare(right.id),
    );
}
