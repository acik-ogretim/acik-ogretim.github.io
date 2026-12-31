import { KIP_OLAYI } from "./ders-olaylari";
import { DOWNLOAD_COMPLETE_EVENT, courseEventParams, publicCourseFromUrl, type CourseEvent, type PublicCourse } from "./analytics-course-events";
// Basic consent mode: no Google requests or tags before an explicit choice.
export const analyticsConsentKey = "portal-google-analytics-consent-v2";
const legacyAnalyticsConsentKey = "portal-google-analytics-consent-v1";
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
  try {
    const value = storage.getItem(analyticsConsentKey);
    if (value === "granted" || value === "denied") return value;
    // Old refusal remains valid. Old approval covered pages only; expanded scope requires a new affirmative choice.
    return storage.getItem(legacyAnalyticsConsentKey) === "denied" ? "denied" : null;
  } catch { return null; }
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
  const sent = new Set<string>(); // In-memory per document, never persisted.
  const currentCourse = (): PublicCourse | null => {
    const path = publicCourseFromUrl(w.location.href, w.location.origin);
    if (!path) return null;
    const room = d.querySelector<HTMLElement>("#co[data-uni][data-ders]");
    const area = d.querySelector<HTMLElement>("[data-soru-alani][data-uni][data-ders]");
    if (path.kind === "room") {
      return room?.dataset.uni === path.institution_id && room?.dataset.ders === path.course_id ? path : null;
    }
    // Redirect aliases are not real course pages; use the canonical public route and rendered course heading.
    if (!d.querySelector("#ders-adi")) return null;
    if (area && (area.dataset.uni !== path.institution_id || area.dataset.ders !== path.course_id)) return null;
    const canonical = d.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
    const c = canonical ? publicCourseFromUrl(canonical, w.location.origin) : null;
    return c?.kind === "course" && c.institution_id === path.institution_id && c.course_id === path.course_id ? c : null;
  };
  const emit = (action: CourseEvent, course: PublicCourse | null) => {
    if (!started || readConsent(storage) !== "granted" || flags[flag] === true || !w.gtag || !w.navigator.onLine) return;
    const params = courseEventParams(action, course, safePageLocation(w.location.href));
    if (!params) return;
    const key = `${action}/${params.institution_id}/${params.course_id}`;
    if (sent.has(key)) return;
    sent.add(key);
    w.gtag("event", action, params);
  };
  const bindCourseEvents = () => {
    const course = currentCourse();
    if (course) emit(course.kind === "room" ? "study_room_open" : "course_open", course);
    let quizIntent = false;
    d.addEventListener("click", event => {
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const target = event.target;
      const link = target.closest<HTMLAnchorElement>("#ara-sonuc a[href]");
      if (link && new URL(w.location.href).pathname.replace(/\/$/, "") === "/ara") {
        emit("course_search_select", publicCourseFromUrl(link.href, w.location.origin));
      }
      // Only an actual learner click that changes the visible mode, not initialization,
      // restoration or a request for KIP_OLAYI state.
      if (course?.kind === "course" && target.closest('[data-kip="cozme"], #btn-toggle-interactive')
        && !d.body.classList.contains("is-interactive-mode")) {
        quizIntent = true;
        // The trusted native click is followed synchronously by the real mode event.
        // A capture-phase microtask can run before the target's handler.
        w.setTimeout(() => { quizIntent = false; }, 0);
      }
    }, true);
    w.addEventListener(KIP_OLAYI, event => {
      if (quizIntent && (event as CustomEvent<{ cozme?: boolean }>).detail?.cozme === true) {
        quizIntent = false;
        emit("quiz_start", course);
      }
    });
    w.addEventListener(DOWNLOAD_COMPLETE_EVENT, event => {
      const detail = (event as CustomEvent<{ uni?: string; ders?: string }>).detail;
      if (course?.kind === "course" && detail?.uni === course.institution_id && detail?.ders === course.course_id) emit("offline_download_complete", course);
    });
  };
  const start = () => {
    if (started || readConsent(storage) !== "granted") return;
    started = true; flags[flag] = false;
    w.dataLayer ??= [];
    w.gtag = function () { w.dataLayer!.push(arguments); };
    initializeTag(id, w.location.href, w.gtag);
    bindCourseEvents();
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
  w.addEventListener("storage", e => { if ((e.key === analyticsConsentKey || e.key === null) && readConsent(storage) !== "granted") disable(); });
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
