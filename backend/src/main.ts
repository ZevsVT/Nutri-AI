import { resolve } from "node:path";
import dotenv from "dotenv";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app/app.js";
import { installSignalHandlers } from "./app/shutdown.js";
import { loadConfig } from "./config/env.js";
import { createPrismaDatabase } from "./integrations/database/prisma-database.js";
import { OpenAiMealVision } from "./integrations/ai/openai-vision.js";
import { OpenAiNutritionChat } from "./integrations/ai/openai-nutrition-chat.js";
import { ImageAnalysisWorker } from "./modules/meals/image-analysis.worker.js";
import { PrismaAuthRepository } from "./modules/auth/auth.repository.js";
import { PrismaBarcodeProvider } from "./modules/foods/barcode.service.js";
import { PrismaBusinessApiService } from "./modules/api/api.service.js";
import { registerAccountRoutes } from "./modules/account/account.routes.js";
import { BillingService } from "./modules/account/billing.js";
import { PrivacyService } from "./modules/account/privacy.js";
import { ReviewRepository } from "./modules/food-reviews/review.repository.js";
import { ReviewService } from "./modules/food-reviews/review.service.js";
import {
  InMemoryStorageObjectRepository,
  PrismaStorageObjectRepository,
} from "./modules/storage/storage.repository.js";
import {
  StorageService,
  createStorageProvider,
} from "./modules/storage/storage.service.js";

dotenv.config({ path: resolve(process.cwd(), ".env") });

const config = loadConfig();
const database = createPrismaDatabase(config.databaseUrl);
const vision =
  config.aiProvider === "openai" && config.aiApiKey
    ? new OpenAiMealVision(
        config.aiVisionModel,
        config.aiApiKey,
        config.externalRequestTimeoutMs,
      )
    : undefined;
const storageProvider = createStorageProvider(config);
const storageService = new StorageService(
  storageProvider,
  database
    ? new PrismaStorageObjectRepository(database.client)
    : new InMemoryStorageObjectRepository(),
  config,
);
const billing =
  database && config.billing
    ? new BillingService(database.client, config.billing)
    : undefined;
const closeDatabase = async (): Promise<void> => {
  await database?.close();
};

let app: FastifyInstance;
try {
  app = await buildApp({
    config,
    photoAnalysisAvailable: Boolean(vision && database),
    registerAccountRoutes: database
      ? async (server) => {
          const privacy = new PrivacyService(
            database.client,
            storageProvider,
            billing,
          );
          await registerAccountRoutes(
            server,
            database.client,
            privacy,
            storageService,
            billing,
          );
          let timer: NodeJS.Timeout | undefined;
          let running: Promise<void> | undefined;
          server.addHook("onReady", async () => {
            timer = setInterval(() => {
              running ??= privacy
                .cleanup(server.log)
                .catch(() => server.log.warn("account_cleanup_failed"))
                .finally(() => {
                  running = undefined;
                });
            }, 60_000);
            timer.unref();
          });
          server.addHook("onClose", async () => {
            clearInterval(timer);
            await running;
          });
        }
      : undefined,
    authRepository: database
      ? new PrismaAuthRepository(database.client)
      : undefined,
    reviewService: database
      ? new ReviewService(new ReviewRepository(database.client))
      : undefined,
    businessApiService: database
      ? new PrismaBusinessApiService(
          database.client,
          new PrismaBarcodeProvider(database.client),
          storageService,
          vision,
          config.aiProvider === "openai" && config.aiApiKey
            ? new OpenAiNutritionChat(
                config.aiChatModel,
                config.aiApiKey,
                config.externalRequestTimeoutMs,
              )
            : undefined,
          config,
        )
      : undefined,
    storageService,
    readinessChecks: database
      ? [{ name: "database", check: () => database.ping() }]
      : [],
  });
  if (vision && database) {
    const worker = new ImageAnalysisWorker(
      database.client,
      storageService,
      vision,
      app.log,
      true,
    );
    app.addHook("onReady", async () => worker.start());
    app.addHook("onClose", () => worker.stop());
  }
} catch (error) {
  await closeDatabase();
  throw error;
}
database?.setLogger(app.log);
database?.setMetrics(app.metrics);
const removeSignalHandlers = installSignalHandlers(app, {
  timeoutMs: config.shutdownTimeoutMs,
  cleanup: closeDatabase,
  exit: (code) => process.exit(code),
});

try {
  await app.listen({ port: config.port, host: "0.0.0.0" });
  app.log.info(
    {
      event: "server_started",
      service: "nutri-ai-api",
      environment: config.nodeEnv,
      port: config.port,
      apiVersion: "v1",
      databaseConfigured: Boolean(config.databaseUrl),
      storageProvider: config.storageProvider,
      aiProvider: config.aiProvider,
      nutritionProvider: config.nutritionProvider,
      rateLimitEnabled: config.rateLimitEnabled,
    },
    "server_started",
  );
} catch (error) {
  app.log.error(
    {
      event: "server_failed_to_start",
      errorType: error instanceof Error ? error.name : "unknown",
    },
    "server_failed_to_start",
  );
  removeSignalHandlers();
  await app.close();
  await closeDatabase();
  process.exitCode = 1;
}
