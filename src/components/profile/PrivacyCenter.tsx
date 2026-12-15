import { useEffect, useState } from "react";
import {
  accountPhotoUrl, consentGranted, deleteAccount, exportAccount, getEntitlements,
  getPrivacySettings, openBilling, saveConsent, trackProductEvent,
  type ConsentPurpose, type Entitlements, type PrivacySettings,
} from "../../services/accountService";
import { Button } from "../common/Button";

const options: { purpose: ConsentPurpose; label: string; description: string }[] = [
  {
    purpose: "AI_PROCESSING",
    label: "AI processing",
    description: "Allow NutriAI to send photos you submit for analysis to OpenAI. If you use the assistant, it sends your questions, recent conversation, and daily nutrition totals and goals.",
  },
  {
    purpose: "ANALYTICS",
    label: "Product analytics",
    description: "Share which app features you use. Events contain feature names and timestamps. Turning this off removes your recorded product events.",
  },
];

export function PrivacyCenter({ onDeleted }: { onDeleted: () => void }) {
  const [privacy, setPrivacy] = useState<PrivacySettings>();
  const [billing, setBilling] = useState<Entitlements>();
  const [loadError, setLoadError] = useState("");
  const [billingError, setBillingError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(() =>
    new URLSearchParams(window.location.search).get("billing") === "checkout");

  useEffect(() => {
    const controller = new AbortController();
    void getPrivacySettings(controller.signal).then(setPrivacy).catch(() => {
      if (!controller.signal.aborted) setLoadError("Could not load your privacy choices.");
    });
    void getEntitlements(controller.signal).then(setBilling).catch(() => {
      if (!controller.signal.aborted) setBillingError("Could not load your subscription and AI usage.");
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (billing?.billingAvailable && billing.plan === "free") trackProductEvent("premium_viewed");
  }, [billing?.billingAvailable, billing?.plan]);

  useEffect(() => {
    if (!checkoutPending) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let attempts = 0;
    const finish = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("billing");
      window.history.replaceState(null, "", url);
      setCheckoutPending(false);
    };
    const refresh = async () => {
      try {
        const current = await getEntitlements(controller.signal);
        if (controller.signal.aborted) return;
        setBilling(current);
        if (current.plan === "premium") {
          finish();
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      if (++attempts < 5) {
        timer = window.setTimeout(() => void refresh(), 3_000);
      } else {
        finish();
        setStatus("Stripe confirmation is taking longer than expected. Check your subscription in the billing portal.");
      }
    };
    timer = window.setTimeout(() => void refresh(), 2_000);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [checkoutPending]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not complete that action.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="profile-settings-group" aria-labelledby="account-privacy">
        <h3 id="account-privacy">Privacy center</h3>
        <p>Your account stores your diary, photos, goals, and preferences to provide your nutrition history.</p>
        {privacy ? (
          <fieldset disabled={busy} className="account-choice-list">
            <legend>Optional data uses</legend>
            {options.map(({ purpose, label, description }) => (
              <label key={purpose} className="account-choice">
                <input type="checkbox" checked={consentGranted(privacy, purpose)} onChange={(event) => {
                  const granted = event.target.checked;
                  void run(async () => {
                    setPrivacy(await saveConsent(purpose, granted, privacy.version));
                    setStatus(`${label} ${granted ? "enabled" : "disabled"}.`);
                  });
                }} />
                <span><strong>{label}</strong><br />{description}</span>
              </label>
            ))}
          </fieldset>
        ) : <p role={loadError ? "alert" : "status"}>{loadError || "Loading privacy choices…"}</p>}
        <div className="account-actions">
          <Button icon="download" disabled={busy} onClick={() => void run(async () => {
            await exportAccount();
            setStatus("Account data downloaded.");
          })}>Download account data</Button>
          <Button variant="subtle" disabled={busy} onClick={() => setConfirming(true)}>Delete account</Button>
        </div>
        {privacy && privacy.photos.length > 0 && (
          <details>
            <summary>Download photos ({privacy.photos.length})</summary>
            <ul>
              {privacy.photos.map((photo) => (
                <li key={photo.id}>
                  <a href={accountPhotoUrl(photo.id)}>{photo.fileName} · {new Date(photo.createdAt).toLocaleDateString()}</a>
                </li>
              ))}
            </ul>
          </details>
        )}
        {confirming && (
          <form className="account-deletion" onSubmit={(event) => {
            event.preventDefault();
            if (confirmed && password && !busy) void run(async () => {
              await deleteAccount(password);
              onDeleted();
            });
          }}>
            <h4>Permanently delete your account</h4>
            <p>This removes your diary, settings, and sessions, queues your photos for erasure, and ends any active subscription. Payment records may be retained by the payment processor.</p>
            <label className="form-label">Current password
              <input className="form-input" type="password" autoComplete="current-password"
                value={password} required maxLength={128} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="account-choice">
              <input type="checkbox" required checked={confirmed} disabled={busy}
                onChange={(event) => setConfirmed(event.target.checked)} />
              <span>I understand this is permanent.</span>
            </label>
            <div className="account-actions">
              <Button disabled={busy} onClick={() => { setConfirming(false); setPassword(""); setConfirmed(false); }}>Cancel</Button>
              <Button variant="danger" type="submit" loading={busy} disabled={!confirmed || !password}>Permanently delete</Button>
            </div>
          </form>
        )}
      </section>
      <section className="profile-settings-group" aria-labelledby="account-billing">
        <h3 id="account-billing">Subscription and AI usage</h3>
        {billing ? (
          <>
            <p><strong>{billing.plan === "premium" ? "Premium" : "Free"}</strong> · {billing.ai.remaining} of {billing.ai.limit} AI requests remaining today</p>
            <p>Photo analysis and AI chat share a daily limit. It resets {new Date(billing.ai.resetsAt).toLocaleString()}.</p>
            {checkoutPending && billing.plan === "free" && <p role="status">Waiting for Stripe to confirm your subscription.</p>}
            {billing.billingAvailable && (
              <div className="account-actions">
                {!checkoutPending && billing.plan === "free" && (!billing.subscription ||
                  ["none", "canceled", "incomplete_expired"].includes(billing.subscription.status)) && (
                  <Button disabled={busy} onClick={() => void run(() => openBilling("checkout"))}>Upgrade to Premium</Button>
                )}
                {billing.subscription && (
                  <Button disabled={busy} onClick={() => void run(() => openBilling("portal"))}>Manage subscription</Button>
                )}
              </div>
            )}
          </>
        ) : <p role={billingError ? "alert" : "status"}>{billingError || "Loading AI usage…"}</p>}
      </section>
      {(loadError || billingError) && <Button onClick={() => {
        setLoadError(""); setBillingError(""); setRevision((value) => value + 1);
      }}>Retry account settings</Button>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
    </>
  );
}
