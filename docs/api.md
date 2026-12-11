# Nutri-AI production API

Food-data administration is documented in [food reviews](food-reviews.md), including
the `/api/v1/admin/foods`, `/admin/food-reviews`, history and decision endpoints,
session role policy, mutation header and conflict behavior.

The backend exposes version `v1` at `/api/v1`. Private resources require the
Issue #8 session cookie. In development contract tests, the authentication
foundation also accepts `x-development-user-id`; this header is disabled in
staging and production.

Every JSON success response is:

```json
{ "success": true, "data": {}, "meta": {} }
```

List endpoints return `page`, `pageSize`, `total`, and `totalPages` in `meta`.
`pageSize` defaults to 20 and is capped at 100. Errors never expose provider,
database, or stack-trace details:

```json
{
  "success": false,
  "error": { "code": "VALIDATION_ERROR", "message": "Invalid request body" },
  "requestId": "req_example"
}
```

## Endpoint map

Operational endpoints are available outside the versioned API: `GET /health`
and `GET /health/live` report liveness, while `GET /ready` and
`GET /health/ready` report readiness with `200` when mandatory checks pass and
`503` otherwise. `GET /metrics` returns a Prometheus-compatible in-process
metrics snapshot. Health responses are intentionally coarse; use the returned
request ID and server logs for diagnosis.

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `GET /foods/search?q=&locale=&page=&pageSize=` | Public | Active canonical food search |
| `GET /foods/:id` | Public | Food and current nutrition provenance |
| `POST /meals` | Required | Create a confirmed manual meal |
| `GET /meals` | Required | User diary with date/type/status filters |
| `GET/PATCH/DELETE /meals/:id` | Required | Owned meal read, editable metadata, soft delete |
| `POST /meals/:id/explanation` | Required | Explain the nutrition snapshots of an owned confirmed meal |
| `POST /meal-analysis` | Required | Accept an image/input reference and create a pending job |
| `GET /meal-analysis/:id` | Required | Poll `PENDING`, `PROCESSING`, `READY`, or `FAILED` |
| `POST /meal-analysis/:id/confirm` | Required | Apply reviewed items and persist snapshots |
| `GET /nutrition/daily?date=&timeZone=` | Required | Confirmed meal totals for a calendar day |
| `GET /nutrition/weekly?from=&to=` | Required | Confirmed meal totals for a period |
| `GET /nutrition/weekly?ending=&timeZone=` | Required | Seven local calendar days of nutrition insights |
| `POST /ai/chat` | Required | Grounded assistant response from server context |
| `GET /recipes` | Public | Published recipe browsing |
| `GET /recipes/recommendations` | Required | Published Vietnamese recipes ranked for the account |
| `GET/POST /meal-plan` | Required | Read or replace the account’s saved meal plan |
| `POST/GET /water` | Required | Create and list water logs |
| `GET /habits/daily?date=&timeZone=` | Required | Daily hydration total and logged plant foods |
| `POST /habits/plants` | Required | Log one plant food for a calendar day |
| `GET/PATCH /profile/nutrition` | Required | Read or update the account’s nutrition goals and preferences |
| `GET /insights` | Required | User-owned transparent nutrition insights |
| `POST /barcode/scan` | Required | Exact local GTIN lookup with canonical food, package and nutrition provenance |
| `POST /storage/uploads` | Required | Validate and store one private JPEG, PNG, or WebP image |
| `GET /storage/objects/:id` | Required | Authenticated image content read |
| `GET /storage/objects/:id/url` | Required | Authenticated short-lived read URL or local API URL |
| `DELETE /storage/objects/:id` | Required | Delete an unattached upload |

## Meal diary

The web diary uses authenticated `GET /api/v1/meals` with server-side
pagination and optional meal type, status, and date filters. A calendar-day
filter accepts `date` and `timeZone`. The explicit `from` and `to` filters
accept inclusive ISO boundaries. After a save the diary can read the existing meal by its returned
ID. `PATCH /api/v1/meals/:id` accepts name, notes, date, and meal type.
Changing the date moves the meal and its existing nutrition snapshots to
the corresponding diary day. The diary reads attached photos through the
authenticated storage endpoint. `DELETE` soft-deletes the entry and
applies private image retention when an image is attached.

Meal explanations identify the largest saved item contribution for each
nutrient with complete data. Unknown totals remain unknown, and an unconfirmed
meal returns `409`. If text AI is configured, it writes a short overview from
the numeric totals, largest contributions, and item count. The evidence
always comes from saved snapshots. The API returns a snapshot explanation
when AI is unavailable.

## Confirmation semantics

### Photo recognition

The full `GET /api/v1` response includes `photoAnalysisAvailable`. Analyze
offers photo capture and upload when the API has a vision provider and a
database configured. Manual meal entry is available either way.

Send a private JPEG, PNG, or WebP through `POST /api/v1/storage/uploads`,
then post `{"inputType":"IMAGE","inputReference":"storage://object/{uuid}"}`
to `POST /api/v1/meal-analysis`. Each uploaded object can be attached to
one photo job. If a `mealId` is supplied, it must be an owned, empty draft.
The returned `analysisId` is used to poll the status. `READY` includes
stable prediction IDs, original labels, a canonical food ID for each
unique catalog match, and optional model confidence. Unmatched candidates
have `foodId: null`. A photo with no identifiable food is ready with an
empty list. The provider, requested model, and returned model version
are recorded with the analysis.

Each candidate may include `quantity`, `unit`, and `portionEstimate`.
The latter includes separate portion confidence, the evidence basis, and
the nutrition source and version used to check the unit. For example, a
visible 0.2 kg scale reading can be expressed as 200 g when the matched
food has a mass reference. A 300 mL marking uses a volume reference.
Counting two visible labeled servings uses a documented per-serving
reference, such as 45 g per serving, to produce an estimated 90 g.
The serving reference is included in the response for counted servings.
Low-confidence, incompatible, and unmeasurable portions have null
estimates. Users enter or edit the amount during review. The server uses
the submitted amount and unit for confirmation.

On failure, `GET /api/v1/meal-analysis/:id` returns `FAILED` with a
sanitized `AI_ANALYSIS_ERROR` when a job could not finish. Users can
retry by uploading the photo again, choose another photo, or enter food
manually. Photo suggestions do not produce confirmed meals or snapshots.

Recognition predictions are not nutrition facts. Confirmation validates the
user-owned analysis and every corrected food, resolves the active nutrition
source/version, calculates portions, writes `MealItemNutrition` snapshots, and
marks the meal confirmed in one transaction. Snapshots are write-once and all
daily/weekly totals read those snapshots. Retrying a completed confirmation is
safe and does not recalculate historical values.

An item can include its original `predictionId` when the user keeps or edits
a prediction. Each ID must belong to the owned analysis and appear only once.
New items omit it and removed suggestions are absent from the final list.
Confirmed meal details include snapshot source and version alongside the
saved portion when provenance is available. The Analyze cancel action uses
`DELETE /api/v1/meals/:id?draftOnly=true` so discarding a draft cannot delete
a meal that has already been confirmed.

Meal ownership is enforced in the service/repository boundary using the
authenticated user ID. A missing owned resource is reported as a stable
`MEAL_NOT_FOUND`, `FOOD_NOT_FOUND`, or `ANALYSIS_NOT_FOUND` error rather than
revealing whether another user owns it.

Image analysis references are stable `storage://object/{uuid}` values. The
analysis service resolves them through the authenticated storage service before
creating an analysis; client URLs, object keys, bucket names, and credentials
are not accepted as image identity.

## Packaged-food lookup

Barcode scanning validates EAN-8, UPC-A, EAN-13 and GTIN-14 check digits and
uses a unique 14-digit zero-padded local key. It preserves the submitted
representation and the existing response fields, adding `normalizedBarcode`,
canonical `foodId`, brand/variant, package and labeled-serving metadata, and
explicit `AVAILABLE`, `PARTIAL` or `UNAVAILABLE` nutrition availability.
Known identity can resolve without nutrition; unknown or inactive mappings
return HTTP 200 `UNRESOLVED` with null product/source. The endpoint never saves
a meal. See [packaged foods](packaged-foods.md) for examples, sources and imports.

Daily nutrition accepts a calendar date (`YYYY-MM-DD`) and an optional time
zone such as `Asia/Ho_Chi_Minh`. It defaults to UTC. The response includes
the confirmed meals, their count, and totals for the requested period.
`period.from` is inclusive and `period.to` is exclusive, even on days when a
clock change alters the length of the local day. Days with no meals have
zero totals.

The nutrition assistant accepts a `message` and up to six recent
`history` turns. It selects confirmed meal snapshot totals for today in the
account's reporting time zone and compares them with saved goals. Responses
include a `message`, `mode` (`ai` or `summary`), and the underlying `evidence`.
With `AI_PROVIDER=openai`, `AI_CHAT_MODEL` selects the text model. Requests send
the conversation and aggregate evidence with response storage disabled. Meal
names, notes, photos, and account identifiers are excluded from the evidence.
An unavailable provider returns the verified diary summary.

The Vietnam recipe catalog includes servings, ingredient quantities,
preparation steps, and diet tags. Recommendations screen for vegan,
vegetarian, and pescatarian dietary styles and match food exclusions against
ingredient names and curated aliases. Preferred ingredient matches rank
first. These matches use listed ingredients, so packaging and substitutions
still need to be checked for allergens. Recipes without reviewed nutrition
return `nutrition: null`.

Generate a plan with `startDate`, `days` (1–7), `servings` (1–8), and
`mealTypes` chosen from `BREAKFAST`, `LUNCH`, and `DINNER`. The planner cycles
through eligible Vietnamese recipes by meal type and leaves unsupported
slots empty. If the entire selection has no matches, the existing plan
stays saved. Reading the plan rechecks its recipe choices against the
account's current exclusions and published catalog. The energy goal is a
reference from account settings.

Weekly insights accept the last date of a seven-day period as
`ending=YYYY-MM-DD` and the same optional `timeZone`. The response includes
the period, totals, meal count, and seven chronological `days` with their
dates, totals, and meal counts. An empty day has zero meals and zero totals.
The `personalInsights` object compares each nutrient’s mean daily total
with the account's current goal. It reports the number of logged days with
complete data and the number at or above the goal. Unlogged days and
unknown daily totals are excluded from the averages.
The `from` and `to` form continues to return a range summary and its meals.

Water logs accept `amountMl`, `loggedAt`, and an optional UUID
`clientEntryId`. Repeating that ID for the same account returns the original
entry. Daily habits add up water within the requested local day. A plant food
log accepts `date` and `name` and returns `added: false` when the same
normalized name is already logged for that account and date.

Nutrition settings return two groups, `goals` and `preferences`. A PATCH can
send either group or both. Goals include energy, protein, carbohydrates,
fat, fiber, water, and plant variety. Preferences include the reporting time
zone, dietary style, preferred foods, and exclusions. The reporting time
zone is used for the dashboard, diary filters, weekly insights, and habits.

Unknown nutrients remain null in food and snapshot responses. Meal totals and
daily/weekly totals are null for a nutrient when an included item lacks it;
clients must display unknown values rather than coerce them to zero.
Confirmation rejects incompatible consumed/reference units with HTTP 400
`VALIDATION_ERROR`; mass and volume are never implicitly interchangeable.

## Stable error codes

`VALIDATION_ERROR`, `AUTHENTICATION_ERROR`, `AUTHORIZATION_ERROR`, `NOT_FOUND`,
`FOOD_NOT_FOUND`, `MEAL_NOT_FOUND`, `ANALYSIS_NOT_FOUND`, `CONFLICT`,
`INVALID_STATE`, `ANALYSIS_FAILED`, `ANALYSIS_NOT_READY`,
`NUTRITION_DATA_UNAVAILABLE`, `AI_ANALYSIS_ERROR`, `EXTERNAL_SERVICE_ERROR`,
`STORAGE_ERROR`, `STORAGE_OBJECT_NOT_FOUND`, `STORAGE_LIMIT_EXCEEDED`,
`STORAGE_INVALID_OBJECT`, `DATABASE_ERROR`, `RATE_LIMITED`, and
`INTERNAL_SERVER_ERROR`.

The API uses `400` for malformed input, `401`/`403` for auth failures, `404`
for missing owned resources, `201` for creation, `202` for asynchronous
analysis creation, `204` for soft-delete success, `409` for invalid state,
`429` for rate limits, and `5xx` for dependency or unexpected failures.
