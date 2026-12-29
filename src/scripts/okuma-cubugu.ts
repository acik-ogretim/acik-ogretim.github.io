// The one fixed bar of the read-aloud player (study room). It sits above the bottom edge and the safe area, never
// over the text being read or the floating video (the video moves up while the bar shows, see calisma-odasi.css).
// Controls, all icon buttons with an accessible name: close, previous sentence, play/pause, next sentence, speed
// (cycles 0.75 to 2x), volume (opens a slider) and, after the learner scrolled away, "Okunan yere dön".
// Speed and volume live in localStorage through TopicReader (konu-okuma.ts).
import { ArrowDownToLine, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X, createElement } from "lucide";
import { RATES, nextRate, type ReadingView, type TopicReader } from "./konu-okuma";

type IconNode = Parameters<typeof createElement>[0];

const rateLabel = (rate: number): string => `${String(rate).replace(".", ",")}×`;

function button(label: string, icon: IconNode, onClick: () => void, extra = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `okuma-dugme ${extra}`.trim();
  b.setAttribute("aria-label", label);
  b.title = label;
  b.append(createElement(icon, { width: 20, height: 20, "aria-hidden": "true" }));
  b.addEventListener("click", onClick);
  return b;
}

function setIcon(b: HTMLButtonElement, icon: IconNode): void {
  b.replaceChildren(createElement(icon, { width: 20, height: 20, "aria-hidden": "true" }));
}

/** Draws the bar once and keeps it in step with the reader. Returns a function that removes it. */
export function mountReadingBar(reader: TopicReader): () => void {
  document.getElementById("okuma-cubugu")?.remove();
  const bar = document.createElement("div");
  bar.id = "okuma-cubugu";
  bar.className = "okuma-cubugu";
  bar.dataset.okumaCubugu = "";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Sesli anlatım");
  bar.hidden = true;

  const close = button("Sesli anlatımı kapat", X, () => reader.dur(true), "okuma-kapat");
  const prev = button("Önceki cümle", SkipBack, () => reader.atla(-1));
  const play = button("Duraklat", Pause, () => (reader.view.state === "reading" ? reader.duraklat() : reader.devam()), "okuma-oynat");
  const next = button("Sonraki cümle", SkipForward, () => reader.atla(1));
  const speed = document.createElement("button");
  speed.type = "button";
  speed.className = "okuma-dugme okuma-hiz";
  speed.addEventListener("click", () => reader.setRate(nextRate(reader.view.rate)));
  const volume = button("Ses düzeyi", Volume2, () => panel.toggleAttribute("hidden"), "okuma-ses");
  volume.setAttribute("aria-haspopup", "true");
  const back = button("Okunan yere dön", ArrowDownToLine, () => reader.followAgain(), "okuma-don");

  const panel = document.createElement("div");
  panel.className = "okuma-ses-panel";
  panel.hidden = true;
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.step = "5";
  slider.setAttribute("aria-label", "Ses düzeyi");
  slider.addEventListener("input", () => reader.setVolume(Number(slider.value) / 100));
  panel.append(slider);

  bar.append(close, prev, play, next, speed, volume, back, panel);
  document.body.append(bar);

  const render = (v: ReadingView): void => {
    const active = v.state !== "idle";
    bar.hidden = !active;
    document.body.toggleAttribute("data-okuma-acik", active);
    if (!active) panel.hidden = true;
    const reading = v.state === "reading";
    setIcon(play, reading ? Pause : Play);
    play.setAttribute("aria-label", reading ? "Duraklat" : "Devam et");
    play.title = reading ? "Duraklat" : "Devam et";
    prev.disabled = v.index <= 0;
    next.disabled = v.index >= v.total - 1;
    speed.textContent = rateLabel(v.rate);
    speed.setAttribute("aria-label", `Okuma hızı ${rateLabel(v.rate)}, değiştirmek için dokun`);
    speed.title = `Hız (${RATES.map(rateLabel).join(", ")})`;
    setIcon(volume, v.volume === 0 ? VolumeX : v.volume < 0.5 ? Volume1 : Volume2);
    slider.value = String(Math.round(v.volume * 100));
    back.hidden = v.following;
  };
  reader.onChange = render;
  render(reader.view);

  return () => {
    reader.onChange = null;
    document.body.removeAttribute("data-okuma-acik");
    bar.remove();
  };
}
