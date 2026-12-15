import { API_BASE_URL } from "./apiBaseUrl";
import { apiRequest } from "./apiClient";

export type ConsentPurpose = "AI_PROCESSING" | "ANALYTICS";

export interface PrivacySettings {
  version: string;
  consents: Record<ConsentPurpose, { status: "GRANTED" | "REVOKED"; version: string } | null>;
  photos: { id: string; fileName: string; createdAt: string }[];
}

export interface Entitlements {
  plan: "free" | "premium";
  ai: { limit: number; used: number; remaining: number; resetsAt: string };
  subscription: { status: string; accessUntil: string | null } | null;
  billingAvailable: boolean;
  aiProcessingAllowed: boolean;
}

const accountUrl = `${API_BASE_URL}/api/v1/account`;

export async function getPrivacySettings(signal?: AbortSignal) {
  return (await apiRequest<PrivacySettings>("/account/privacy", { signal })).data;
}

export function consentGranted(settings: PrivacySettings, purpose: ConsentPurpose) {
  const consent = settings.consents[purpose];
  return consent?.status === "GRANTED" && consent.version === settings.version;
}

export async function saveConsent(purpose: ConsentPurpose, granted: boolean, version: string) {
  return (await apiRequest<PrivacySettings>("/account/consents", {
    method: "PUT", body: JSON.stringify({ purpose, granted, version }),
  })).data;
}

export async function getEntitlements(signal?: AbortSignal) {
  return (await apiRequest<Entitlements>("/account/entitlements", { signal })).data;
}

export function accountPhotoUrl(id: string) {
  return `${accountUrl}/photos/${encodeURIComponent(id)}`;
}

export async function exportAccount() {
  const response = await fetch(`${accountUrl}/export`, { credentials: "include" });
  if (!response.ok) throw new Error("Could not export your account data.");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "nutriai-account.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function deleteAccount(password: string) {
  return apiRequest("/account", { method: "DELETE", body: JSON.stringify({ password, confirm: true }) });
}

export async function openBilling(action: "checkout" | "portal") {
  const { data } = await apiRequest<{ url: string }>(`/account/billing/${action}`, { method: "POST" });
  window.location.assign(data.url);
}

type ClientEvent = "diary_opened" | "insight_opened" | "meal_review_opened" | "meal_review_discarded" |
  "premium_viewed" | "food_selected" | "food_search_started" | "meal_corrected";

export function trackProductEvent(name: ClientEvent) {
  void apiRequest("/account/events", { method: "POST", body: JSON.stringify({ name }) }).catch(() => {});
}
