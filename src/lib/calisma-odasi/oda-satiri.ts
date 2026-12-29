// Client helper: a list row plus a separate icon link to the course's study room (a link cannot nest in a link).
import { MonitorPlay, createElement } from "lucide";

export function odaSatiri(satir: HTMLElement, yol: string, dersAdi: string): HTMLElement {
  const sarici = document.createElement("div");
  sarici.className = "flex items-center gap-1 border-b border-line";
  satir.classList.add("min-w-0", "flex-1", "!border-b-0");
  const bag = document.createElement("a");
  bag.href = yol;
  bag.className = "q-ikon";
  bag.title = "Çalışma odası";
  bag.setAttribute("aria-label", `${dersAdi}: çalışma odası`);
  bag.append(createElement(MonitorPlay, { "aria-hidden": "true" }));
  sarici.append(satir, bag);
  return sarici;
}
