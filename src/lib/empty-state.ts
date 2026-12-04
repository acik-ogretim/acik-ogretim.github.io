// One empty-state box for every list a filter, a search or a mode can leave empty (questions, department
// course search, unit lists). It sits in the list area itself: an icon, a short reason, the total when it
// helps, and a "Süzgeci temizle" style button when something can be cleared. Styles: .bos-durum in global.css.
import { createElement, FilterX, Inbox, SearchX } from "lucide";

export type EmptyIcon = "filter" | "search" | "none";

export interface EmptyStateOptions {
  /** Short reason, one sentence. */
  reason: string;
  icon?: EmptyIcon;
  /** Total items before filtering; shown as a quiet second line when it is above zero. */
  total?: number;
  /** Noun for the total line, e.g. "soru". */
  unit?: string;
  clearLabel?: string;
  onClear?: () => void;
}

const ICONS = { filter: FilterX, search: SearchX, none: Inbox } as const;

/** Draws the box into `host` and shows it; `null` empties and hides the host. */
export function renderEmptyState(host: HTMLElement, options: EmptyStateOptions | null): void {
  if (!options) {
    host.replaceChildren();
    host.hidden = true;
    return;
  }
  const parts: HTMLElement[] = [];
  const icon = createElement(ICONS[options.icon ?? "none"], { width: 28, height: 28, "aria-hidden": "true" });
  icon.classList.add("bos-durum-ikon");
  parts.push(icon as unknown as HTMLElement);
  const reason = document.createElement("strong");
  reason.textContent = options.reason;
  parts.push(reason);
  if (options.total && options.total > 0) {
    const total = document.createElement("span");
    total.textContent = `Toplam ${options.total}${options.unit ? ` ${options.unit}` : ""}`;
    parts.push(total);
  }
  if (options.onClear) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "eylem-cip bos-durum-dugme";
    button.dataset.eylem = "temizle";
    button.append(createElement(FilterX, { width: 18, height: 18, "aria-hidden": "true" }));
    button.append(document.createTextNode(options.clearLabel ?? "Süzgeci temizle"));
    button.addEventListener("click", options.onClear);
    parts.push(button);
  }
  host.setAttribute("role", "status");
  host.classList.add("bos-durum");
  host.replaceChildren(...parts);
  host.hidden = false;
}
