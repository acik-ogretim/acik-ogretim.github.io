// Basic consent mode: no Google requests or tags before an explicit choice.
export const analyticsConsentKey = "portal-google-analytics-consent-v1";
export type AnalyticsConsent = "granted" | "denied" | null;
export function configuredMeasurementId(enabled: unknown, id: unknown): string | null {
  return enabled === "true" && typeof id === "string" && /^G-[A-Z0-9]+$/.test(id) ? id : null;
}
export function safePageLocation(raw: string): string {
  const url = new URL(raw);
  const path = url.pathname;
  // Only public catalogue routes; never send query, hash, search, account or answer data.
  const publicCourse = /^\/(anadolu-aof|ataturk-aof|auzef|ankuzef)(?:\/[a-z0-9-]+){0,2}(?:\/(?:calisma|materyaller))?\/?$/;
  const publicPages = new Set(["/", "/rehber/", "/gizlilik/", "/hakkinda/", "/durum/"]);
  const normalized = path.endsWith("/") ? path : path + "/";
  return url.origin + (publicCourse.test(path) || publicPages.has(normalized) ? normalized : "/");
}
type TagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
type TagCommand = (...args: unknown[]) => void;
const denied = { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" } as const;
export function initializeTag(id: string, location: string, command: TagCommand): void {
  command("consent", "default", denied);
  command("consent", "update", { ...denied, analytics_storage: "granted" });
  command("js", new Date());
  const page_location = safePageLocation(location);
  command("config", id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, page_location, page_referrer: "" });
  command("event", "page_view", { page_location, page_referrer: "" });
}
export function readConsent(storage: Pick<Storage, "getItem">): AnalyticsConsent {
  try { const value = storage.getItem(analyticsConsentKey); return value === "granted" || value === "denied" ? value : null; } catch { return null; }
}
export function persistConsent(storage: Pick<Storage, "setItem">, value: Exclude<AnalyticsConsent, null>): boolean {
  try { storage.setItem(analyticsConsentKey, value); return true; } catch { return false; }
}
export function mountGoogleAnalytics(panel: HTMLElement, w: TagWindow = window, d: Document = document): void {
  const id = configuredMeasurementId(panel.dataset.enabled, panel.dataset.measurement);
  if (!id || w.location.origin !== panel.dataset.siteOrigin || panel.dataset.bound) return;
  panel.dataset.bound = "true";
  let storage: Storage;
  try { storage = w.localStorage; } catch { return; }
  let started = false;
  const flag = "ga-disable-" + id;
  const flags = w as unknown as Record<string, unknown>;
  const disable = () => { flags[flag] = true; };
  const start = () => {
    if (started || readConsent(storage) !== "granted") return;
    started = true; flags[flag] = false;
    w.dataLayer ??= [];
    w.gtag = function () { w.dataLayer!.push(arguments); };
    initializeTag(id, w.location.href, w.gtag);
    const script = d.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
    d.head.appendChild(script);
  };
  const forget = () => {
    // Remove only first-party GA cookies owned by this hostname, never study records.
    for (const key of d.cookie.split(";").map((s) => s.trim().split("=")[0])) {
      if (/^_ga(?:_[A-Z0-9]+)?$/.test(key)) d.cookie = key + "=; Max-Age=0; Path=/; SameSite=Lax";
    }
  };
  disable();
  const preference = readConsent(storage);
  if (preference === "granted") start(); else if (!preference) panel.hidden = false;
  panel.querySelector("[data-analytics-allow]")?.addEventListener("click", () => {
    if (persistConsent(storage, "granted")) { panel.hidden = true; start(); }
  });
  panel.querySelector("[data-analytics-deny]")?.addEventListener("click", () => {
    disable(); persistConsent(storage, "denied"); forget(); panel.hidden = true;
    if (started) w.location.reload();
  });
  d.querySelectorAll<HTMLElement>("[data-analytics-preferences]").forEach((button) => {
    button.hidden = false; button.addEventListener("click", () => { panel.hidden = false; panel.querySelector<HTMLButtonElement>("[data-analytics-allow]")?.focus(); });
  });
}
