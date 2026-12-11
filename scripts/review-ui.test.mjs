import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("meal plans load and save for the authenticated session", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { getMealPlan, saveMealPlan } = await vite.ssrLoadModule("/src/services/mealPlanService.ts");
    const input = { startDate: "2026-12-13", days: 3, servings: 2, mealTypes: ["BREAKFAST", "DINNER"] };
    const saved = { ...input, entries: [], recipes: [], energyGoal: 2000 };
    const { signal } = new AbortController();
    globalThis.fetch = async (url, init) => {
      assert.ok(url.endsWith("/meal-plan"));
      assert.equal(init.credentials, "include");
      assert.equal(init.signal, signal);
      if (init.method === "POST") {
        assert.deepEqual(JSON.parse(init.body), input);
        return Response.json({ success: true, data: saved });
      }
      return Response.json({ success: true, data: null });
    };
    assert.equal(await getMealPlan(signal), null);
    assert.deepEqual(await saveMealPlan(input, signal), saved);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("recipe detail uses catalog ingredients and leaves unknown nutrition visible", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const { RecipeDetailModal } = await vite.ssrLoadModule("/src/components/recipes/RecipeDetailModal.tsx");
    const html = renderToStaticMarkup(React.createElement(RecipeDetailModal, {
      recipe: { name: { vi: "Cháo nấm", en: "Mushroom porridge" }, servings: 2,
        ingredients: [{ name: "Shiitake mushrooms", quantity: 150, unit: "g" }],
        instructions: ["Simmer until tender."], nutrition: null },
      onClose() {},
    }));
    assert.match(html, /Cháo nấm/);
    assert.match(html, /Shiitake mushrooms.*150 g/);
    assert.match(html, /Nutrition data is unavailable/);
  } finally {
    await vite.close();
  }
});

test("nutrition chat sends bounded history and uses authenticated server evidence", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { askNutritionAssistant } = await vite.ssrLoadModule("/src/services/assistantService.ts");
    const history = Array.from({ length: 8 }, (_, index) => ({ role: "user", content: `Question ${index}` }));
    const { signal } = new AbortController();
    const reply = { message: "Diary summary", mode: "summary", evidence: { mealCount: 1 } };
    globalThis.fetch = async (url, init) => {
      assert.ok(url.endsWith("/ai/chat"));
      assert.equal(init.credentials, "include");
      assert.equal(init.signal, signal);
      assert.deepEqual(JSON.parse(init.body), { message: "What did I log?", history: history.slice(-6) });
      return Response.json({ success: true, data: reply });
    };
    assert.deepEqual(await askNutritionAssistant("What did I log?", history, signal), reply);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("nutrition settings save through the session API and select report dates", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { updateNutritionSettings } = await vite.ssrLoadModule("/src/services/nutritionSettingsService.ts");
    const { localDay, getDailyNutrition } = await vite.ssrLoadModule("/src/services/nutritionService.ts");
    const { listMeals } = await vite.ssrLoadModule("/src/services/mealService.ts");
    const timeZone = "Asia/Ho_Chi_Minh";
    const date = localDay(new Date("2026-08-24T17:00:00Z"), timeZone);
    assert.equal(date, "2026-08-25");
    const preferences = { timeZone, dietaryPreference: "Vegetarian", foodPreferences: ["Tofu"], foodExclusions: [] };
    const { signal } = new AbortController();
    globalThis.fetch = async (url, options) => {
      assert.equal(options.credentials, "include");
      if (url.endsWith("/profile/nutrition")) {
        assert.equal(options.method, "PATCH");
        assert.deepEqual(JSON.parse(options.body), { preferences });
        return Response.json({ success: true, data: { preferences } });
      }
      const query = new URLSearchParams(url.split("?")[1]);
      assert.equal(query.get("date"), date);
      assert.equal(query.get("timeZone"), timeZone);
      return Response.json({ success: true, data: [] });
    };
    assert.deepEqual((await updateNutritionSettings({ preferences }, signal)).preferences, preferences);
    await getDailyNutrition(date, signal, timeZone);
    await listMeals({ page: 1, day: date, timeZone, status: "CONFIRMED", mealType: "" }, signal);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("weekly breakdown distinguishes an unlogged day from unknown nutrition", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const { NutrientRhythmChart } = await vite.ssrLoadModule("/src/components/insights/NutrientRhythmChart.tsx");
    const html = renderToStaticMarkup(React.createElement(NutrientRhythmChart, {
      days: [
        { date: "2026-08-24", mealCount: 0, totals: { calories: 0 } },
        { date: "2026-08-25", mealCount: 1, totals: { calories: null } },
        { date: "2026-08-26", mealCount: 1, totals: { calories: 350 } },
      ],
    }));
    assert.match(html, /No meals/);
    assert.match(html, /Unknown/);
    assert.match(html, /350 kcal/);
    assert.equal((html.match(/<meter /g) ?? []).length, 1);
  } finally {
    await vite.close();
  }
});

test("saved diary entries use authenticated storage URLs and editable dates", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const { mealPhotoUrl } = await vite.ssrLoadModule("/src/services/mealService.ts");
    const { SavedMealDetail } = await vite.ssrLoadModule("/src/components/diary/SavedMealDetail.tsx");
    const id = "89a64433-162f-436f-a4c8-761a1264cabb";
    const imageReference = `storage://object/${id}`;
    assert.ok(mealPhotoUrl(imageReference).endsWith(`/api/v1/storage/objects/${id}`));
    assert.equal(mealPhotoUrl("https://invalid.example/meal.png"), null);
    const html = renderToStaticMarkup(React.createElement(SavedMealDetail, {
      meal: { id, name: "Saved lunch", mealType: "LUNCH", status: "CONFIRMED",
        capturedAt: "2026-08-25T05:00:00Z", imageReference, items: [],
        totals: { calories: 250, protein: null, carbohydrates: 30, fat: 10, fiber: null } },
      onClose() {}, onUpdated() {}, onDeleted() {}, onExpired() {},
    }));
    assert.match(html, /Date and time/);
    assert.match(html, /Meal type/);
    assert.match(html, /alt="Photo of Saved lunch"/);
    assert.match(html, /Explain this meal/);
  } finally {
    await vite.close();
  }
});

test("dashboard reads the local calendar day and displays unknown saved nutrients", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  try {
    const { getDailyNutrition } = await vite.ssrLoadModule("/src/services/nutritionService.ts");
    const { TodayMeals } = await vite.ssrLoadModule("/src/components/dashboard/TodayMeals.tsx");
    const totals = { calories: 385, protein: null, carbohydrates: 44, fat: 12, fiber: null };
    const meal = { id: "saved-meal", mealType: "LUNCH", name: "Saved lunch",
      capturedAt: "2026-08-25T05:00:00Z", totals };
    const daily = { totals, meals: [meal], mealCount: 1 };
    const { signal } = new AbortController();
    globalThis.fetch = async (url, options) => {
      const query = new URLSearchParams(url.split("?")[1]);
      assert.ok(url.split("?")[0].endsWith("/nutrition/daily"));
      assert.equal(query.get("date"), "2026-08-25");
      assert.equal(query.get("timeZone"), Intl.DateTimeFormat().resolvedOptions().timeZone);
      assert.equal(options.credentials, "include");
      assert.equal(options.signal, signal);
      return Response.json({ success: true, data: daily });
    };
    const result = await getDailyNutrition("2026-08-25", signal);
    const props = { onSelectMeal() {}, onAddMeal() {}, onViewDiary() {} };
    const html = renderToStaticMarkup(React.createElement(TodayMeals, { ...props, meals: result.meals }));
    assert.match(html, /Saved lunch/);
    assert.match(html, /385 kcal/);
    assert.match(html, /Protein Unknown/);
    const empty = renderToStaticMarkup(React.createElement(TodayMeals, { ...props, meals: [] }));
    assert.match(empty, /No confirmed meals today/);
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("barcode lookup preserves digits and writes only a reviewed, sourced product", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalFetch = globalThis.fetch;
  const calls = [];
  const code = "036000291452";
  const product = {
    foodId: "product-id",
    productName: "Test product",
    nutritionAvailability: "PARTIAL",
    nutrition: { preparation: "AS_SOLD", servingUnit: "g", servingAmount: 100, protein: null },
  };
  try {
    const { scanBarcode, canLogProduct, saveScannedProduct } = await vite.ssrLoadModule("/src/services/barcodeService.ts");
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body, credentials: init.credentials });
      if (body.barcode === "invalid")
        return Response.json({ success: false, error: { code: "VALIDATION_ERROR" } }, { status: 400 });
      if (body.barcode === "00000000")
        return Response.json({ success: true, data: { barcode: body.barcode, status: "UNRESOLVED", product: null } });
      if (body.barcode)
        return Response.json({ success: true, data: { barcode: body.barcode, status: "RESOLVED", product } });
      return Response.json({ success: true, data: { id: "saved-meal" } });
    };
    const signal = new AbortController().signal;
    await assert.rejects(scanBarcode("invalid", signal), /valid check digit/);
    assert.equal((await scanBarcode("00000000", signal)).status, "UNRESOLVED");
    const found = await scanBarcode(code, signal);
    assert.equal(found.barcode, code);
    assert.equal(found.product.nutrition.protein, null);
    assert.equal(canLogProduct(found.product), true);
    const unavailable = { ...product, nutritionAvailability: "UNAVAILABLE", nutrition: null };
    assert.equal(canLogProduct(unavailable), false);
    assert.throws(() => saveScannedProduct(unavailable, 75, "g"), /no usable nutrition reference/);
    assert.equal(calls.length, 3);
    assert.ok(calls.every(({ url }) => url.endsWith("/barcode/scan")));
    assert.equal(calls[2].body.barcode, code);
    assert.equal((await saveScannedProduct(found.product, 75, "g")).id, "saved-meal");
    assert.ok(calls[3].url.endsWith("/meals"));
    assert.deepEqual(calls[3].body.items, [{ foodId: "product-id", quantity: 75, unit: "g" }]);
    assert.ok(calls.every(({ credentials }) => credentials === "include"));
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});

test("review frontend forms and session API client", async (context) => {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
  });
  const originalFetch = globalThis.fetch;
  try {
    const client = await vite.ssrLoadModule("/src/services/reviewService.ts");
    const auth = await vite.ssrLoadModule("/src/services/authService.ts");
    const { DraftEditor } = await vite.ssrLoadModule(
      "/src/components/admin/DraftEditor.tsx",
    );
    const food = {
      id: "test-food",
      nameVi: "Published food",
      canonicalName: "stable-id",
      status: "ACTIVE",
      aliases: [
        { id: "alias-id", alias: "Old alias", language: "vi", isActive: true },
      ],
      packagedProduct: { productName: "Product", sourceId: "source-id" },
      barcodes: [{ barcode: "4006381333931", status: "ACTIVE" }],
    };
    await context.test(
      "all operation editors render accessible fields; submitted values stay unchanged",
      () => {
        for (const type of client.operationTypes) {
          const operation = client.initialOperation(
            type,
            type === "CREATE_FOOD" ? null : food,
          );
          const draft = {
            operation,
            explanation: "Verified source",
            evidence: [{ kind: "CATALOG", reference: "Table page 18" }],
          };
          const before = JSON.stringify(draft);
          const html = renderToStaticMarkup(
            React.createElement(DraftEditor, {
              draft,
              food: type === "CREATE_FOOD" ? null : food,
              editing: false,
              pending: false,
              onChange() {},
              onSave() {},
              onCancel() {},
            }),
          );
          assert.ok(html.includes("Save draft"), type);
          assert.ok(html.includes("Supporting evidence"), type);
          assert.ok(html.includes("<label>Operation"), type);
          if (type === "PUBLISH_NUTRITION") {
            assert.ok(html.includes("preparation State"));
            assert.ok(html.includes('value="100"'));
            assert.ok(html.includes("Unknown") || html.includes("unknown"));
          }
          const disabled = renderToStaticMarkup(
            React.createElement(DraftEditor, {
              draft,
              food,
              editing: true,
              pending: true,
              onChange() {},
              onSave() {},
              onCancel() {},
            }),
          );
          assert.match(disabled, /<fieldset disabled=""/);
          assert.match(disabled, /<select[^>]*disabled=""/);
          assert.equal(JSON.stringify(draft), before);
        }
      },
    );
    await context.test(
      "draft, submit, decision and history calls carry session credentials and exact revisions",
      async () => {
        const calls = [];
        globalThis.fetch = async (url, init) => {
          calls.push({ url, init });
          return Response.json({
            success: true,
            data: { id: "review-id", state: "DRAFT" },
          });
        };
        const draft = {
          operation: {
            type: "UPDATE_FOOD",
            fields: { description: "Proposed correction" },
          },
          evidence: [{ kind: "CATALOG", reference: "Evidence" }],
          explanation: "Source",
          targetFoodId: food.id,
        };
        await client.reviewRequest("/food-reviews", "POST", draft);
        await client.reviewRequest("/food-reviews/review-id/submit", "POST", {
          revision: 2,
        });
        await client.reviewRequest("/food-reviews/review-id/approve", "POST", {
          revision: 2,
        });
        await client.reviewRequest("/food-reviews/review-id/history");
        assert.equal(calls.length, 4);
        for (const { init } of calls) {
          assert.equal(init.credentials, "include");
          assert.equal(init.headers["x-food-review-request"], "1");
        }
        assert.deepEqual(JSON.parse(calls[0].init.body), draft);
        assert.deepEqual(JSON.parse(calls[2].init.body), { revision: 2 });
      },
    );
    await context.test(
      "staff sign-out sends a valid bodyless cookie-authenticated request",
      async () => {
        let sent;
        globalThis.fetch = async (_url, init) => {
          sent = init;
          return Response.json({ success: true, data: { loggedOut: true } });
        };
        assert.deepEqual(await auth.logout(), { loggedOut: true });
        assert.equal(sent.method, "POST");
        assert.equal(sent.credentials, "include");
        assert.equal(sent.headers["content-type"], undefined);
        assert.equal(sent.body, undefined);
      },
    );
    await context.test(
      "conflict, permission and validation errors retain actionable messages and draft data",
      async () => {
        const draft = {
          revision: 2,
          operation: {
            type: "UPDATE_FOOD",
            fields: { description: "Unsaved work" },
          },
        };
        const before = JSON.stringify(draft);
        for (const status of [400, 401, 403, 409]) {
          globalThis.fetch = async () =>
            Response.json(
              {
                success: false,
                error: {
                  message:
                    status === 409
                      ? "Published data changed"
                      : "Request denied",
                  details: [
                    {
                      path: "operation.fields",
                      message: "Verify the proposed values",
                    },
                  ],
                },
              },
              { status },
            );
          await assert.rejects(
            client.reviewRequest("/food-reviews/id", "PATCH", draft),
            (e) =>
              e instanceof client.ReviewRequestError &&
              e.status === status &&
              e.message.includes("Verify the proposed values"),
          );
          assert.equal(JSON.stringify(draft), before);
        }
        globalThis.fetch = async () =>
          Response.json({
            success: true,
            data: [],
            meta: { page: 1, total: 0, totalPages: 0 },
          });
        assert.deepEqual(await client.reviewRequest("/food-reviews"), {
          data: [],
          meta: { page: 1, total: 0, totalPages: 0 },
        });
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
    await vite.close();
  }
});
