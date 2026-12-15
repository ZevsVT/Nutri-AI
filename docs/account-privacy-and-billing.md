# Account privacy and billing

Profile & settings contains the privacy center and the subscription panel. The backend requires PostgreSQL and a signed-in account. Apply the migrations before enabling these routes.

## Privacy and consent

- AI processing and product analytics have independent, versioned consent records and default to off. Changing the scope of a consent notice requires updating its version so existing users can make a new choice.
- Photo analysis sends the submitted image to OpenAI. AI chat sends the message, recent conversation, daily nutrition totals, and saved goals. Revoking AI consent blocks new provider calls and queued photos that have yet to reach the provider. A request already sent to the provider may finish.
- The account JSON includes the account profile, diary and nutrition snapshots, habits, preferences, saved meal plan, AI analyses, consent history, recorded product events, and subscription status. Private photo downloads are available separately. The JSON identifies the files by photo ID.
- Account deletion requires the current password. It removes the account, invalidates its sessions, ends Stripe subscriptions, and schedules permanent removal of private images. The cleanup job retries failed object deletes. Catalog review history remains with the account attribution removed. Unsubmitted catalog drafts are withdrawn and their reservations released. Stripe may retain transaction records.
- Account logs, infrastructure backups, and processor retention follow their respective operational policies. Configure object versioning and backup retention so they honor the applicable deletion requirements.

## Stripe configuration

Create a recurring Price and configure Stripe’s Customer Portal. Set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET`, and `BILLING_RETURN_URL` together. The return URL should be the frontend origin followed by `/#account`. Staging and production require HTTPS and an allowed frontend origin.

Register `POST /api/v1/billing/webhook` for `checkout.session.completed` and `customer.subscription.created`, `updated`, `deleted`, `paused`, and `resumed`. The endpoint verifies the raw request signature and reads the current Stripe subscription before changing access. The Checkout redirect opens settings. Stripe’s subscription status determines paid access.

For a Stripe test-mode smoke test, subscribe from the privacy center, check that the account moves from Free to Premium after webhook delivery, then cancel through the portal and confirm the entitlement follows Stripe’s effective cancellation date.

Both tiers keep diary logging, food search, and the rest of the non-provider workflows available. `FREE_AI_DAILY_LIMIT` and `PREMIUM_AI_DAILY_LIMIT` default to 5 and 50. Photo analysis and AI chat share one per-account quota that resets at midnight UTC. A queued photo or an AI chat provider attempt consumes one request. Safely handled chat requests and local summaries without an AI provider do not consume quota.

## API and product events

| Route | Purpose |
| --- | --- |
| `GET /api/v1/account/privacy` | Read current consent choices and downloadable photos |
| `PUT /api/v1/account/consents` | Change one choice using `purpose`, `granted`, and the current notice `version` |
| `GET /api/v1/account/export` | Download the account JSON |
| `GET /api/v1/account/photos/:id` | Download an owned photo |
| `DELETE /api/v1/account` | Delete the account using `password` and `confirm: true` |
| `GET /api/v1/account/entitlements` | Read plan, subscription state, quota, and AI processing access |
| `POST /api/v1/account/billing/checkout` | Open Stripe Checkout |
| `POST /api/v1/account/billing/portal` | Open the Stripe Customer Portal |
| `POST /api/v1/account/events` | Record an allowlisted interaction name after opt-in |
| `GET /api/v1/admin/product-events` | Read 90-day aggregate event counts as an admin |

The analytics payload contains only an allowlisted event name. Stored events are associated with the account and timestamp so they can be removed on revocation or deletion. Current events cover meal capture and review, diary and insights, food search, and subscription activity. Analytics start after an account opts in. There is no anonymous signup tracking.
