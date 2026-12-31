import { readConsent } from "./google-analytics";
import { describe, expect, it, vi } from "vitest";
import { configuredMeasurementId, initializeTag, safePageLocation, mountGoogleAnalytics, analyticsConsentKey } from "./google-analytics";

function fixture(initial: string | null = null) {
  const listeners = new Map<string, () => void>();
  let value = initial;
  const panel = { dataset: { enabled: "true", measurement: "G-TEST123", siteOrigin: "https://example.test" }, hidden: true,
    querySelector: (key: string) => ({ addEventListener: (_event: string, fn: () => void) => listeners.set(key, fn), focus() {} }) };
  const appendChild = vi.fn();
  const doc = { querySelector: () => null, querySelectorAll: () => [], addEventListener: vi.fn(), createElement: () => ({}), head: { appendChild }, cookie: "" };
  const win = { navigator: {onLine:true}, addEventListener: (event: string, fn: (_:unknown)=>void) => listeners.set(event,fn as ()=>void), location: { origin: "https://example.test", href: "https://example.test/auzef/ortak/ders/?email=a@example.test#answer=1", reload: vi.fn() },
    localStorage: { getItem: () => value, setItem: (key: string, next: string) => { expect(key).toBe(analyticsConsentKey); value = next; } } };
  mountGoogleAnalytics(panel as unknown as HTMLElement, win as unknown as Window, doc as unknown as Document);
  return { listeners, panel, appendChild, doc, win };
}
describe("optional basic Google Analytics", () => {
  it("keeps v1 explicit refusal, but requires fresh permission for v1 approval", () => {
    const get = (v1: string, v2?: string) => ({getItem:(key:string)=>key===analyticsConsentKey ? v2??null : v1});
    expect(readConsent(get("granted"))).toBeNull();
    expect(readConsent(get("denied"))).toBe("denied");
    expect(readConsent(get("denied","granted"))).toBe("granted");
  });
  it("requires explicit deployment enable and a valid GA4 id", () => {
    expect(configuredMeasurementId("false", "G-1234")).toBeNull();
    expect(configuredMeasurementId("true", "UA-123")).toBeNull();
    expect(configuredMeasurementId("true", "G-1234")).toBe("G-1234");
  });
  it("drops queries, fragments and non-public routes", () => {
    expect(safePageLocation("https://example.test/auzef/ortak/ders/?email=a#answer=2")).toBe("https://example.test/auzef/ortak/ders/");
    expect(safePageLocation("https://example.test/account/a@example.test?key=abc")).toBe("https://example.test/");
  });
  it("sets denied defaults and disables ads and automatic pageviews", () => {
    const command = vi.fn(); initializeTag("G-TEST123", "https://example.test/?secret=abc#x", command);
    expect(command.mock.calls[0]).toEqual(["consent", "default", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" }]);
    expect(command.mock.calls[3][2]).toMatchObject({ send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, page_location: "https://example.test/", page_referrer: "" });
    expect(command.mock.calls[4]).toEqual(["event", "page_view", { page_location: "https://example.test/", page_referrer: "" }]);
  });
  it("never inserts a Google tag before consent or after refusal", () => {
    const f = fixture();
    expect(f.panel.hidden).toBe(false); expect(f.appendChild).not.toHaveBeenCalled();
    f.listeners.get("[data-analytics-deny]")!();
    expect(f.appendChild).not.toHaveBeenCalled();
    expect(fixture("denied").appendChild).not.toHaveBeenCalled();
  });
  it("cross-tab refusal disables the already loaded tag", () => {
    const f = fixture("granted");
    f.win.localStorage.setItem(analyticsConsentKey, "denied");
    (f.listeners.get("storage") as unknown as (e: {key:string})=>void)({key:analyticsConsentKey});
    expect((f.win as unknown as Record<string,unknown>)["ga-disable-G-TEST123"]).toBe(true);
  });
  it("loads once only after consent and disables/reloads after revocation", () => {
    const f = fixture(); f.listeners.get("[data-analytics-allow]")!(); f.listeners.get("[data-analytics-allow]")!();
    expect(f.appendChild).toHaveBeenCalledTimes(1);
    expect(f.appendChild.mock.calls[0][0]).toMatchObject({ referrerPolicy: "no-referrer" });
    f.listeners.get("[data-analytics-deny]")!();
    expect((f.win as unknown as Record<string, unknown>)["ga-disable-G-TEST123"]).toBe(true);
    expect(f.win.location.reload).toHaveBeenCalledTimes(1);
  });
});
