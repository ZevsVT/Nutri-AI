import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, UserPreference } from "@prisma/client";
import { AppError } from "../../common/errors/app-error.js";
import { type BarcodeProvider } from "../../integrations/barcode/barcode-provider.js";
import {
  BarcodeService,
  InMemoryBarcodeProvider,
  PrismaBarcodeProvider,
  type BarcodeScanResult,
} from "../foods/barcode.service.js";
import {
  packagedFoodCatalog,
  memoryCatalogProducts,
  catalogNutritionRecord,
} from "../foods/packaged-food-catalog.js";
import {
  latestNutrition,
  nutritionDto,
  scaledNutrition,
  nullableNumber,
  nutritionValues,
  type NutritionRecordLike,
} from "../nutrition/nutrition-record.js";
import type { StorageService } from "../storage/storage.service.js";
import type { MealVisionProvider } from "../../integrations/ai/openai-vision.js";
import type {
  NutritionChatProvider,
  NutritionChatTurn,
} from "../../integrations/ai/openai-nutrition-chat.js";
import { answerNutritionQuestion } from "../nutrition/nutrition-chat.js";
import { reserveAiRequest } from "../account/entitlements.js";
import type { AppConfig } from "../../config/env.js";
import { explainConfirmedMeal } from "../nutrition/meal-explanation.js";
import {
  nutritionTargets,
  weeklyGoalComparisons,
} from "../nutrition/goal-comparisons.js";
import {
  rankVietnameseRecipes,
  recipeDetails,
  recipeDto,
} from "../nutrition/recipe-recommendations.js";
import {
  mealPlanDto,
  planMeals,
  type MealPlanInput,
} from "../nutrition/meal-planning.js";
import { normalizeFoodText } from "../foods/food-taxonomy.js";
import { activeFoodWhere } from "../foods/food.repository.js";
import { portionEvidenceSchema } from "../meals/portion-estimation.js";
import { calendarDayRange, calendarWeek } from "../nutrition/calendar-day.js";
import type {
  NutritionSettingsUpdate,
  PlantFoodBody,
  WaterBody,
  WeeklyNutritionQuery,
} from "./api.schemas.js";
import {
  rankFoods,
  searchTokens,
  type FoodSearchFilters,
} from "../foods/food-search.js";

export interface NutritionTotals {
  calories: number | null;
  protein: number | null;
  carbohydrates: number | null;
  fat: number | null;
  fiber: number | null;
}
export interface FoodDto {
  id: string;
  name: { vi: string; en: string | null };
  category: string | null;
  cuisine: string | null;
  slug?: string | null;
  foodType?: string | null;
  subcategory?: string | null;
  region?: string | null;
  cookingMethod?: string | null;
  servingUnit?: string | null;
  defaultServingSize?: number | null;
  nutrition?: Record<string, unknown>;
}

export interface MealItemInput {
  foodId: string;
  quantity: number;
  unit: string;
  displayName?: string;
}

type ReviewedMealItem = MealItemInput & { predictionId?: string };
type NutritionProvenance = {
  source: string;
  version: string;
  servingAmount: number;
  servingUnit: string;
};

export interface MealInput {
  mealType: "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK" | "OTHER";
  capturedAt: Date;
  name?: string;
  notes?: string;
  items: MealItemInput[];
}

export interface MealDto {
  id: string;
  mealType: MealInput["mealType"];
  name: string;
  capturedAt: string;
  status: string;
  notes: string | null;
  confirmedAt: string | null;
  items: Array<
    MealItemInput & {
      id: string;
      nutrition?: NutritionTotals;
      provenance?: NutritionProvenance;
    }
  >;
  totals: NutritionTotals;
  imageReference: string | null;
}

export interface AnalysisDto {
  analysisId: string;
  mealId: string;
  status: "PENDING" | "PROCESSING" | "READY" | "FAILED";
  inputType: string;
  inputReference: string | null;
  provider?: string;
  model?: string;
  modelVersion?: string | null;
  predictions: Array<{
    id: string;
    predictedName: string;
    foodId: string | null;
    quantity: number | null;
    unit: string | null;
    confidence: number | null;
    portionEstimate?: {
      basis: "VISIBLE_MEASUREMENT" | "VISIBLE_SERVING_COUNT";
      confidence: number;
      source: string;
      version: string;
      servingReference?: { amount: number; unit: string };
    } | null;
  }>;
  error?: { code: string; message: string };
}

type NutritionSummary = {
  period: { from: string; to: string };
  totals: NutritionTotals;
  mealCount: number;
  meals: MealDto[];
};

export interface BusinessApiService {
  searchFoods(input: {
    query: string;
    locale: string;
    page: number;
    pageSize: number;
    filters?: FoodSearchFilters;
  }): Promise<{ data: FoodDto[]; total: number }>;
  getFood(userId: string, id: string): Promise<FoodDto>;
  createMeal(userId: string, input: MealInput): Promise<MealDto>;
  listMeals(
    userId: string,
    input: {
      from?: Date;
      to?: Date;
      mealType?: MealInput["mealType"];
      status?: string;
      page: number;
      pageSize: number;
    },
  ): Promise<{ data: MealDto[]; total: number }>;
  getMeal(userId: string, id: string): Promise<MealDto>;
  explainMeal(
    userId: string,
    id: string,
  ): ReturnType<typeof explainConfirmedMeal>;
  updateMeal(
    userId: string,
    id: string,
    input: {
      name?: string;
      notes?: string;
      capturedAt?: Date;
      mealType?: MealInput["mealType"];
    },
  ): Promise<MealDto>;
  deleteMeal(userId: string, id: string, draftOnly?: boolean): Promise<void>;
  createAnalysis(
    userId: string,
    input: { mealId?: string; inputType: string; inputReference: string },
  ): Promise<AnalysisDto>;
  getAnalysis(userId: string, id: string): Promise<AnalysisDto>;
  confirmAnalysis(
    userId: string,
    id: string,
    items: ReviewedMealItem[],
  ): Promise<MealDto>;
  dailyNutrition(
    userId: string,
    date: Date,
    timeZone?: string,
  ): Promise<NutritionSummary>;
  weeklyNutrition(
    userId: string,
    query: WeeklyNutritionQuery,
  ): Promise<Record<string, unknown>>;
  chat(
    userId: string,
    message: string,
    history?: NutritionChatTurn[],
  ): ReturnType<typeof answerNutritionQuestion>;
  listRecipes(input: {
    tags?: string[];
    cuisine?: string;
    page: number;
    pageSize: number;
  }): Promise<{ data: Record<string, unknown>[]; total: number }>;
  recommendRecipes(
    userId: string,
    input: { page: number; pageSize: number },
  ): Promise<{ data: Record<string, unknown>[]; total: number }>;
  readMealPlan(userId: string): Promise<ReturnType<typeof mealPlanDto> | null>;
  generateMealPlan(
    userId: string,
    input: MealPlanInput,
  ): Promise<ReturnType<typeof mealPlanDto>>;
  createWater(
    userId: string,
    input: WaterBody,
  ): Promise<Record<string, unknown>>;
  listWater(
    userId: string,
    input: { from?: Date; to?: Date; page: number; pageSize: number },
  ): Promise<{ data: Record<string, unknown>[]; total: number }>;
  dailyHabits(
    userId: string,
    date: Date,
    timeZone?: string,
  ): Promise<{ waterMl: number; plants: string[] }>;
  logPlantFood(
    userId: string,
    input: PlantFoodBody,
  ): Promise<{ added: boolean }>;
  nutritionSettings(userId: string): Promise<NutritionSettings>;
  updateNutritionSettings(
    userId: string,
    update: NutritionSettingsUpdate,
  ): Promise<NutritionSettings>;
  listInsights(
    userId: string,
    input: { page: number; pageSize: number },
  ): Promise<{ data: Record<string, unknown>[]; total: number }>;
  scanBarcode(userId: string, barcode: string): Promise<BarcodeScanResult>;
}

type NutritionSettings = Required<NutritionSettingsUpdate>;
const defaultNutritionSettings: NutritionSettings = {
  goals: {
    calories: 2000,
    protein: 90,
    carbs: 220,
    fat: 65,
    fiber: 28,
    waterMl: 2400,
    plantDiversityTarget: 5,
  },
  preferences: {
    timeZone: "Asia/Ho_Chi_Minh",
    dietaryPreference: null,
    foodPreferences: [],
    foodExclusions: [],
  },
};

function nutritionSettingsDto(row: UserPreference | null): NutritionSettings {
  if (!row) return defaultNutritionSettings;
  const {
    calories,
    protein,
    carbs,
    fat,
    fiber,
    waterMl,
    plantDiversityTarget,
    timezone,
    dietaryPreference,
    foodPreferences,
    foodExclusions,
  } = row;
  return {
    goals: {
      calories,
      protein,
      carbs,
      fat,
      fiber,
      waterMl,
      plantDiversityTarget,
    },
    preferences: {
      timeZone: timezone,
      dietaryPreference,
      foodPreferences,
      foodExclusions,
    },
  };
}

const emptyTotals = (): NutritionTotals => ({
  calories: 0,
  protein: 0,
  carbohydrates: 0,
  fat: 0,
  fiber: 0,
});
const unknownTotals = (): NutritionTotals => ({
  calories: null,
  protein: null,
  carbohydrates: null,
  fat: null,
  fiber: null,
});
const addTotals = (
  left: NutritionTotals,
  right: NutritionTotals,
): NutritionTotals => ({
  calories:
    left.calories === null || right.calories === null
      ? null
      : left.calories + right.calories,
  protein:
    left.protein === null || right.protein === null
      ? null
      : left.protein + right.protein,
  carbohydrates:
    left.carbohydrates === null || right.carbohydrates === null
      ? null
      : left.carbohydrates + right.carbohydrates,
  fat: left.fat === null || right.fat === null ? null : left.fat + right.fat,
  fiber:
    left.fiber === null || right.fiber === null
      ? null
      : left.fiber + right.fiber,
});

function nutritionSummary(
  meals: MealDto[],
  from: Date,
  to: Date,
): NutritionSummary {
  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    totals: meals.reduce(
      (sum, meal) => addTotals(sum, meal.totals),
      emptyTotals(),
    ),
    mealCount: meals.length,
    meals,
  };
}

async function weeklySummary(
  query: WeeklyNutritionQuery,
  aggregate: (
    from: Date,
    to: Date,
  ) => Promise<NutritionSummary> | NutritionSummary,
  getSettings: () => Promise<NutritionSettings>,
) {
  if (!("ending" in query)) return aggregate(query.from, query.to);
  const days = calendarWeek(query.ending, query.timeZone);
  const [{ meals, ...summary }, { goals }] = await Promise.all([
    aggregate(days[0]!.from, days.at(-1)!.to),
    getSettings(),
  ]);
  const daily = days.map(({ date, from, to }) => {
    const dayMeals = meals.filter((meal) => {
      const capturedAt = new Date(meal.capturedAt);
      return capturedAt >= from && capturedAt < to;
    });
    const { totals, mealCount } = nutritionSummary(dayMeals, from, to);
    return { date, totals, mealCount };
  });
  return {
    ...summary,
    days: daily,
    personalInsights: weeklyGoalComparisons(daily, nutritionTargets(goals)),
  };
}

const pageOf = <T>(rows: T[], page: number, pageSize: number) =>
  rows.slice((page - 1) * pageSize, page * pageSize);

interface MemoryFood {
  id: string;
  name: { vi: string; en: string | null };
  category: string | null;
  cuisine: string | null;
  aliases: string[];
  nutrition: NutritionTotals | null;
  record?: NutritionRecordLike | null;
  foodType?: string;
  subcategory?: string;
  region?: string;
  cookingMethod?: string;
}
interface MemoryMeal extends MealDto {
  userId: string;
  deleted: boolean;
}
interface MemoryAnalysis extends AnalysisDto {
  userId: string;
  corrections?: MealItemInput[];
}
type MealItemLike = {
  id: string;
  foodId: string | null;
  quantity: unknown;
  unit: string;
  displayName: string;
  nutritionSnapshot: {
    calories: unknown;
    protein: unknown;
    carbohydrates: unknown;
    fat: unknown;
    fiber: unknown;
    servingAmount?: unknown;
    servingUnit?: string;
    source?: { name: string };
    nutritionVersion?: { version: string };
  } | null;
};
type MealLike = {
  id: string;
  mealType: MealDto["mealType"];
  name: string;
  capturedAt: Date;
  status: string;
  notes: string | null;
  confirmedAt: Date | null;
  imageUrl?: string | null;
  items: MealItemLike[];
};
type PredictionLike = {
  id: string;
  predictedName: string;
  foodId: string | null;
  estimatedQuantity: unknown;
  estimatedUnit: string | null;
  confidence: unknown;
  modelMetadata?: unknown;
};

/** Deterministic service used when the app is booted without DATABASE_URL and in API contract tests. */
export class InMemoryBusinessApiService implements BusinessApiService {
  constructor(
    private readonly barcodeProvider: BarcodeProvider = new InMemoryBarcodeProvider(
      memoryCatalogProducts(),
    ),
    private readonly storageService?: StorageService,
    private readonly chatProvider?: NutritionChatProvider,
  ) {}
  private readonly foods: MemoryFood[] = [
    {
      id: "food-demo",
      name: { vi: "Phở bò", en: "Beef pho" },
      category: "NOODLE",
      cuisine: "VIETNAMESE",
      aliases: ["pho", "phở"],
      nutrition: emptyTotals(),
    },
  ];
  private readonly catalogFoods: MemoryFood[] = packagedFoodCatalog
    .filter((entry) => entry.status === "ACTIVE")
    .map((entry) => {
      const record = catalogNutritionRecord(entry);
      return {
        id: entry.foodId,
        name: { vi: entry.nameVi, en: entry.nameEn },
        category: entry.category,
        cuisine: null,
        foodType: "PACKAGED_FOOD",
        aliases: entry.aliases,
        nutrition: record ? nutritionValues(record) : null,
        record,
      };
    });
  private readonly meals: MemoryMeal[] = [];
  private readonly settings = new Map<string, NutritionSettings>();
  private readonly analyses: MemoryAnalysis[] = [];
  private readonly water: Array<
    WaterBody & { id: string; userId: string; createdAt: Date }
  > = [];
  private readonly plants: Array<{
    userId: string;
    day: string;
    key: string;
    name: string;
  }> = [];

  async searchFoods({
    query,
    page,
    pageSize,
    filters,
  }: {
    query: string;
    locale: string;
    page: number;
    pageSize: number;
    filters?: FoodSearchFilters;
  }) {
    const value = normalizeFoodText(query);
    if (!value) return { data: [], total: 0 };
    const candidates = [...this.foods, ...this.catalogFoods]
      .filter((food) =>
        Object.entries(filters ?? {}).every(
          ([key, expected]) =>
            !expected || food[key as keyof MemoryFood] === expected,
        ),
      )
      .map((food) => ({
        ...food,
        nameVi: food.name.vi,
        nameEn: food.name.en,
        aliases: food.aliases.map((alias) => ({ alias })),
      }));
    const found = rankFoods(candidates, value)
      .map(({ item }) =>
        [...this.foods, ...this.catalogFoods].find(
          (food) => food.id === item.id,
        ),
      )
      .filter((food): food is MemoryFood => Boolean(food));
    return {
      data: pageOf(found, page, pageSize).map((food) => this.publicFood(food)),
      total: found.length,
    };
  }

  async getFood(_userId: string, id: string) {
    const food = [...this.foods, ...this.catalogFoods].find(
      (candidate) => candidate.id === id,
    );
    if (!food) throw new AppError("FOOD_NOT_FOUND", "Food was not found");
    return this.publicFood(food, true);
  }

  async createMeal(userId: string, input: MealInput) {
    const items = input.items.map((item) => this.toMealItem(item));
    const meal: MemoryMeal = {
      id: randomUUID(),
      userId,
      mealType: input.mealType,
      name: input.name ?? "Untitled meal",
      capturedAt: input.capturedAt.toISOString(),
      status: "CONFIRMED",
      notes: input.notes ?? null,
      confirmedAt: new Date().toISOString(),
      imageReference: null,
      items,
      totals: items.reduce(
        (sum, item) => addTotals(sum, item.nutrition ?? emptyTotals()),
        emptyTotals(),
      ),
      deleted: false,
    };
    this.meals.push(meal);
    return this.publicMeal(meal);
  }

  async listMeals(
    userId: string,
    input: {
      from?: Date;
      to?: Date;
      mealType?: MealInput["mealType"];
      status?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const rows = this.meals.filter(
      (meal) =>
        !meal.deleted &&
        meal.userId === userId &&
        (!input.from || new Date(meal.capturedAt) >= input.from) &&
        (!input.to || new Date(meal.capturedAt) <= input.to) &&
        (!input.mealType || meal.mealType === input.mealType) &&
        (!input.status || meal.status === input.status),
    );
    rows.sort(
      (a, b) =>
        b.capturedAt.localeCompare(a.capturedAt) || b.id.localeCompare(a.id),
    );
    return {
      data: pageOf(
        rows.map((meal) => this.publicMeal(meal)),
        input.page,
        input.pageSize,
      ),
      total: rows.length,
    };
  }

  async getMeal(userId: string, id: string) {
    const meal = this.findMeal(userId, id);
    return this.publicMeal(meal);
  }

  async explainMeal(userId: string, id: string) {
    return explainConfirmedMeal(
      await this.getMeal(userId, id),
      this.chatProvider,
    );
  }

  async updateMeal(
    userId: string,
    id: string,
    input: {
      name?: string;
      notes?: string;
      capturedAt?: Date;
      mealType?: MealInput["mealType"];
    },
  ) {
    const meal = this.findMeal(userId, id);
    Object.assign(
      meal,
      input.name === undefined ? {} : { name: input.name },
      input.notes === undefined ? {} : { notes: input.notes },
      input.capturedAt === undefined
        ? {}
        : { capturedAt: input.capturedAt.toISOString() },
      input.mealType === undefined ? {} : { mealType: input.mealType },
    );
    return this.publicMeal(meal);
  }

  async deleteMeal(userId: string, id: string, draftOnly = false) {
    const meal = this.findMeal(userId, id);
    if (draftOnly && meal.status === "CONFIRMED")
      throw new AppError("INVALID_STATE", "This meal is already confirmed");
    meal.deleted = true;
    await this.storageService?.retainAfterMealDelete(
      meal.imageReference,
      userId,
    );
  }

  async createAnalysis(
    userId: string,
    input: { mealId?: string; inputType: string; inputReference: string },
  ) {
    if (input.inputType === "IMAGE") {
      if (!this.storageService)
        throw new AppError("STORAGE_ERROR", "Storage is not configured");
      await this.storageService.getByReferenceForUser(
        input.inputReference,
        userId,
      );
    }
    let mealId = input.mealId;
    if (mealId) this.findMeal(userId, mealId);
    else
      mealId = (
        await this.createMeal(userId, {
          mealType: "OTHER",
          capturedAt: new Date(),
          items: [],
        })
      ).id;
    const meal = this.findMeal(userId, mealId);
    if (!input.mealId) {
      meal.status = "ANALYZING";
      meal.confirmedAt = null;
    }
    if (input.inputType === "IMAGE") meal.imageReference = input.inputReference;
    const analysis: MemoryAnalysis = {
      analysisId: randomUUID(),
      mealId,
      userId,
      status: "PENDING",
      inputType: input.inputType,
      inputReference: input.inputReference,
      predictions: [],
    };
    this.analyses.push(analysis);
    if (input.inputType === "IMAGE")
      await this.storageService?.attachForUser(input.inputReference, userId);
    return this.publicAnalysis(analysis);
  }

  async getAnalysis(userId: string, id: string) {
    return this.publicAnalysis(this.findAnalysis(userId, id));
  }

  async confirmAnalysis(userId: string, id: string, items: MealItemInput[]) {
    const analysis = this.findAnalysis(userId, id);
    if (analysis.status === "FAILED")
      throw new AppError("ANALYSIS_FAILED", "Meal analysis failed");
    if (analysis.status === "PENDING" || analysis.status === "PROCESSING")
      throw new AppError("ANALYSIS_NOT_READY", "Meal analysis is not ready");
    const meal = this.findMeal(userId, analysis.mealId);
    if (meal.status === "CONFIRMED") return this.publicMeal(meal);
    const mapped = items.map((item) => this.toMealItem(item));
    meal.items = mapped;
    meal.status = "CONFIRMED";
    meal.confirmedAt = new Date().toISOString();
    meal.totals = mapped.reduce(
      (sum, item) => addTotals(sum, item.nutrition ?? emptyTotals()),
      emptyTotals(),
    );
    analysis.corrections = items;
    return this.publicMeal(meal);
  }

  async dailyNutrition(userId: string, date: Date, timeZone = "UTC") {
    const { from, to } = calendarDayRange(date, timeZone);
    return this.aggregateNutrition(userId, from, to);
  }
  async weeklyNutrition(userId: string, query: WeeklyNutritionQuery) {
    return weeklySummary(
      query,
      (from, to) => this.aggregateNutrition(userId, from, to),
      () => this.nutritionSettings(userId),
    );
  }
  private aggregateNutrition(userId: string, from: Date, to: Date) {
    const meals = this.meals.filter(
      (meal) =>
        meal.userId === userId &&
        !meal.deleted &&
        meal.status === "CONFIRMED" &&
        new Date(meal.capturedAt) >= from &&
        new Date(meal.capturedAt) < to,
    );
    meals.sort((left, right) =>
      left.capturedAt.localeCompare(right.capturedAt),
    );
    return nutritionSummary(
      meals.map((meal) => this.publicMeal(meal)),
      from,
      to,
    );
  }
  chat(userId: string, message: string, history: NutritionChatTurn[] = []) {
    return answerNutritionQuestion(
      this,
      this.chatProvider,
      userId,
      message,
      history,
    );
  }
  async listRecipes(input: {
    tags?: string[];
    cuisine?: string;
    page: number;
    pageSize: number;
  }) {
    void input;
    return { data: [], total: 0 };
  }
  async recommendRecipes() {
    return { data: [], total: 0 };
  }
  async readMealPlan() {
    return null;
  }
  async generateMealPlan(): Promise<never> {
    throw new AppError(
      "NUTRITION_DATA_UNAVAILABLE",
      "No published recipes are available",
    );
  }
  async createWater(userId: string, input: WaterBody) {
    const existing =
      input.clientEntryId &&
      this.water.find(
        (row) =>
          row.userId === userId && row.clientEntryId === input.clientEntryId,
      );
    if (existing) {
      const { id, amountMl, loggedAt, createdAt } = existing;
      return { id, amountMl, loggedAt, createdAt };
    }
    const row = {
      id: randomUUID(),
      amountMl: input.amountMl,
      loggedAt: input.loggedAt,
      createdAt: new Date(),
    };
    this.water.push({ ...row, userId, clientEntryId: input.clientEntryId });
    return row;
  }
  async listWater(
    userId: string,
    input: { from?: Date; to?: Date; page: number; pageSize: number },
  ) {
    const rows = this.water.filter(
      (row) =>
        row.userId === userId &&
        (!input.from || row.loggedAt >= input.from) &&
        (!input.to || row.loggedAt <= input.to),
    );
    return {
      data: pageOf(rows, input.page, input.pageSize).map(
        ({ id, amountMl, loggedAt, createdAt }) => ({
          id,
          amountMl,
          loggedAt,
          createdAt,
        }),
      ),
      total: rows.length,
    };
  }
  async dailyHabits(userId: string, date: Date, timeZone = "UTC") {
    const { from, to } = calendarDayRange(date, timeZone);
    const day = date.toISOString().slice(0, 10);
    const waterMl = this.water
      .filter(
        (row) =>
          row.userId === userId && row.loggedAt >= from && row.loggedAt < to,
      )
      .reduce((sum, row) => sum + row.amountMl, 0);
    const plants = this.plants
      .filter((row) => row.userId === userId && row.day === day)
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((row) => row.name);
    return { waterMl, plants };
  }
  async logPlantFood(userId: string, { date, name }: PlantFoodBody) {
    const day = date.toISOString().slice(0, 10);
    const key = normalizeFoodText(name);
    if (
      this.plants.some(
        (row) => row.userId === userId && row.day === day && row.key === key,
      )
    )
      return { added: false };
    this.plants.push({ userId, day, key, name });
    return { added: true };
  }
  async nutritionSettings(userId: string) {
    return this.settings.get(userId) ?? defaultNutritionSettings;
  }
  async updateNutritionSettings(
    userId: string,
    update: NutritionSettingsUpdate,
  ) {
    const settings = {
      ...(this.settings.get(userId) ?? defaultNutritionSettings),
      ...update,
    };
    this.settings.set(userId, settings);
    return settings;
  }
  async listInsights(
    userId: string,
    input: { page: number; pageSize: number },
  ) {
    void userId;
    void input;
    return { data: [], total: 0 };
  }
  async scanBarcode(_userId: string, barcode: string) {
    return new BarcodeService(this.barcodeProvider).scan(barcode);
  }

  private findMeal(userId: string, id: string) {
    const meal = this.meals.find(
      (candidate) =>
        candidate.id === id &&
        candidate.userId === userId &&
        !candidate.deleted,
    );
    if (!meal) throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    return meal;
  }
  private findAnalysis(userId: string, id: string) {
    const analysis = this.analyses.find(
      (candidate) => candidate.analysisId === id && candidate.userId === userId,
    );
    if (!analysis)
      throw new AppError("ANALYSIS_NOT_FOUND", "Meal analysis was not found");
    return analysis;
  }
  private toMealItem(item: MealItemInput) {
    if (item.quantity <= 0)
      throw new AppError("VALIDATION_ERROR", "Quantity must be positive");
    const food = [...this.foods, ...this.catalogFoods].find(
      (candidate) => candidate.id === item.foodId,
    );
    if (!food) throw new AppError("FOOD_NOT_FOUND", "Food was not found");
    if (food.nutrition === null)
      throw new AppError(
        "NUTRITION_DATA_UNAVAILABLE",
        "Nutrition data is unavailable for this food",
      );
    return {
      ...item,
      id: randomUUID(),
      displayName: item.displayName ?? food.name.vi,
      nutrition: food.record
        ? scaledNutrition(food.record, item.quantity, item.unit)
        : emptyTotals(),
    };
  }
  private publicFood(food: MemoryFood, includeNutrition = false): FoodDto {
    return {
      id: food.id,
      name: food.name,
      category: food.category,
      cuisine: food.cuisine,
      foodType: food.foodType,
      ...(includeNutrition && food.nutrition
        ? {
            nutrition: food.record
              ? nutritionDto(food.record)
              : { ...food.nutrition },
          }
        : {}),
    };
  }
  private publicMeal(meal: MemoryMeal): MealDto {
    const { userId, deleted, ...publicMeal } = meal;
    void userId;
    void deleted;
    return publicMeal;
  }
  private publicAnalysis(analysis: MemoryAnalysis): AnalysisDto {
    const { userId, corrections, ...publicAnalysis } = analysis;
    void userId;
    void corrections;
    return publicAnalysis;
  }
}

/** Production adapter hook. It is deliberately explicit so persistence can be supplied without leaking Prisma into HTTP handlers. */
export class PrismaBusinessApiService implements BusinessApiService {
  constructor(
    public readonly prisma: PrismaClient,
    private readonly barcodeProvider: BarcodeProvider = new PrismaBarcodeProvider(
      prisma,
    ),
    private readonly storageService?: StorageService,
    private readonly vision?: Pick<MealVisionProvider, "provider" | "model">,
    private readonly chatProvider?: NutritionChatProvider,
    private readonly aiQuotas?: Pick<
      AppConfig,
      "freeAiDailyLimit" | "premiumAiDailyLimit"
    >,
  ) {}

  async searchFoods({
    query,
    page,
    pageSize,
    filters,
  }: {
    query: string;
    locale: string;
    page: number;
    pageSize: number;
    filters?: FoodSearchFilters;
  }) {
    if (!query.trim()) return { data: [], total: 0 };
    const normalized = normalizeFoodText(query);
    const tokens = searchTokens(query);
    const taxonomy = filters ?? {};
    const filterWhere: Prisma.FoodWhereInput = Object.fromEntries(
      Object.entries(taxonomy)
        .filter(([, value]) => value)
        .map(([key, value]) => [key, value]),
    );
    const where = {
      AND: activeFoodWhere,
      ...filterWhere,
      OR: [
        { canonicalName: { contains: query, mode: "insensitive" as const } },
        {
          normalizedName: {
            contains: normalized,
            mode: "insensitive" as const,
          },
        },
        { nameVi: { contains: query, mode: "insensitive" as const } },
        { nameEn: { contains: query, mode: "insensitive" as const } },
        ...tokens.flatMap((token) => [
          { normalizedName: { contains: token, mode: "insensitive" as const } },
          { nameEn: { contains: token, mode: "insensitive" as const } },
          {
            aliases: {
              some: {
                isActive: true,
                normalizedAlias: {
                  contains: token,
                  mode: "insensitive" as const,
                },
              },
            },
          },
        ]),
        {
          aliases: {
            some: {
              isActive: true,
              OR: [
                { alias: { contains: query, mode: "insensitive" as const } },
                {
                  normalizedAlias: {
                    contains: normalized,
                    mode: "insensitive" as const,
                  },
                },
              ],
            },
          },
        },
      ],
    };
    // Fetch a bounded lexical candidate set, then rank in application code. The
    // first two normalized characters also give typo queries a useful indexable
    // candidate set without enabling an unbounded full-table scan.
    const prefix = normalized.slice(0, 2);
    const candidates = await this.prisma.food.findMany({
      where: {
        ...filterWhere,
        AND: activeFoodWhere,
        OR: [
          ...where.OR,
          ...(prefix
            ? [
                {
                  normalizedName: {
                    contains: prefix,
                    mode: "insensitive" as const,
                  },
                },
              ]
            : []),
        ],
      },
      include: { aliases: { where: { isActive: true } } },
      take: 2_000,
    });
    const ranked = rankFoods(candidates, normalized);
    return {
      data: ranked
        .slice((page - 1) * pageSize, page * pageSize)
        .map(({ item }) => this.foodDto(item)),
      total: ranked.length,
    };
  }

  async getFood(_userId: string, id: string) {
    const food = await this.prisma.food.findFirst({
      where: { id, AND: activeFoodWhere },
      include: {
        packagedProduct: true,
        nutritionRecords: {
          include: { nutritionVersion: { include: { source: true } } },
        },
      },
    });
    if (!food) throw new AppError("FOOD_NOT_FOUND", "Food was not found");
    return this.foodDto(food, true);
  }

  async createMeal(userId: string, input: MealInput) {
    const mealId = await this.prisma.$transaction(async (tx) => {
      const foods = await tx.food.findMany({
        where: {
          id: { in: input.items.map((item) => item.foodId) },
          AND: activeFoodWhere,
        },
        include: {
          packagedProduct: true,
          nutritionRecords: {
            include: { nutritionVersion: { include: { source: true } } },
          },
        },
      });
      if (foods.length !== new Set(input.items.map((item) => item.foodId)).size)
        throw new AppError(
          "FOOD_NOT_FOUND",
          "One or more foods were not found",
        );
      const meal = await tx.meal.create({
        data: {
          userId,
          mealType: input.mealType,
          capturedAt: input.capturedAt,
          name: input.name ?? "Untitled meal",
          notes: input.notes,
          status: "CONFIRMED",
          confirmedAt: new Date(),
        },
      });
      const totals = emptyTotals();
      for (const item of input.items) {
        const food = foods.find((candidate) => candidate.id === item.foodId);
        const nutrition = latestNutrition(
          food?.nutritionRecords ?? [],
          food?.packagedProduct?.currentNutritionVersionId,
        );
        if (!food || !nutrition)
          throw new AppError(
            "NUTRITION_DATA_UNAVAILABLE",
            "Nutrition data is unavailable for one or more foods",
          );
        const itemNutrition = scaledNutrition(
          nutrition,
          item.quantity,
          item.unit,
        );
        Object.assign(totals, addTotals(totals, itemNutrition));
        const createdItem = await tx.mealItem.create({
          data: {
            mealId: meal.id,
            foodId: food.id,
            quantity: item.quantity,
            unit: item.unit,
            displayName: item.displayName ?? food.nameVi,
          },
        });
        await tx.mealItemNutrition.create({
          data: {
            mealItemId: createdItem.id,
            nutritionVersionId: nutrition.nutritionVersionId,
            sourceId: nutrition.nutritionVersion.sourceId,
            servingAmount: item.quantity,
            servingUnit: item.unit,
            ...itemNutrition,
            estimated: nutrition.mappingType !== "EXACT_MATCH",
          },
        });
      }
      await tx.nutritionAnalysis.create({
        data: {
          mealId: meal.id,
          status: "COMPLETED",
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbohydrates: totals.carbohydrates,
          totalFat: totals.fat,
          totalFiber: totals.fiber,
          method: "versioned_food_source",
        },
      });
      return meal.id;
    });
    return this.getMeal(userId, mealId);
  }

  async listMeals(
    userId: string,
    input: {
      from?: Date;
      to?: Date;
      mealType?: MealInput["mealType"];
      status?: string;
      page: number;
      pageSize: number;
    },
  ) {
    const where: Prisma.MealWhereInput = {
      userId,
      deletedAt: null,
      ...(input.mealType ? { mealType: input.mealType } : {}),
      ...(input.status
        ? { status: input.status as Prisma.MealWhereInput["status"] }
        : {}),
      capturedAt: {
        ...(input.from ? { gte: input.from } : {}),
        ...(input.to ? { lte: input.to } : {}),
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.meal.findMany({
        where,
        orderBy: [{ capturedAt: "desc" }, { id: "desc" }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        include: {
          items: {
            include: {
              nutritionSnapshot: {
                include: {
                  source: { select: { name: true } },
                  nutritionVersion: { select: { version: true } },
                },
              },
            },
          },
          nutrition: true,
        },
      }),
      this.prisma.meal.count({ where }),
    ]);
    return { data: rows.map((meal) => this.mealDto(meal)), total };
  }

  async getMeal(userId: string, id: string) {
    const meal = await this.prisma.meal.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        items: {
          include: {
            nutritionSnapshot: {
              include: {
                source: { select: { name: true } },
                nutritionVersion: { select: { version: true } },
              },
            },
          },
        },
        nutrition: true,
      },
    });
    if (!meal) throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    return this.mealDto(meal);
  }

  async explainMeal(userId: string, id: string) {
    return explainConfirmedMeal(
      await this.getMeal(userId, id),
      this.chatProvider,
    );
  }

  async updateMeal(
    userId: string,
    id: string,
    input: {
      name?: string;
      notes?: string;
      capturedAt?: Date;
      mealType?: MealInput["mealType"];
    },
  ) {
    const updated = await this.prisma.meal.updateMany({
      where: { id, userId, deletedAt: null },
      data: input,
    });
    if (!updated.count)
      throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    return this.getMeal(userId, id);
  }

  async deleteMeal(userId: string, id: string, draftOnly = false) {
    const meal = await this.prisma.meal.findFirst({
      where: { id, userId, deletedAt: null },
      select: { imageUrl: true, status: true },
    });
    if (!meal) throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    if (draftOnly && meal.status === "CONFIRMED")
      throw new AppError("INVALID_STATE", "This meal is already confirmed");
    const result = await this.prisma.meal.updateMany({
      where: {
        id,
        userId,
        deletedAt: null,
        ...(draftOnly ? { status: { not: "CONFIRMED" } } : {}),
      },
      data: { deletedAt: new Date(), status: "DELETED" },
    });
    if (result.count === 0)
      throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    await this.storageService?.retainAfterMealDelete(meal.imageUrl, userId);
  }

  async createAnalysis(
    userId: string,
    input: { mealId?: string; inputType: string; inputReference: string },
  ) {
    if (input.inputType === "IMAGE")
      return this.createImageAnalysis(userId, input);
    let mealId = input.mealId;
    if (mealId) {
      const meal = await this.prisma.meal.findFirst({
        where: { id: mealId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!meal) throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
    } else
      mealId = (
        await this.prisma.meal.create({
          data: {
            userId,
            mealType: "OTHER",
            capturedAt: new Date(),
            status: "ANALYZING",
          },
          select: { id: true },
        })
      ).id;
    const analysis = await this.prisma.aIAnalysis.create({
      data: {
        userId,
        mealId,
        provider: "application",
        model: "pending",
        inputType: input.inputType as "IMAGE" | "TEXT" | "BARCODE" | "MANUAL",
        inputReference: input.inputReference,
      },
    });
    return this.analysisDto(analysis, []);
  }

  private async createImageAnalysis(
    userId: string,
    input: { mealId?: string; inputReference: string },
  ) {
    if (!this.storageService)
      throw new AppError("STORAGE_ERROR", "Storage is not configured");
    const object = await this.storageService.getByReferenceForUser(
      input.inputReference,
      userId,
    );
    const vision = this.vision;
    if (!vision)
      throw new AppError(
        "AI_ANALYSIS_ERROR",
        "Photo analysis is unavailable. Enter the meal manually.",
      );

    const analysis = await this.prisma.$transaction(async (tx) => {
      if (this.aiQuotas) await reserveAiRequest(tx, userId, this.aiQuotas);
      const attached = await tx.storedObject.updateMany({
        where: {
          id: object.id,
          ownerId: userId,
          status: "UPLOADED",
          deletedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        data: { status: "ATTACHED", expiresAt: null },
      });
      if (!attached.count)
        throw new AppError(
          "STORAGE_INVALID_OBJECT",
          "Upload a new photo for this analysis",
        );

      let mealId = input.mealId;
      const data = {
        status: "ANALYZING",
        imageUrl: input.inputReference,
      } as const;
      if (mealId) {
        const updated = await tx.meal.updateMany({
          where: {
            id: mealId,
            userId,
            deletedAt: null,
            status: "DRAFT",
            imageUrl: null,
          },
          data,
        });
        if (!updated.count) {
          const owned = await tx.meal.findFirst({
            where: { id: mealId, userId, deletedAt: null },
            select: { id: true },
          });
          if (!owned)
            throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
          throw new AppError(
            "INVALID_STATE",
            "Only an empty meal draft can receive a new photo",
          );
        }
      } else {
        const meal = await tx.meal.create({
          data: { ...data, userId, mealType: "OTHER", capturedAt: new Date() },
        });
        mealId = meal.id;
      }
      return tx.aIAnalysis.create({
        data: {
          userId,
          mealId,
          provider: vision.provider,
          model: vision.model,
          inputType: "IMAGE",
          inputReference: input.inputReference,
        },
      });
    });
    return this.analysisDto(analysis, []);
  }

  async getAnalysis(userId: string, id: string) {
    const analysis = await this.prisma.aIAnalysis.findFirst({
      where: { id, userId, meal: { userId, deletedAt: null } },
      include: {
        predictions: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      },
    });
    if (!analysis)
      throw new AppError("ANALYSIS_NOT_FOUND", "Meal analysis was not found");
    return this.analysisDto(analysis, analysis.predictions);
  }

  async confirmAnalysis(userId: string, id: string, items: ReviewedMealItem[]) {
    const mealId = await this.prisma.$transaction(async (tx) => {
      const analysis = await tx.aIAnalysis.findFirst({
        where: { id, userId },
        select: { id: true, mealId: true, status: true },
      });
      if (!analysis)
        throw new AppError("ANALYSIS_NOT_FOUND", "Meal analysis was not found");
      if (analysis.status === "FAILED")
        throw new AppError("ANALYSIS_FAILED", "Meal analysis failed");
      if (analysis.status !== "COMPLETED")
        throw new AppError("ANALYSIS_NOT_READY", "Meal analysis is not ready");
      const meal = await tx.meal.findFirst({
        where: { id: analysis.mealId, userId, deletedAt: null },
        select: { id: true, status: true, confirmedAt: true },
      });
      if (!meal) throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
      if (meal.status === "CONFIRMED" && meal.confirmedAt) return meal.id;
      // The conditional write locks the meal before any snapshot changes.
      // Concurrent requests recheck the status after the first commit.
      const claim = await tx.meal.updateMany({
        where: {
          id: meal.id,
          userId,
          deletedAt: null,
          status: { not: "CONFIRMED" },
        },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
      if (!claim.count) {
        const saved = await tx.meal.findFirst({
          where: { id: meal.id, userId, deletedAt: null, status: "CONFIRMED" },
          select: { id: true },
        });
        if (saved) return saved.id;
        throw new AppError("MEAL_NOT_FOUND", "Meal was not found");
      }
      const predictionIds = items.flatMap(({ predictionId }) =>
        predictionId ? [predictionId] : [],
      );
      if (
        predictionIds.length !== new Set(predictionIds).size ||
        (predictionIds.length &&
          (await tx.aIFoodPrediction.count({
            where: { id: { in: predictionIds }, analysisId: id },
          })) !== predictionIds.length)
      )
        throw new AppError(
          "VALIDATION_ERROR",
          "Review items must reference distinct predictions from this analysis",
        );
      const foods = await tx.food.findMany({
        where: {
          id: { in: items.map((item) => item.foodId) },
          AND: activeFoodWhere,
        },
        include: {
          packagedProduct: true,
          nutritionRecords: {
            include: { nutritionVersion: { include: { source: true } } },
          },
        },
      });
      if (foods.length !== new Set(items.map((item) => item.foodId)).size)
        throw new AppError(
          "FOOD_NOT_FOUND",
          "One or more foods were not found",
        );
      await tx.mealItem.deleteMany({ where: { mealId: meal.id } });
      const totals = emptyTotals();
      for (const [index, item] of items.entries()) {
        const food = foods.find((candidate) => candidate.id === item.foodId);
        const nutrition = latestNutrition(
          food?.nutritionRecords ?? [],
          food?.packagedProduct?.currentNutritionVersionId,
        );
        if (!food || !nutrition)
          throw new AppError(
            "NUTRITION_DATA_UNAVAILABLE",
            `Nutrition data is unavailable for item ${index + 1}`,
          );
        let values;
        try {
          values = scaledNutrition(nutrition, item.quantity, item.unit);
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          throw new AppError(error.code, `Item ${index + 1}: ${error.message}`);
        }
        Object.assign(totals, addTotals(totals, values));
        const created = await tx.mealItem.create({
          data: {
            mealId: meal.id,
            foodId: food.id,
            quantity: item.quantity,
            unit: item.unit,
            displayName: item.displayName ?? food.nameVi,
          },
        });
        await tx.mealItemNutrition.create({
          data: {
            mealItemId: created.id,
            nutritionVersionId: nutrition.nutritionVersionId,
            sourceId: nutrition.nutritionVersion.sourceId,
            servingAmount: item.quantity,
            servingUnit: item.unit,
            ...values,
            estimated: nutrition.mappingType !== "EXACT_MATCH",
          },
        });
        await tx.aICorrection.create({
          data: {
            analysisId: analysis.id,
            predictionId: item.predictionId,
            userId,
            correctionType: "FOOD_ADDED",
            correctedFoodId: food.id,
            correctedQuantity: item.quantity,
            correctedUnit: item.unit,
          },
        });
      }
      await tx.nutritionAnalysis.upsert({
        where: { mealId: meal.id },
        update: {
          status: "COMPLETED",
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbohydrates: totals.carbohydrates,
          totalFat: totals.fat,
          totalFiber: totals.fiber,
        },
        create: {
          mealId: meal.id,
          status: "COMPLETED",
          totalCalories: totals.calories,
          totalProtein: totals.protein,
          totalCarbohydrates: totals.carbohydrates,
          totalFat: totals.fat,
          totalFiber: totals.fiber,
        },
      });
      await tx.aIAnalysis.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      return meal.id;
    });
    return this.getMeal(userId, mealId);
  }

  async dailyNutrition(userId: string, date: Date, timeZone = "UTC") {
    const { from, to } = calendarDayRange(date, timeZone);
    return this.aggregateNutrition(userId, from, to);
  }
  async weeklyNutrition(userId: string, query: WeeklyNutritionQuery) {
    return weeklySummary(
      query,
      (from, to) => this.aggregateNutrition(userId, from, to),
      () => this.nutritionSettings(userId),
    );
  }
  chat(userId: string, message: string, history: NutritionChatTurn[] = []) {
    const quotas = this.aiQuotas;
    return answerNutritionQuestion(
      this,
      this.chatProvider,
      userId,
      message,
      history,
      new Date(),
      quotas
        ? () =>
            this.prisma.$transaction((tx) =>
              reserveAiRequest(tx, userId, quotas),
            )
        : undefined,
    );
  }
  async listRecipes(input: {
    tags?: string[];
    cuisine?: string;
    page: number;
    pageSize: number;
  }) {
    const { cuisine, tags, page, pageSize } = input;
    const where: Prisma.RecipeWhereInput = {
      status: "PUBLISHED",
      ...(cuisine
        ? {
            OR: [
              { cuisine: { equals: cuisine, mode: "insensitive" } },
              { nameVi: { contains: cuisine, mode: "insensitive" } },
              { nameEn: { contains: cuisine, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(tags?.length ? { dietTags: { hasEvery: tags } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.recipe.findMany({
        where,
        orderBy: [{ nameVi: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: recipeDetails,
      }),
      this.prisma.recipe.count({ where }),
    ]);
    return {
      data: rows.map(recipeDto),
      total,
    };
  }
  async recommendRecipes(
    userId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ) {
    const { recipes } = await this.mealPlanningOptions(userId);
    return { data: pageOf(recipes, page, pageSize), total: recipes.length };
  }
  async readMealPlan(userId: string) {
    const row = await this.prisma.mealPlan.findUnique({ where: { userId } });
    if (!row) return null;
    const { recipes, energyGoal } = await this.mealPlanningOptions(userId);
    return mealPlanDto(row.snapshot, recipes, energyGoal);
  }
  async generateMealPlan(userId: string, input: MealPlanInput) {
    const { recipes, energyGoal } = await this.mealPlanningOptions(userId);
    const snapshot = planMeals(input, recipes);
    await this.prisma.mealPlan.upsert({
      where: { userId },
      create: { userId, snapshot },
      update: { snapshot },
    });
    return mealPlanDto(snapshot, recipes, energyGoal);
  }
  private async mealPlanningOptions(userId: string) {
    const [rows, { preferences, goals }] = await Promise.all([
      this.prisma.recipe.findMany({
        where: { status: "PUBLISHED", cuisine: "Vietnamese" },
        include: recipeDetails,
      }),
      this.nutritionSettings(userId),
    ]);
    return {
      recipes: rankVietnameseRecipes(rows.map(recipeDto), preferences),
      energyGoal: goals.calories,
    };
  }
  async createWater(userId: string, input: WaterBody) {
    const data = { userId, ...input };
    const select = {
      id: true,
      amountMl: true,
      loggedAt: true,
      createdAt: true,
    };
    if (!input.clientEntryId)
      return this.prisma.waterLog.create({ data, select });
    await this.prisma.waterLog.createMany({ data, skipDuplicates: true });
    return this.prisma.waterLog.findUniqueOrThrow({
      where: {
        userId_clientEntryId: { userId, clientEntryId: input.clientEntryId },
      },
      select,
    });
  }
  async listWater(
    userId: string,
    input: { from?: Date; to?: Date; page: number; pageSize: number },
  ) {
    const where: Prisma.WaterLogWhereInput = {
      userId,
      loggedAt: {
        ...(input.from ? { gte: input.from } : {}),
        ...(input.to ? { lte: input.to } : {}),
      },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.waterLog.findMany({
        where,
        orderBy: { loggedAt: "desc" },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: { id: true, amountMl: true, loggedAt: true, createdAt: true },
      }),
      this.prisma.waterLog.count({ where }),
    ]);
    return { data: rows, total };
  }
  async listInsights(
    userId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ) {
    const where = {
      userId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.nutritionInsight.findMany({
        where,
        orderBy: { periodStart: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.nutritionInsight.count({ where }),
    ]);
    return { data: rows, total };
  }
  async dailyHabits(userId: string, date: Date, timeZone = "UTC") {
    const { from, to } = calendarDayRange(date, timeZone);
    const day = new Date(date);
    day.setUTCHours(0, 0, 0, 0);
    const [water, plants] = await this.prisma.$transaction([
      this.prisma.waterLog.aggregate({
        where: { userId, loggedAt: { gte: from, lt: to } },
        _sum: { amountMl: true },
      }),
      this.prisma.plantFoodLog.findMany({
        where: { userId, day },
        orderBy: { foodKey: "asc" },
        select: { name: true },
      }),
    ]);
    return {
      waterMl: water._sum.amountMl ?? 0,
      plants: plants.map((plant) => plant.name),
    };
  }
  async logPlantFood(userId: string, { date, name }: PlantFoodBody) {
    const result = await this.prisma.plantFoodLog.createMany({
      data: { userId, day: date, name, foodKey: normalizeFoodText(name) },
      skipDuplicates: true,
    });
    return { added: result.count === 1 };
  }
  async nutritionSettings(userId: string) {
    return nutritionSettingsDto(
      await this.prisma.userPreference.findUnique({ where: { userId } }),
    );
  }
  async updateNutritionSettings(
    userId: string,
    { goals, preferences }: NutritionSettingsUpdate,
  ) {
    const data = {
      ...goals,
      ...(preferences && {
        timezone: preferences.timeZone,
        dietaryPreference: preferences.dietaryPreference,
        foodPreferences: preferences.foodPreferences,
        foodExclusions: preferences.foodExclusions,
      }),
    };
    return nutritionSettingsDto(
      await this.prisma.userPreference.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      }),
    );
  }
  async scanBarcode(_userId: string, barcode: string) {
    return new BarcodeService(this.barcodeProvider).scan(barcode);
  }

  private foodDto(
    food: {
      id: string;
      slug?: string | null;
      nameVi: string;
      nameEn: string | null;
      category: string | null;
      cuisine: string | null;
      foodType?: string | null;
      subcategory?: string | null;
      region?: string | null;
      cookingMethod?: string | null;
      servingUnit?: string | null;
      defaultServingSize?: unknown;
      nutritionRecords?: readonly NutritionRecordLike[];
      packagedProduct?: { currentNutritionVersionId: string | null } | null;
    },
    includeNutrition = false,
  ): FoodDto {
    const dto: FoodDto = {
      id: food.id,
      slug: food.slug,
      name: { vi: food.nameVi, en: food.nameEn },
      category: food.category,
      cuisine: food.cuisine,
      foodType: food.foodType,
      subcategory: food.subcategory,
      region: food.region,
      cookingMethod: food.cookingMethod,
      servingUnit: food.servingUnit,
      defaultServingSize:
        food.defaultServingSize == null
          ? null
          : Number(food.defaultServingSize),
    };
    if (includeNutrition && food.nutritionRecords?.length) {
      const record = latestNutrition(
        food.nutritionRecords,
        food.packagedProduct?.currentNutritionVersionId,
      );
      if (record) dto.nutrition = nutritionDto(record);
    }
    return dto;
  }
  private mealDto(meal: MealLike): MealDto {
    const items = meal.items.map((item) => ({
      id: item.id,
      foodId: item.foodId ?? "",
      quantity: Number(item.quantity),
      unit: item.unit,
      displayName: item.displayName,
      nutrition: item.nutritionSnapshot
        ? {
            calories: nullableNumber(item.nutritionSnapshot.calories),
            protein: nullableNumber(item.nutritionSnapshot.protein),
            carbohydrates: nullableNumber(item.nutritionSnapshot.carbohydrates),
            fat: nullableNumber(item.nutritionSnapshot.fat),
            fiber: nullableNumber(item.nutritionSnapshot.fiber),
          }
        : undefined,
      provenance:
        item.nutritionSnapshot?.source &&
        item.nutritionSnapshot.nutritionVersion
          ? {
              source: item.nutritionSnapshot.source.name,
              version: item.nutritionSnapshot.nutritionVersion.version,
              servingAmount: Number(item.nutritionSnapshot.servingAmount),
              servingUnit: item.nutritionSnapshot.servingUnit ?? item.unit,
            }
          : undefined,
    }));
    return {
      id: meal.id,
      mealType: meal.mealType,
      name: meal.name,
      capturedAt: meal.capturedAt.toISOString(),
      status: meal.status,
      notes: meal.notes,
      confirmedAt: meal.confirmedAt?.toISOString() ?? null,
      imageReference: meal.imageUrl ?? null,
      items,
      totals: items.reduce(
        (sum: NutritionTotals, item) =>
          addTotals(sum, item.nutrition ?? unknownTotals()),
        emptyTotals(),
      ),
    };
  }
  private analysisDto(
    analysis: {
      id: string;
      mealId: string;
      status: string;
      inputType: string;
      inputReference: string | null;
      provider: string;
      model: string;
      modelVersion: string | null;
      errorCode: string | null;
      errorMessage: string | null;
    },
    predictions: readonly PredictionLike[],
  ): AnalysisDto {
    return {
      analysisId: analysis.id,
      mealId: analysis.mealId,
      status:
        analysis.status === "RUNNING"
          ? "PROCESSING"
          : analysis.status === "COMPLETED"
            ? "READY"
            : (analysis.status as AnalysisDto["status"]),
      inputType: analysis.inputType,
      inputReference: analysis.inputReference ?? null,
      provider: analysis.provider,
      model: analysis.model,
      modelVersion: analysis.modelVersion,
      ...(analysis.status === "FAILED" &&
      analysis.errorCode &&
      analysis.errorMessage
        ? {
            error: { code: analysis.errorCode, message: analysis.errorMessage },
          }
        : {}),
      predictions: predictions.map((prediction) => ({
        id: prediction.id,
        predictedName: prediction.predictedName,
        foodId: prediction.foodId,
        quantity:
          prediction.estimatedQuantity === null
            ? null
            : Number(prediction.estimatedQuantity),
        unit: prediction.estimatedUnit,
        confidence:
          prediction.confidence === null ? null : Number(prediction.confidence),
        portionEstimate:
          portionEvidenceSchema.safeParse(
            (prediction.modelMetadata as { portion?: unknown } | null)?.portion,
          ).data ?? null,
      })),
    };
  }
  private async aggregateNutrition(userId: string, from: Date, to: Date) {
    const meals = await this.prisma.meal.findMany({
      where: {
        userId,
        deletedAt: null,
        status: "CONFIRMED",
        capturedAt: { gte: from, lt: to },
      },
      include: { items: { include: { nutritionSnapshot: true } } },
      orderBy: { capturedAt: "asc" },
    });
    return nutritionSummary(
      meals.map((meal) => this.mealDto(meal)),
      from,
      to,
    );
  }
}
