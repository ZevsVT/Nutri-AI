import type { FastifyReply, FastifyRequest } from "fastify";
import { successResponse } from "../../common/errors/error-handler.js";
import type { BusinessApiService } from "./api.service.js";
import type {
  ChatBody,
  CreateAnalysisBody,
  CreateMealBody,
  ConfirmAnalysisBody,
  DeleteMealQuery,
  FoodSearchQuery,
  ListMealsQuery,
  NutritionSettingsUpdate,
  PlantFoodBody,
  UpdateMealBody,
  WeeklyNutritionQuery,
  WaterBody,
} from "./api.schemas.js";
import { calendarDayRange } from "../nutrition/calendar-day.js";
import type { MealPlanInput } from "../nutrition/meal-planning.js";

type Params = { id: string };
type Request<T = unknown, Q = unknown, P = unknown> = FastifyRequest<{
  Body: T;
  Querystring: Q;
  Params: P;
}>;

function pageMeta(page: number, pageSize: number, total: number) {
  return { page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
}

export class ApiController {
  constructor(private readonly service: BusinessApiService) {}

  searchFoods = async (
    request: Request<unknown, FoodSearchQuery>,
    reply: FastifyReply,
  ) => {
    const result = await this.service.searchFoods({
      query: request.query.q,
      locale: request.query.locale,
      page: request.query.page,
      pageSize: request.query.pageSize,
      filters: {
        foodType: request.query.foodType,
        category: request.query.category,
        subcategory: request.query.subcategory,
        region: request.query.region,
        cookingMethod: request.query.cookingMethod,
        cuisine: request.query.cuisine,
      },
    });
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(request.query.page, request.query.pageSize, result.total),
    });
  };
  getFood = async (
    request: Request<unknown, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.getFood(
          request.user?.id ?? "public",
          request.params.id,
        ),
      ),
    );
  createMeal = async (
    request: Request<CreateMealBody>,
    reply: FastifyReply,
  ) => {
    const data = await this.service.createMeal(request.user!.id, request.body);
    return reply.code(201).send(successResponse(data));
  };
  listMeals = async (
    request: Request<unknown, ListMealsQuery>,
    reply: FastifyReply,
  ) => {
    const { date, timeZone, ...query } = request.query;
    if (date) {
      const { from, to } = calendarDayRange(date, timeZone ?? "UTC");
      query.from = from;
      query.to = new Date(to.getTime() - 1);
    }
    const result = await this.service.listMeals(request.user!.id, query);
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(query.page, query.pageSize, result.total),
    });
  };
  getMeal = async (
    request: Request<unknown, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.getMeal(request.user!.id, request.params.id),
      ),
    );
  explainMeal = async (
    request: Request<unknown, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.explainMeal(request.user!.id, request.params.id),
      ),
    );
  updateMeal = async (
    request: Request<UpdateMealBody, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.updateMeal(
          request.user!.id,
          request.params.id,
          request.body,
        ),
      ),
    );
  deleteMeal = async (
    request: Request<unknown, DeleteMealQuery, Params>,
    reply: FastifyReply,
  ) => {
    await this.service.deleteMeal(
      request.user!.id,
      request.params.id,
      request.query.draftOnly === "true",
    );
    return reply.code(204).send();
  };
  createAnalysis = async (
    request: Request<CreateAnalysisBody>,
    reply: FastifyReply,
  ) =>
    reply
      .code(202)
      .send(
        successResponse(
          await this.service.createAnalysis(request.user!.id, request.body),
        ),
      );
  getAnalysis = async (
    request: Request<unknown, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.getAnalysis(request.user!.id, request.params.id),
      ),
    );
  confirmAnalysis = async (
    request: Request<ConfirmAnalysisBody, unknown, Params>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.confirmAnalysis(
          request.user!.id,
          request.params.id,
          request.body.items,
        ),
      ),
    );
  dailyNutrition = async (
    request: Request<unknown, { date: Date; timeZone?: string }>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.dailyNutrition(
          request.user!.id,
          request.query.date,
          request.query.timeZone,
        ),
      ),
    );
  weeklyNutrition = async (
    request: Request<unknown, WeeklyNutritionQuery>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.weeklyNutrition(request.user!.id, request.query),
      ),
    );
  chat = async (request: Request<ChatBody>, reply: FastifyReply) =>
    reply.send(
      successResponse(
        await this.service.chat(
          request.user!.id,
          request.body.message,
          request.body.history,
        ),
      ),
    );
  listRecipes = async (
    request: Request<
      unknown,
      { tags?: string[]; cuisine?: string; page: number; pageSize: number }
    >,
    reply: FastifyReply,
  ) => {
    const result = await this.service.listRecipes(request.query);
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(request.query.page, request.query.pageSize, result.total),
    });
  };
  recommendRecipes = async (
    request: Request<unknown, { page: number; pageSize: number }>,
    reply: FastifyReply,
  ) => {
    const { page, pageSize } = request.query;
    const result = await this.service.recommendRecipes(request.user!.id, {
      page,
      pageSize,
    });
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(page, pageSize, result.total),
    });
  };
  readMealPlan = async (request: Request, reply: FastifyReply) =>
    reply.send(
      successResponse(await this.service.readMealPlan(request.user!.id)),
    );
  generateMealPlan = async (
    request: Request<MealPlanInput>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.generateMealPlan(request.user!.id, request.body),
      ),
    );
  createWater = async (request: Request<WaterBody>, reply: FastifyReply) =>
    reply
      .code(201)
      .send(
        successResponse(
          await this.service.createWater(request.user!.id, request.body),
        ),
      );
  listWater = async (
    request: Request<
      unknown,
      { from?: Date; to?: Date; page: number; pageSize: number }
    >,
    reply: FastifyReply,
  ) => {
    const result = await this.service.listWater(
      request.user!.id,
      request.query,
    );
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(request.query.page, request.query.pageSize, result.total),
    });
  };
  dailyHabits = async (
    request: Request<unknown, { date: Date; timeZone?: string }>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.dailyHabits(
          request.user!.id,
          request.query.date,
          request.query.timeZone,
        ),
      ),
    );
  logPlantFood = async (request: Request<PlantFoodBody>, reply: FastifyReply) =>
    reply.send(
      successResponse(
        await this.service.logPlantFood(request.user!.id, request.body),
      ),
    );
  nutritionSettings = async (request: Request, reply: FastifyReply) =>
    reply.send(
      successResponse(await this.service.nutritionSettings(request.user!.id)),
    );
  updateNutritionSettings = async (
    request: Request<NutritionSettingsUpdate>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.updateNutritionSettings(
          request.user!.id,
          request.body,
        ),
      ),
    );
  listInsights = async (
    request: Request<unknown, { page: number; pageSize: number }>,
    reply: FastifyReply,
  ) => {
    const result = await this.service.listInsights(
      request.user!.id,
      request.query,
    );
    return reply.send({
      ...successResponse(result.data),
      meta: pageMeta(request.query.page, request.query.pageSize, result.total),
    });
  };
  scanBarcode = async (
    request: Request<{ barcode: string }>,
    reply: FastifyReply,
  ) =>
    reply.send(
      successResponse(
        await this.service.scanBarcode(request.user!.id, request.body.barcode),
      ),
    );
}
