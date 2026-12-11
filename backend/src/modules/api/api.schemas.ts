import { z } from "zod";
import { gtinSchema } from "../foods/barcode-normalization.js";
import { paginationSchema } from "../../common/middleware/request-validation.js";
import { isTimeZone } from "../nutrition/calendar-day.js";

const id = z.string().trim().min(1).max(128);
const date = z.coerce.date();
const mealType = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK", "OTHER"]);
const unit = z.string().trim().min(1).max(32);
const itemSchema = z
  .object({
    foodId: id,
    quantity: z.coerce.number().positive().max(100_000),
    unit,
    displayName: z.string().trim().min(1).max(160).optional(),
  })
  .strict();
const rangeFields = { from: date.optional(), to: date.optional() };
const withValidRange = <T extends z.ZodType<{ from?: Date; to?: Date }>>(
  schema: T,
) =>
  schema.refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: "from must be before or equal to to",
    path: ["from"],
  });

export const foodSearchSchema = paginationSchema
  .extend({
    q: z.string().trim().max(160).default(""),
    locale: z.string().trim().min(2).max(16).default("vi"),
    foodType: z.string().trim().min(1).max(100).optional(),
    category: z.string().trim().min(1).max(100).optional(),
    subcategory: z.string().trim().min(1).max(100).optional(),
    region: z.string().trim().min(1).max(32).optional(),
    cookingMethod: z.string().trim().min(1).max(32).optional(),
    cuisine: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export const idParamsSchema = z.object({ id }).strict();
export const createMealSchema = z
  .object({
    mealType,
    capturedAt: date,
    name: z.string().trim().min(1).max(160).optional(),
    notes: z.string().trim().max(5_000).optional(),
    items: z.array(itemSchema).min(1).max(100),
  })
  .strict();
export const listMealsSchema = withValidRange(
  paginationSchema
    .extend({
      ...rangeFields,
      date: z.iso
        .date()
        .transform((value) => new Date(value))
        .optional(),
      timeZone: z
        .string()
        .max(64)
        .refine(isTimeZone, "Invalid time zone")
        .optional(),
      mealType: mealType.optional(),
      status: z
        .enum(["DRAFT", "ANALYZING", "REVIEW", "CONFIRMED", "FAILED"])
        .optional(),
    })
    .strict(),
).refine((value) => !value.date || (!value.from && !value.to), {
  message: "date cannot be combined with from or to",
  path: ["date"],
});
export const updateMealSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    notes: z.string().trim().max(5_000).optional(),
    capturedAt: date.optional(),
    mealType: mealType.optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    "At least one editable field is required",
  );
export const createAnalysisSchema = z
  .object({
    mealId: id.optional(),
    inputType: z.enum(["IMAGE", "TEXT", "BARCODE", "MANUAL"]).default("IMAGE"),
    inputReference: z.string().trim().min(1).max(2_000),
  })
  .strict();
export const confirmAnalysisSchema = z
  .object({
    items: z
      .array(itemSchema.extend({ predictionId: z.uuid().optional() }))
      .min(1)
      .max(100),
  })
  .strict();
export const deleteMealSchema = z
  .object({ draftOnly: z.literal("true").optional() })
  .strict();
export const dailyNutritionSchema = z
  .object({
    date: z
      .union([z.iso.date(), z.iso.datetime({ offset: true })])
      .transform((value) => new Date(value)),
    timeZone: z
      .string()
      .max(64)
      .refine(isTimeZone, "Invalid time zone")
      .optional(),
  })
  .strict();
export const weeklyNutritionSchema = z.union([
  z
    .object({
      ending: z.iso.date().transform((value) => new Date(value)),
      timeZone: z
        .string()
        .max(64)
        .refine(isTimeZone, "Invalid time zone")
        .default("UTC"),
    })
    .strict(),
  withValidRange(paginationSchema.extend({ from: date, to: date }).strict()),
]);
export type WeeklyNutritionQuery = z.infer<typeof weeklyNutritionSchema>;
export const chatSchema = z
  .object({
    message: z.string().trim().min(1).max(4_000),
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().trim().min(1).max(4_000),
          })
          .strict(),
      )
      .max(6)
      .default([]),
  })
  .strict();
export type ChatBody = z.infer<typeof chatSchema>;
export const recipesSchema = paginationSchema
  .extend({
    tags: z.preprocess(
      (value) =>
        typeof value === "string"
          ? value
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean)
          : value,
      z.array(z.string().min(1).max(64)).max(20).optional(),
    ),
    cuisine: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export const waterSchema = z
  .object({
    amountMl: z.coerce.number().int().positive().max(100_000),
    loggedAt: date,
    clientEntryId: z.uuid().optional(),
  })
  .strict();
export const waterListSchema = withValidRange(
  paginationSchema.extend(rangeFields).strict(),
);
export const plantFoodSchema = z
  .object({
    date: z.iso.date().transform((value) => new Date(value)),
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/\p{L}/u, "Enter a plant food name"),
  })
  .strict();
export type PlantFoodBody = z.infer<typeof plantFoodSchema>;
export type WaterBody = z.infer<typeof waterSchema>;
const dailyTarget = (maximum: number) => z.number().int().min(1).max(maximum);
const foodNames = z.array(z.string().trim().min(1).max(100)).max(25);
export const nutritionSettingsSchema = z
  .object({
    goals: z
      .object({
        calories: dailyTarget(20_000),
        protein: dailyTarget(2_000),
        carbs: dailyTarget(2_000),
        fat: dailyTarget(2_000),
        fiber: dailyTarget(2_000),
        waterMl: dailyTarget(20_000),
        plantDiversityTarget: dailyTarget(100),
      })
      .strict()
      .optional(),
    preferences: z
      .object({
        timeZone: z
          .string()
          .trim()
          .max(64)
          .refine(isTimeZone, "Invalid time zone"),
        dietaryPreference: z.string().trim().min(1).max(120).nullable(),
        foodPreferences: foodNames,
        foodExclusions: foodNames,
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (value) => value.goals || value.preferences,
    "Provide goals or preferences",
  );
export type NutritionSettingsUpdate = z.infer<typeof nutritionSettingsSchema>;
export const insightsSchema = paginationSchema.strict();
export const barcodeSchema = z
  .object({
    barcode: gtinSchema,
  })
  .strict();

export type FoodSearchQuery = z.infer<typeof foodSearchSchema>;
export type CreateMealBody = z.infer<typeof createMealSchema>;
export type ListMealsQuery = z.infer<typeof listMealsSchema>;
export type UpdateMealBody = z.infer<typeof updateMealSchema>;
export type CreateAnalysisBody = z.infer<typeof createAnalysisSchema>;
export type ConfirmAnalysisBody = z.infer<typeof confirmAnalysisSchema>;
export type DeleteMealQuery = z.infer<typeof deleteMealSchema>;
