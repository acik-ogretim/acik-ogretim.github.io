import { Combobox } from "@base-ui/react/combobox";
import { Drawer } from "@base-ui/react/drawer";
import { Tabs } from "@base-ui/react/tabs";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  Headphones,
  Highlighter,
  ListChecks,
  ListTree,
  MoveHorizontal,
  Play,
  Printer,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { anlatimHtml, dusunHtml, esc, kitaptaParagraf, mdHtml } from "../lib/calisma-odasi/akis";
import {
  htmlKavramlariniSar,
  kavramMotoru,
  metinKavramlariniSar,
  type KavramMotoru,
} from "../lib/calisma-odasi/kavram";
import {
  STUDY_ROOM_STRINGS,
  UNIT_SECTION_IDS,
  type UnitSectionId,
} from "../lib/calisma-odasi/metinler";
import {
  medyaCipEtiketi,
  saatYaz,
  type CalismaKavrami,
  type CalismaKonu,
  type CalismaManifesti,
  type CalismaManifestUnite,
  type CalismaMedyasi,
  type CalismaSatiri,
  type CalismaUnitePaketi,
  type CalismaUniteSorusu,
} from "../lib/calisma-odasi/sema";
import type { Vurgu } from "../lib/calisma-odasi/vurgu";
import { yildizKimligi, type Yildiz } from "../lib/calisma-odasi/yildiz";

export interface UnitProgressInfo {
  solved: number;
  total: number;
  completed: boolean;
}

export interface StudyRoomUnitHandle {
  scrollToTranscriptLine: (index: number) => void;
  scrollToQuestion: (questionId: string) => void;
  setDrawerOpen: (open: boolean) => void;
}

export interface StudyRoomUnitViewProps {
  handleRef?: Ref<StudyRoomUnitHandle>;
  manifest: CalismaManifesti;
  activeUnitNo: number;
  unitData: CalismaUnitePaketi | null;
  loading: boolean;
  openSections: UnitSectionId[];
  activeSection: UnitSectionId;
  playingLineIndex: number;
  activeTopicNo: string | null;
  readingTopicNo: string | null;
  speechSupported: boolean;
  activeMedia: CalismaMedyasi | null;
  answers: Record<string, { secim: string | null; dogru: boolean; zaman?: number }>;
  starredSet: ReadonlySet<string>;
  starredItems?: readonly Yildiz[];
  highlights?: readonly Vurgu[];
  unitProgress: Record<number, UnitProgressInfo>;
  swipeEnabled: boolean;
  workbookUrl?: string;
  workbookTitle?: string;
  lineTargetKey: (lineIndex: number) => string;
  matchConceptIndices: (text: string) => number[];
  onToggleSwipe: () => void;
  onSelectUnit: (unitNo: number, section?: UnitSectionId, topicNo?: string) => void;
  onOpenSectionsChange: (sections: UnitSectionId[], focusedSection?: UnitSectionId) => void;
  onAnswerQuestion: (question: CalismaUniteSorusu, optionKey: string) => void;
  onTopicsRendered: (container: HTMLElement) => void;
  onTranscriptRendered: (container: HTMLElement) => void;
  onMediaSlotReady?: (slot: HTMLElement | null) => void;
}

const trLower = (s: string): string => s.toLocaleLowerCase("tr");

function findNearestTopic(sectionNo: string | undefined, topics: CalismaKonu[]): CalismaKonu | null {
  let current = sectionNo ?? "";
  const byNo = new Map(topics.map((k) => [k.no, k]));
  while (current) {
    const found = byNo.get(current);
    if (found) return found;
    current = current.includes(".") ? current.slice(0, current.lastIndexOf(".")) : "";
  }
  return null;
}

function buildTopicSummaryHtml(topic: CalismaKonu, motor: KavramMotoru): string {
  const structured = anlatimHtml(topic) + dusunHtml(topic);
  if (structured) {
    return htmlKavramlariniSar(structured, motor);
  }
  const source = (topic.anlatim ?? topic.metin ?? "").trim();
  if (!source) return "";
  const firstParagraphs = source
    .split(/\n+/)
    .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
    .filter((line) => line.length >= 30)
    .slice(0, 3);
  if (!firstParagraphs.length) return "";
  const rawHtml = firstParagraphs.map((p) => mdHtml(p)).join("");
  return htmlKavramlariniSar(rawHtml, motor);
}

function TopicBlock({
  topic,
  topicIndex,
  totalTopics,
  medias,
  concepts,
  conceptMotor,
  starredSet,
  isCurrent,
  isReading,
  speechSupported,
  matchConceptIndices,
}: {
  topic: CalismaKonu;
  topicIndex: number;
  totalTopics: number;
  medias: CalismaMedyasi[];
  concepts: CalismaKavrami[];
  conceptMotor: KavramMotoru;
  starredSet: ReadonlySet<string>;
  isCurrent: boolean;
  isReading: boolean;
  speechSupported: boolean;
  matchConceptIndices: (text: string) => number[];
}) {
  const strings = STUDY_ROOM_STRINGS;

  // Deterministic concept wrapping inside useMemo so React re-renders never wipe out .co-kavram buttons
  const bodyHtml = useMemo(() => {
    let raw = "";
    if (topic.anlatim) {
      raw = `<div class="co-ak-anlatim">${mdHtml(topic.anlatim)}</div>`;
    } else {
      const notes = anlatimHtml(topic);
      if (notes) {
        raw = `<div class="co-ak-anlatim">${notes}</div>`;
      } else {
        const paragraphs = topic.metin
          .split("\n")
          .filter((x) => x.trim())
          .map(
            (x) =>
              `<p>${x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`,
          )
          .join("");
        raw = paragraphs ? `<div class="co-ak-anlatim co-ak-kitapmetni">${paragraphs}</div>` : "";
      }
    }
    return htmlKavramlariniSar(raw, conceptMotor);
  }, [topic, conceptMotor]);

  const notesHtml = useMemo(
    () => htmlKavramlariniSar(anlatimHtml(topic), conceptMotor),
    [topic, conceptMotor],
  );
  const thinkContent = useMemo(
    () =>
      htmlKavramlariniSar(
        dusunHtml(topic).replace(/^<h4[^>]*>[^<]*<\/h4>/, ""),
        conceptMotor,
      ),
    [topic, conceptMotor],
  );

  const { topicConcepts, properNames } = useMemo(() => {
    const tConcepts: { index: number; item: CalismaKavrami }[] = [];
    concepts.forEach((item, index) => {
      if (item.konu === topic.no && !item.tur) {
        tConcepts.push({ index, item });
      }
    });
    const matched = matchConceptIndices(`${topic.anlatim ?? ""} ${topic.metin}`);
    const pNames: { index: number; item: CalismaKavrami }[] = [];
    const seen = new Set<number>();
    for (const idx of matched) {
      if (seen.has(idx)) continue;
      seen.add(idx);
      const item = concepts[idx];
      if (item?.tur) pNames.push({ index: idx, item });
    }
    return { topicConcepts: tConcepts, properNames: pNames };
  }, [concepts, matchConceptIndices, topic]);

  const mediaChips = useMemo(() => {
    return medias.flatMap((m) => {
      const range = topic.video[m.id] ?? m.konuAraliklari[topic.no];
      const firstLine = range ? m.satirlar[range.ilk] : undefined;
      if (!firstLine) return [];
      return [
        {
          id: m.id,
          tur: m.tur,
          label: medyaCipEtiketi(m, saatYaz(firstLine.bas)),
        },
      ];
    });
  }, [medias, topic]);

  const hasSpeakableText = Boolean((topic.anlatim || topic.metin || "").trim());

  return (
    <article
      className="co-ak-blok"
      id={`ak-${topic.no}`}
      data-ak-konu={topic.no}
      data-dolu="1"
      data-simdi={isCurrent ? "" : undefined}
      aria-labelledby={`ak-b-${topic.no}`}
    >
      <header className="co-ak-baslik">
        <button type="button" className="co-ak-ad" id={`ak-b-${topic.no}`} data-ak-sar={topic.no}>
          <span className="co-no">{topic.goster ?? topic.no}</span>
          <span className="co-ak-ad-metin">{topic.baslik}</span>
        </button>
        {(mediaChips.length > 0 || (hasSpeakableText && speechSupported)) && (
          <div className="co-ak-cipler">
            {mediaChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="co-cip"
                data-ak-medya={chip.id}
                data-no={topic.no}
              >
                {chip.tur === "ses" ? (
                  <Headphones size={14} aria-hidden />
                ) : (
                  <Play size={14} aria-hidden />
                )}
                <span>{chip.label}</span>
              </button>
            ))}
            {hasSpeakableText && speechSupported && (
              <button
                type="button"
                className="co-cip"
                data-ak-oku={topic.no}
                aria-pressed={isReading}
              >
                <AudioLines size={14} aria-hidden />
                <span>{isReading ? strings.stopReading : strings.readAloud}</span>
              </button>
            )}
          </div>
        )}
      </header>

      <div className="co-ak-govde" data-ak-govde>
        {topic.gorsel && (
          <figure className="co-ak-gorsel">
            <img
              src={topic.gorsel}
              alt={topic.baslik}
              width={1376}
              height={768}
              loading="lazy"
              decoding="async"
            />
          </figure>
        )}
        <div
          className="co-ak-metin"
          data-vurgu-kok
          data-hedef={`o${topic.no}`}
          dangerouslySetInnerHTML={{ __html: bodyHtml }}
        />

        {(topicConcepts.length > 0 ||
          properNames.length > 0 ||
          (topic.anlatim && notesHtml) ||
          thinkContent) && (
          <div className="co-ak-katlar">
            {topicConcepts.length > 0 && (
              <details className="co-ak-kat">
                <summary>
                  <ChevronDown size={16} aria-hidden />
                  <span>
                    {strings.conceptsTitle} ({topicConcepts.length})
                  </span>
                </summary>
                <div className="co-ak-kat-ic">
                  <dl className="co-tanimlar co-ak-kavramlar">
                    {topicConcepts.map(({ index, item }) => (
                      <div key={`${item.terim}-${index}`}>
                        <dt>
                          <button
                            type="button"
                            className="co-kavram"
                            data-k={String(index)}
                            data-yildizli={starredSet.has(yildizKimligi(item)) ? "" : undefined}
                          >
                            {item.terim}
                          </button>
                        </dt>
                        <dd>{item.tanim}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </details>
            )}

            {properNames.length > 0 && (
              <details className="co-ak-kat">
                <summary>
                  <ChevronDown size={16} aria-hidden />
                  <span>
                    {strings.namesTitle} ({properNames.length})
                  </span>
                </summary>
                <div className="co-ak-kat-ic">
                  <dl className="co-tanimlar co-ak-kavramlar">
                    {properNames.map(({ index, item }) => (
                      <div key={`${item.terim}-${index}`}>
                        <dt>
                          <button
                            type="button"
                            className="co-kavram"
                            data-k={String(index)}
                            data-yildizli={starredSet.has(yildizKimligi(item)) ? "" : undefined}
                          >
                            {item.terim}
                          </button>
                        </dt>
                        <dd>{item.tanim}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </details>
            )}

            {topic.anlatim && notesHtml && (
              <details className="co-ak-kat">
                <summary>
                  <ChevronDown size={16} aria-hidden />
                  <span>{strings.notesTitle}</span>
                </summary>
                <div className="co-ak-kat-ic" dangerouslySetInnerHTML={{ __html: notesHtml }} />
              </details>
            )}

            {thinkContent && (
              <details className="co-ak-kat">
                <summary>
                  <ChevronDown size={16} aria-hidden />
                  <span>{strings.thinkTitle}</span>
                </summary>
                <div className="co-ak-kat-ic" dangerouslySetInnerHTML={{ __html: thinkContent }} />
              </details>
            )}
          </div>
        )}

        <footer className="co-ak-alt">
          <div className="co-ak-eylem">
            {topic.calisma?.miniTest && topic.calisma.miniTest.length > 0 && (
              <button type="button" className="co-dugme" data-dene={topic.no}>
                <CircleHelp size={18} aria-hidden />
                <span>{strings.tryYourself}</span>
              </button>
            )}
            {topicIndex < totalTopics - 1 && (
              <button
                type="button"
                className="co-dugme co-dugme-birincil"
                data-ak-sonraki={topic.no}
              >
                <ArrowDown size={18} aria-hidden />
                <span>{strings.nextTopic}</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </article>
  );
}

export default function CalismaOdasiUnite({
  handleRef,
  manifest,
  activeUnitNo,
  unitData,
  loading,
  activeSection,
  playingLineIndex,
  activeTopicNo,
  readingTopicNo,
  speechSupported,
  activeMedia,
  answers,
  starredSet,
  starredItems = [],
  highlights = [],
  unitProgress,
  swipeEnabled,
  workbookUrl,
  workbookTitle,
  lineTargetKey,
  matchConceptIndices,
  onToggleSwipe,
  onSelectUnit,
  onOpenSectionsChange,
  onAnswerQuestion,
  onTopicsRendered,
  onTranscriptRendered,
}: StudyRoomUnitViewProps) {
  const strings = STUDY_ROOM_STRINGS;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unitQuery, setUnitQuery] = useState("");
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);

  const topicsContainerRef = useRef<HTMLDivElement | null>(null);
  const ozetContainerRef = useRef<HTMLDivElement | null>(null);
  const transcriptContainerRef = useRef<HTMLOListElement | null>(null);
  const [unitListParentEl, setUnitListParentEl] = useState<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const units = manifest.uniteler;

  // Unit change notice: which unit opened and in which direction, so a swipe or arrow never switches unnoticed.
  const oncekiUniteRef = useRef(activeUnitNo);
  const KAYDIRMA_ESIGI = 120;
  const ipucuRef = useRef<HTMLDivElement>(null);
  const ustRef = useRef<HTMLDivElement>(null);

  // Once the header is stuck at the top it paints the strip above it (phone status bar area).
  useEffect(() => {
    const ust = ustRef.current;
    if (!ust) return;
    let bekliyor = false;
    const yapisik = (): void => {
      bekliyor = false;
      const durma = Number.parseFloat(getComputedStyle(ust).top) || 0;
      ust.toggleAttribute("data-yapisik", ust.getBoundingClientRect().top <= durma + 1);
    };
    const kaydir = (): void => {
      if (bekliyor) return;
      bekliyor = true;
      requestAnimationFrame(yapisik);
    };
    yapisik();
    addEventListener("scroll", kaydir, { passive: true });
    return () => removeEventListener("scroll", kaydir);
  }, []);
  const [uniteBildirim, setUniteBildirim] = useState<{ yon: "ileri" | "geri"; metin: string; anahtar: number } | null>(null);
  useEffect(() => {
    const onceki = oncekiUniteRef.current;
    oncekiUniteRef.current = activeUnitNo;
    if (onceki === activeUnitNo) return;
    const u = units.find((x) => x.no === activeUnitNo);
    setUniteBildirim({
      yon: activeUnitNo > onceki ? "ileri" : "geri",
      metin: `${strings.unitPrefix} ${activeUnitNo}${u ? `: ${u.baslik}` : ""}`,
      anahtar: Date.now(),
    });
    const t = window.setTimeout(() => setUniteBildirim(null), 2200);
    return () => window.clearTimeout(t);
  }, [activeUnitNo, units, strings.unitPrefix]);
  const currentUnitIndex = useMemo(
    () => Math.max(0, units.findIndex((u) => u.no === activeUnitNo)),
    [units, activeUnitNo],
  );
  const currentUnitMeta: CalismaManifestUnite | undefined = units[currentUnitIndex] ?? units[0];
  const prevUnit = currentUnitIndex > 0 ? units[currentUnitIndex - 1] : null;
  const nextUnit = currentUnitIndex < units.length - 1 ? units[currentUnitIndex + 1] : null;

  const conceptMotor = useMemo(
    () => kavramMotoru(unitData?.kavramlar ?? []),
    [unitData],
  );

  const filteredUnits = useMemo(() => {
    const q = trLower(unitQuery.trim());
    if (!q) return units;
    return units.filter((u) => {
      if (trLower(`${strings.unitPrefix} ${u.no} ${u.baslik}`).includes(q)) return true;
      return u.konuBasliklari.some((k) => trLower(`${k.no} ${k.baslik}`).includes(q));
    });
  }, [units, unitQuery, strings.unitPrefix]);

  const comboboxItems = useMemo(
    () =>
      Combobox.createItems(filteredUnits, {
        getValue: (u) => u.no,
        getLabel: (u) => `${strings.unitPrefix} ${u.no}${u.baslik ? `: ${u.baslik}` : ""}`,
      }),
    [filteredUnits, strings.unitPrefix],
  );

  const unitVirtualizer = useVirtualizer({
    count: filteredUnits.length,
    getScrollElement: () => unitListParentEl,
    estimateSize: () => 72,
    overscan: 6,
  });

  const transcriptLines: CalismaSatiri[] = useMemo(
    () => activeMedia?.satirlar ?? unitData?.dokum ?? [],
    [activeMedia, unitData],
  );

  const questions: CalismaUniteSorusu[] = useMemo(
    () => unitData?.sorular ?? [],
    [unitData],
  );

  const selectTab = (sectionId: UnitSectionId) => {
    onOpenSectionsChange([sectionId], sectionId);
  };

  useImperativeHandle(
    handleRef,
    () => ({
      scrollToTranscriptLine: (index: number) => {
        if (index < 0 || index >= transcriptLines.length) return;
        const line = transcriptLines[index];
        if (!line) return;
        const el = document.getElementById(`co-s-${line.i}`)?.closest<HTMLElement>(".co-paragraf");
        if (!el) return;
        const ust = Math.max(0, ...[".co-ust-yapiskan"].map((s) => {
          const r = document.querySelector(s)?.getBoundingClientRect();
          return r && r.top < innerHeight / 3 ? r.bottom : 0;
        }));
        const oynatici = document.querySelector<HTMLElement>("#co-video-kab[data-floating='true']")?.getBoundingClientRect();
        const alt = oynatici && oynatici.top > innerHeight / 2 ? oynatici.top : innerHeight;
        const r = el.getBoundingClientRect();
        if (r.top >= ust + 8 && r.bottom <= alt - 8) return;
        window.scrollBy({
          top: r.top - ust - 16,
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      },
      scrollToQuestion: (questionId: string) => {
        setHighlightedQuestionId(questionId);
        window.requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(
            `#co-sorular-liste .co-sq[data-sq="${CSS.escape(questionId)}"]`,
          );
          el?.scrollIntoView({
            block: "center",
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          });
        });
        window.setTimeout(() => {
          setHighlightedQuestionId((prev) => (prev === questionId ? null : prev));
        }, 2200);
      },
      setDrawerOpen: (open: boolean) => setDrawerOpen(open),
    }),
    [transcriptLines],
  );

  useEffect(() => {
    if (drawerOpen && unitListParentEl) {
      unitVirtualizer.measure();
    }
  }, [drawerOpen, unitListParentEl, unitVirtualizer]);

  useEffect(() => {
    if (unitData) {
      if (topicsContainerRef.current) onTopicsRendered(topicsContainerRef.current);
      if (ozetContainerRef.current) onTopicsRendered(ozetContainerRef.current);
    }
    // highlights too: a new highlight or note re-renders the topic HTML, which drops the marks until they are re-applied
  }, [unitData, activeSection, onTopicsRendered, highlights]);

  useEffect(() => {
    if (transcriptContainerRef.current && activeSection === "dokum" && transcriptLines.length > 0) {
      onTranscriptRendered(transcriptContainerRef.current);
    }
  }, [transcriptLines, activeSection, onTranscriptRendered, activeMedia, highlights]);

  const jumpToTopicInUnit = (topicNo: string) => {
    if (activeSection !== "anlatim") {
      selectTab("anlatim");
    }
    window.requestAnimationFrame(() => {
      document.getElementById(`ak-${topicNo}`)?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    });
  };

  const solvedInUnit = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id])).length,
    [questions, answers],
  );
  const correctInUnit = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id]?.dogru)).length,
    [questions, answers],
  );

  const unitHeadingText = currentUnitMeta
    ? `${strings.unitPrefix} ${currentUnitMeta.no}${currentUnitMeta.baslik ? `: ${currentUnitMeta.baslik}` : ""}`
    : `${strings.unitPrefix} ${activeUnitNo}`;

  const topicMap = useMemo(
    () => new Map((unitData?.konular ?? []).map((k) => [k.no, k])),
    [unitData],
  );

  const summaryCount = useMemo(() => {
    if (!unitData) return currentUnitMeta?.konular.length ?? 0;
    return unitData.konular.filter((k) =>
      Boolean(
        k.calisma?.ozet ||
          k.calisma?.temelNoktalar?.length ||
          k.calisma?.tartismaSorulari?.length ||
          (k.anlatim ?? k.metin ?? "").trim().length >= 30,
      ),
    ).length;
  }, [unitData, currentUnitMeta]);

  const topicSummaries = useMemo(() => {
    if (!unitData || activeSection !== "ozet") return [];
    return unitData.konular
      .map((k) => ({
        topic: k,
        html: buildTopicSummaryHtml(k, conceptMotor),
      }))
      .filter((item) => item.html.length > 0);
  }, [unitData, activeSection, conceptMotor]);

  const { plainConcepts, properNameConcepts } = useMemo(() => {
    const plain: { index: number; item: CalismaKavrami }[] = [];
    const names: { index: number; item: CalismaKavrami }[] = [];
    (unitData?.kavramlar ?? []).forEach((item, index) => {
      if (item.tur) names.push({ index, item });
      else plain.push({ index, item });
    });
    return { plainConcepts: plain, properNameConcepts: names };
  }, [unitData]);

  const tabCounts: Record<UnitSectionId, string | number> = {
    anlatim: unitData?.konular.length ?? currentUnitMeta?.konular.length ?? 0,
    ozet: summaryCount,
    kavramlar: (unitData?.kavramlar.length ?? 0) + highlights.length,
    dokum: transcriptLines.length,
    sorular: `${solvedInUnit}/${questions.length || currentUnitMeta?.soruSayisi || 0}`,
  };

  return (
    <div
      className="co-tek-unite"
      data-aktif-unite={activeUnitNo}
      data-aktif-bolum={activeSection}
      onTouchStart={(e) => {
        if (!swipeEnabled || e.touches.length !== 1) return;
        const kok = e.currentTarget;
        const basla = e.target as HTMLElement;
        if (!basla.closest(".co-sekme-panel") || basla.closest(".co-unite-icindekiler, .co-ak-cipler, button, a, input")) return;
        // a sideways-scrolling row (topic chips, tabs, tables) owns its own horizontal swipe
        for (let el = e.target as HTMLElement | null; el && el !== kok; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
        }
        const x0 = e.touches[0].clientX;
        const y0 = e.touches[0].clientY;
        const paneller = Array.from(kok.querySelectorAll<HTMLElement>(".co-sekme-panel"));
        const ipucu = ipucuRef.current;
        let dx = 0;
        let dy = 0;
        const ciz = (): void => {
          const hedef = dx < 0 ? nextUnit : prevUnit;
          const yatay = Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5 && Boolean(hedef);
          const kay = yatay ? Math.max(-56, Math.min(56, dx * 0.3)) : 0;
          for (const p of paneller) {
            p.style.transition = "none";
            p.style.transform = kay ? `translateX(${kay}px)` : "";
          }
          if (!ipucu) return;
          ipucu.hidden = !yatay;
          if (!yatay || !hedef) return;
          const hazir = Math.abs(dx) >= KAYDIRMA_ESIGI;
          ipucu.dataset.yon = dx < 0 ? "ileri" : "geri";
          ipucu.toggleAttribute("data-hazir", hazir);
          const metin = ipucu.querySelector("span");
          if (metin) metin.textContent = `${hazir ? "Bırak: " : ""}${strings.unitPrefix} ${hedef.no}`;
        };
        const tasi = (ev: TouchEvent): void => {
          if (ev.touches.length !== 1) return;
          dx = ev.touches[0].clientX - x0;
          dy = ev.touches[0].clientY - y0;
          ciz();
        };
        const birak = (ev: TouchEvent): void => {
          document.removeEventListener("touchmove", tasi);
          document.removeEventListener("touchend", birak);
          document.removeEventListener("touchcancel", birak);
          for (const p of paneller) {
            p.style.transition = "transform 0.18s ease-out";
            p.style.transform = "";
          }
          if (ipucu) ipucu.hidden = true;
          if (ev.type === "touchcancel" || getSelection()?.toString().trim()) return;
          if (Math.abs(dx) >= KAYDIRMA_ESIGI && Math.abs(dx) > Math.abs(dy) * 3) {
            if (dx < 0 && nextUnit) onSelectUnit(nextUnit.no, activeSection);
            else if (dx > 0 && prevUnit) onSelectUnit(prevUnit.no, activeSection);
          }
        };
        document.addEventListener("touchmove", tasi, { passive: true });
        document.addEventListener("touchend", birak);
        document.addEventListener("touchcancel", birak);
      }}
    >
      <div ref={ipucuRef} className="co-kaydirma-ipucu" hidden aria-hidden="true">
        <ChevronLeft size={18} aria-hidden className="co-ipucu-geri" />
        <span />
        <ChevronRight size={18} aria-hidden className="co-ipucu-ileri" />
      </div>

      {uniteBildirim && (
        <div key={uniteBildirim.anahtar} className="co-unite-bildirim" data-yon={uniteBildirim.yon} role="status">
          {uniteBildirim.yon === "ileri" ? <ChevronRight size={16} aria-hidden /> : <ChevronLeft size={16} aria-hidden />}
          <span>{uniteBildirim.metin}</span>
        </div>
      )}

      {/* Base UI Tabs: Konu anlatımı, Özet, Kavramlar, Döküm, Sorular */}
      <Tabs.Root
        value={activeSection}
        onValueChange={(nextVal) => {
          const sec = (UNIT_SECTION_IDS as readonly string[]).includes(String(nextVal))
            ? (nextVal as UnitSectionId)
            : "anlatim";
          selectTab(sec);
        }}
        className="co-sekmeler-kok"
      >
        <div className="co-ust-yapiskan" ref={ustRef}>
          {/* Unit bar, sticky together with the tab row */}
          <div className="co-unite-cubuk" id="co-unite-cubuk">
            <button
              type="button"
              id="co-unite-onceki"
              className="co-unite-nav-dugme"
              disabled={!prevUnit}
              aria-label={strings.previousUnit}
              title={strings.previousUnit}
              onClick={() => prevUnit && onSelectUnit(prevUnit.no, activeSection)}
            >
              <ChevronLeft size={20} aria-hidden />
            </button>

            <button
              type="button"
              id="co-unite-baslik-dugme"
              className="co-unite-baslik-dugme"
              onClick={() => setDrawerOpen(true)}
              aria-label={`${unitHeadingText} · ${strings.openUnits}`}
            >
              <h2 className="co-unite-baslik" id="co-unite-baslik">
                {unitHeadingText}
              </h2>
            </button>

            <div className="co-unite-cubuk-sag">
              <button
                type="button"
                id="co-unite-sonraki"
                className="co-unite-nav-dugme"
                disabled={!nextUnit}
                aria-label={strings.nextUnit}
                title={strings.nextUnit}
                onClick={() => nextUnit && onSelectUnit(nextUnit.no, activeSection)}
              >
                <ChevronRight size={20} aria-hidden />
              </button>

              <button
                type="button"
                id="co-yatay-kaydirma"
                className="co-unite-nav-dugme"
                aria-pressed={swipeEnabled}
                aria-label={strings.toggleSwipe}
                title={strings.toggleSwipe}
                onClick={onToggleSwipe}
              >
                <MoveHorizontal size={18} aria-hidden />
              </button>

              <button
                type="button"
                id="co-uniteler-ac"
                className="co-unite-nav-dugme co-uniteler-tetik"
                aria-label={strings.openUnits}
                title={strings.openUnits}
                onClick={() => setDrawerOpen(true)}
              >
                <ListTree size={20} aria-hidden />
              </button>
            </div>
          </div>

          <div className="co-sekmeler-kusak">
          <Tabs.List
            id="co-sekmeler"
            className="co-sekmeler"
            aria-label={strings.inUnitTocLabel}
          >
            {UNIT_SECTION_IDS.map((secId) => {
              const isSelected = activeSection === secId;
              return (
                <Tabs.Tab
                  key={secId}
                  value={secId}
                  id={`co-sekme-${secId}`}
                  data-sekme={secId}
                  data-bolum-tetik={secId}
                  data-bolum-atla={secId}
                  data-panel-open={isSelected ? "" : undefined}
                  className="co-sekme"
                >
                  {secId === "anlatim" && <BookOpen size={15} aria-hidden />}
                  {secId === "ozet" && <FileText size={15} aria-hidden />}
                  {secId === "kavramlar" && <Highlighter size={15} aria-hidden />}
                  {secId === "dokum" && <Play size={15} aria-hidden />}
                  {secId === "sorular" && <ListChecks size={15} aria-hidden />}
                  <span>{strings.sections[secId]}</span>
                  <span className="co-sayac" data-sayac={secId}>
                    {tabCounts[secId]}
                  </span>
                </Tabs.Tab>
              );
            })}
          </Tabs.List>

          <button
            type="button"
            className="co-cip co-yazdir-dugme"
            data-ak-yazdir={activeUnitNo}
            data-ak-bolum={activeSection}
            aria-label={strings.printUnit}
            title={strings.printUnit}
          >
            <Printer size={15} aria-hidden />
          </button>
        </div>
        </div>

        {/* Optional workbook / course info */}
        {(workbookUrl || manifest.dersBilgisi) && (
          <div className="co-unite-ekbilgi">
            {workbookUrl && (
              <a
                className="co-dugme"
                href={workbookUrl}
                download
                title={workbookTitle ?? strings.downloadWorkbook}
              >
                <BookOpen size={16} aria-hidden />
                <span>{workbookTitle ?? strings.downloadWorkbook}</span>
              </a>
            )}
            {manifest.dersBilgisi && (
              <details className="co-ak-zayifkab co-ders-bilgisi">
                <summary>{strings.courseInfoTitle}</summary>
                <div
                  className="co-ak-anlatim co-ders-bilgisi-ic"
                  dangerouslySetInnerHTML={{
                    __html: mdHtml(manifest.dersBilgisi.replace(/^#\s+[^\n]+\n+/, "")),
                  }}
                />
              </details>
            )}
          </div>
        )}

        {/* 1. Konu anlatımı */}
        <Tabs.Panel
          value="anlatim"
          id="co-bolum-anlatim"
          data-panel="anlatim"
          className="co-sekme-panel"
          keepMounted
        >
          {unitData && unitData.konular.length > 1 && (
            <nav className="co-unite-icindekiler" aria-label={strings.inUnitTocLabel}>
              <div className="co-unite-konu-cipler">
                {unitData.konular.map((k) => (
                  <button
                    key={k.no}
                    type="button"
                    className="co-konu-kisa-cip"
                    data-konu-atla={k.no}
                    aria-current={activeTopicNo === k.no ? "true" : undefined}
                    onClick={() => jumpToTopicInUnit(k.no)}
                  >
                    <span className="co-no">{k.goster ?? k.no}</span>
                    <span className="co-konu-kisa-ad">{k.baslik}</span>
                  </button>
                ))}
              </div>
            </nav>
          )}

          <div className="co-sekme-ic" ref={topicsContainerRef} id="co-ak-liste">
            {loading && !unitData ? (
              <p className="co-bos">{strings.loadingUnit}</p>
            ) : !unitData || unitData.konular.length === 0 ? (
              <p className="co-bos">{strings.noTopicsInUnit}</p>
            ) : (
              unitData.konular.map((k, idx) => (
                <TopicBlock
                  key={k.no}
                  topic={k}
                  topicIndex={idx}
                  totalTopics={unitData.konular.length}
                  medias={unitData.medyalar}
                  concepts={unitData.kavramlar}
                  conceptMotor={conceptMotor}
                  starredSet={starredSet}
                  isCurrent={activeTopicNo === k.no}
                  isReading={readingTopicNo === k.no}
                  speechSupported={speechSupported}
                  matchConceptIndices={matchConceptIndices}
                />
              ))
            )}
          </div>
        </Tabs.Panel>

        {/* 2. Özet */}
        <Tabs.Panel
          value="ozet"
          id="co-bolum-ozet"
          data-panel="ozet"
          className="co-sekme-panel"
        >
          <div className="co-sekme-ic co-ozet-liste" id="co-p-ozet" ref={ozetContainerRef}>
            {loading && !unitData ? (
              <p className="co-bos">{strings.loadingUnit}</p>
            ) : topicSummaries.length === 0 ? (
              <p className="co-bos">{strings.noSummaryInUnit}</p>
            ) : (
              topicSummaries.map(({ topic, html }) => (
                <article
                  key={topic.no}
                  className="co-ozet-kart"
                  data-ozet-konu={topic.no}
                >
                  <header className="co-ozet-kart-ust">
                    <div>
                      <span className="co-no">{topic.goster ?? topic.no}</span>
                      <h3 className="co-ozet-kart-baslik">{topic.baslik}</h3>
                    </div>
                    <button
                      type="button"
                      className="co-dugme"
                      data-git-konu={topic.no}
                      onClick={() => jumpToTopicInUnit(topic.no)}
                    >
                      <ArrowRight size={15} aria-hidden />
                      <span>{strings.goToTopic}</span>
                    </button>
                  </header>
                  <div
                    className="co-ak-metin co-ozet-govde"
                    data-vurgu-kok
                    data-hedef={`z${topic.no}`}
                    dangerouslySetInnerHTML={{ __html: html }}
                  />
                </article>
              ))
            )}
          </div>
        </Tabs.Panel>

        {/* 3. Kavramlar */}
        <Tabs.Panel
          value="kavramlar"
          id="co-bolum-kavramlar"
          data-panel="kavramlar"
          className="co-sekme-panel"
        >
          <div className="co-sekme-ic co-kavramlar-panel" id="co-p-kavramlar">
            {starredItems.length > 0 && (
              <section className="co-kavram-bolum" aria-labelledby="co-yildizli-baslik">
                <h3 className="co-alt-baslik" id="co-yildizli-baslik">
                  {strings.starredConceptsTitle} ({starredItems.length})
                </h3>
                <div className="co-kavram-izgara">
                  {starredItems.map((y) => {
                    const kvIndex =
                      unitData?.kavramlar.findIndex(
                        (x) => trLower(x.terim) === trLower(y.terim),
                      ) ?? -1;
                    const kv = kvIndex >= 0 ? unitData?.kavramlar[kvIndex] : undefined;
                    const k = topicMap.get(y.konu);
                    const yId = yildizKimligi(y);
                    return (
                      <div key={yId} className="co-vurgu-kart" data-yildiz-kart={yId}>
                        <strong>{y.terim}</strong>
                        {kv && <p className="co-ozet">{kv.tanim}</p>}
                        <span className="co-vurgu-meta">
                          {k ? `${k.goster ?? k.no} ${k.baslik}` : y.konu}
                        </span>
                        <div className="co-vurgu-eylem">
                          <button
                            type="button"
                            className="co-dugme"
                            data-git-konu={y.konu}
                          >
                            <ArrowRight size={15} aria-hidden />
                            <span>{strings.goToTopic}</span>
                          </button>
                          <button
                            type="button"
                            className="co-dugme"
                            data-yildiz-kaldir={yId}
                          >
                            <Star size={15} aria-hidden />
                            <span>Yıldızı kaldır</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {highlights.length > 0 && (
              <section className="co-kavram-bolum" aria-labelledby="co-vurgular-baslik">
                <h3 className="co-alt-baslik" id="co-vurgular-baslik">
                  {strings.highlightsTitle} ({highlights.length})
                </h3>
                <div className="co-kavram-izgara">
                  {[...highlights].sort((a, b) => b.zaman - a.zaman).map((v) => {
                    const k = v.konu ? topicMap.get(v.konu) : undefined;
                    return (
                      <div key={v.id} className="co-vurgu-kart" data-vid={v.id}>
                        <blockquote>{v.exact}</blockquote>
                        {v.not && <p className="co-vurgu-not">{v.not}</p>}
                        {k && (
                          <span className="co-vurgu-meta">
                            {k.goster ?? k.no} {k.baslik}
                          </span>
                        )}
                        <div className="co-vurgu-eylem">
                          {v.konu && (
                            <button
                              type="button"
                              className="co-dugme"
                              data-vurgu-git={v.id}
                            >
                              <ArrowRight size={15} aria-hidden />
                              <span>{strings.goToTopic}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="co-dugme"
                            data-vurgu-sil={v.id}
                          >
                            <Trash2 size={15} aria-hidden />
                            <span>Sil</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {plainConcepts.length === 0 && properNameConcepts.length === 0 ? (
              <p className="co-bos">{strings.noConceptsInUnit}</p>
            ) : (
              <>
                {plainConcepts.length > 0 && (
                  <section className="co-kavram-bolum" aria-labelledby="co-kavram-liste-baslik">
                    <h3 className="co-alt-baslik" id="co-kavram-liste-baslik">
                      {strings.conceptsTitle} ({plainConcepts.length})
                    </h3>
                    <dl className="co-tanimlar co-ak-kavramlar co-kavram-liste">
                      {plainConcepts.map(({ index, item }) => {
                        const isStarred = starredSet.has(yildizKimligi(item));
                        const topicObj = topicMap.get(item.konu);
                        return (
                          <div key={`${item.terim}-${index}`} className="co-kavram-satir">
                            <dt className="co-kavram-satir-ust">
                              <button
                                type="button"
                                className="co-kavram"
                                data-k={String(index)}
                                data-yildizli={isStarred ? "" : undefined}
                              >
                                {item.terim}
                              </button>
                              <div className="co-kavram-satir-eylemler">
                                <button
                                  type="button"
                                  className="co-yildiz-kucuk"
                                  data-yildiz={String(index)}
                                  aria-pressed={isStarred}
                                  aria-label={isStarred ? "Yıldızı kaldır" : "Yıldızla"}
                                  title={isStarred ? "Yıldızı kaldır" : "Yıldızla"}
                                >
                                  <Star size={15} aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  className="co-balon-konu"
                                  data-git-konu={item.konu}
                                >
                                  {topicObj ? topicObj.goster ?? topicObj.no : item.konu}
                                </button>
                              </div>
                            </dt>
                            <dd>{item.tanim}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </section>
                )}

                {properNameConcepts.length > 0 && (
                  <section className="co-kavram-bolum" aria-labelledby="co-adlar-liste-baslik">
                    <h3 className="co-alt-baslik" id="co-adlar-liste-baslik">
                      {strings.namesTitle} ({properNameConcepts.length})
                    </h3>
                    <dl className="co-tanimlar co-ak-kavramlar co-kavram-liste">
                      {properNameConcepts.map(({ index, item }) => {
                        const isStarred = starredSet.has(yildizKimligi(item));
                        const topicObj = topicMap.get(item.konu);
                        return (
                          <div key={`${item.terim}-${index}`} className="co-kavram-satir">
                            <dt className="co-kavram-satir-ust">
                              <button
                                type="button"
                                className="co-kavram"
                                data-k={String(index)}
                                data-yildizli={isStarred ? "" : undefined}
                              >
                                {item.terim}
                              </button>
                              <div className="co-kavram-satir-eylemler">
                                <button
                                  type="button"
                                  className="co-yildiz-kucuk"
                                  data-yildiz={String(index)}
                                  aria-pressed={isStarred}
                                  aria-label={isStarred ? "Yıldızı kaldır" : "Yıldızla"}
                                  title={isStarred ? "Yıldızı kaldır" : "Yıldızla"}
                                >
                                  <Star size={15} aria-hidden />
                                </button>
                                <button
                                  type="button"
                                  className="co-balon-konu"
                                  data-git-konu={item.konu}
                                >
                                  {topicObj ? topicObj.goster ?? topicObj.no : item.konu}
                                </button>
                              </div>
                            </dt>
                            <dd>{item.tanim}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </section>
                )}
              </>
            )}
          </div>
        </Tabs.Panel>

        {/* 4. Döküm (Time-coded transcript in page scroll, with deterministic concept underlining) */}
        <Tabs.Panel
          value="dokum"
          id="co-bolum-dokum"
          data-panel="dokum"
          className="co-sekme-panel"
        >
          <div className="co-sekme-ic">
            {transcriptLines.length === 0 ? (
              <p className="co-bos">{strings.noTranscriptInUnit}</p>
            ) : (
              <div data-testid="virtual-transcript">
                <ol
                  ref={transcriptContainerRef}
                  className="co-dokum"
                  id="co-dokum"
                >
                  {transcriptLines.map((s, idx) => {
                    const prevLine = idx > 0 ? transcriptLines[idx - 1] : null;
                    const showTopicHeader = Boolean(
                      s.konu && (!prevLine || prevLine.konu !== s.konu),
                    );
                    const topicObj = s.konu ? topicMap.get(s.konu) : undefined;
                    const isPlaying = s.i === playingLineIndex;
                    const lineHtml = metinKavramlariniSar(s.m, conceptMotor);
                    return (
                      <li
                        key={s.i}
                        data-index={idx}
                        className="co-dokum-satir-oge"
                      >
                        {showTopicHeader && topicObj && (
                          <div className="co-grup">
                            <button type="button" data-git-konu={topicObj.no}>
                              <span>{topicObj.goster ?? topicObj.no}</span>
                              <span>{topicObj.baslik}</span>
                            </button>
                          </div>
                        )}
                        <div className="co-paragraf">
                          <button
                            type="button"
                            className="co-dinle"
                            data-dinle={s.i}
                            aria-label={`${s.k ? `${s.k}, ` : ""}${saatYaz(s.bas)}`}
                            title={saatYaz(s.bas)}
                          >
                            <Headphones size={16} aria-hidden />
                          </button>
                          <span
                            className="co-satir"
                            id={`co-s-${s.i}`}
                            data-i={s.i}
                            data-simdi={isPlaying ? "" : undefined}
                            tabIndex={0}
                          >
                            <span
                              className="co-satir-metin"
                              data-vurgu-kok
                              data-hedef={lineTargetKey(s.i)}
                              dangerouslySetInnerHTML={{ __html: lineHtml }}
                            />
                          </span>
                          {s.q && (
                            <button
                              type="button"
                              className="co-soru-bag"
                              data-soru-git={s.q}
                              data-unite={s.u ?? activeUnitNo}
                            >
                              <ListChecks size={14} aria-hidden />
                              <span>{strings.goToQuestion}</span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </Tabs.Panel>

        {/* 5. Sorular */}
        <Tabs.Panel
          value="sorular"
          id="co-bolum-sorular"
          data-panel="sorular"
          className="co-sekme-panel"
        >
          <div className="co-sekme-ic" id="co-p-sinav">
            {questions.length === 0 ? (
              <p className="co-bos">{strings.noQuestionsInUnit}</p>
            ) : (
              <>
                <p className="co-sq-ozet" id="co-sq-ozet">
                  {solvedInUnit} / {questions.length} {strings.solvedSummary}
                  {solvedInUnit > 0 ? `, ${correctInUnit} ${strings.correctCountSuffix}` : ""}
                </p>
                <div data-testid="virtual-questions">
                  <div className="co-sq-liste" id="co-sorular-liste">
                    {questions.map((q, idx) => {
                      const ans = answers[q.id];
                      const relatedTopic = findNearestTopic(q.konu, unitData?.konular ?? []);
                      const supportingParagraph =
                        ans && relatedTopic ? kitaptaParagraf(relatedTopic.metin, q) : null;
                      return (
                        <article
                          key={q.id}
                          className="co-sq"
                          data-sq={q.id}
                          data-index={idx}
                          data-cevaplandi={ans ? "1" : undefined}
                          data-vurgula={highlightedQuestionId === q.id ? "" : undefined}
                        >
                          <div className="co-sq-ust">
                            <span className="co-no">{idx + 1}</span>
                            {q.sinav && (
                              <span className="co-sq-meta" title={q.sinavlar ?? q.sinav}>
                                {q.sinav}
                              </span>
                            )}
                          </div>
                          <p className="co-soru-metin">{q.text}</p>
                          <div className="co-sq-secenekler">
                            {Object.entries(q.options).map(([key, text]) => {
                              const isRight = Boolean(ans && key === q.answer);
                              const isWrong = Boolean(
                                ans && key === ans.secim && key !== q.answer,
                              );
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className="co-secenek co-sq-sec"
                                  data-sq-id={q.id}
                                  data-sq-sec={key}
                                  disabled={Boolean(ans)}
                                  data-dogru={isRight ? "" : undefined}
                                  data-yanlis={isWrong ? "" : undefined}
                                  onClick={() => onAnswerQuestion(q, key)}
                                >
                                  <span>
                                    <b>{key}</b> {text}
                                  </span>
                                  {isRight && <Check size={18} aria-hidden />}
                                  {isWrong && <X size={18} aria-hidden />}
                                </button>
                              );
                            })}
                          </div>
                          <div className="co-cikti" aria-live="polite">
                            {ans && (
                              <>
                                <p
                                  className="co-sonuc"
                                  data-dogru={ans.dogru ? "" : undefined}
                                  data-yanlis={!ans.dogru ? "" : undefined}
                                >
                                  {ans.dogru
                                    ? strings.correctAnswer
                                    : `${strings.wrongAnswerPrefix} ${q.answer}`}
                                </p>
                                {q.explanation && (
                                  <p className="co-dayanak">
                                    <b>{strings.explanationLabel}</b>
                                    {q.explanation}
                                  </p>
                                )}
                                {supportingParagraph && (
                                  <details className="co-ak-kitap">
                                    <summary>
                                      <ChevronDown size={16} aria-hidden />
                                      <span>{strings.bookParagraphLabel}</span>
                                    </summary>
                                    {/* book text carries Markdown (**bold**); mdHtml escapes raw HTML */}
                                    <div
                                      className="co-dayanak"
                                      dangerouslySetInnerHTML={{ __html: mdHtml(supportingParagraph) }}
                                    />
                                  </details>
                                )}
                                {relatedTopic && (
                                  <button
                                    type="button"
                                    className="co-dugme"
                                    data-git-konu={relatedTopic.no}
                                    onClick={() => jumpToTopicInUnit(relatedTopic.no)}
                                  >
                                    <ArrowRight size={16} aria-hidden />
                                    <span>
                                      {strings.goToTopic}:{" "}
                                      {relatedTopic.goster ?? relatedTopic.no}{" "}
                                      {relatedTopic.baslik}
                                    </span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        </Tabs.Panel>
      </Tabs.Root>

      <button
        type="button"
        className="co-cip co-basa-don"
        onClick={() => {
          const davranis = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
          window.scrollTo({ top: 0, behavior: davranis });
          topicsContainerRef.current?.scrollTo({ top: 0, behavior: davranis });
        }}
      >
        <ArrowUp size={15} aria-hidden />
        <span>{strings.backToTop}</span>
      </button>

      {/* Bottom Sheet Unit Selector: Base UI Drawer + Base UI Combobox + TanStack Virtual */}
      <Drawer.Root
        open={drawerOpen}
        onOpenChange={(open) => {
          setDrawerOpen(open);
          if (!open) setUnitQuery("");
        }}
        swipeDirection="down"
      >
        <Drawer.Portal>
          <Drawer.Backdrop className="katman-perde" />
          <Drawer.Viewport className="katman-konum" data-yer="orta">
            <Drawer.Popup
              className="katman-yuzey co-uniteler-cekmece"
              id="co-uniteler-cekmece"
            >
              <div className="katman-tutamac" aria-hidden />
              <div className="katman-baslik">
                <div className="katman-baslik-metin">
                  <Drawer.Title className="katman-ad">{strings.openUnits}</Drawer.Title>
                  <Drawer.Description className="katman-bilgi">
                    {units.length} {trLower(strings.unitPrefix)}
                  </Drawer.Description>
                </div>
                <Drawer.Close
                  id="co-uniteler-kapat"
                  aria-label={strings.close}
                  className="katman-kapat"
                >
                  <X size={20} aria-hidden />
                </Drawer.Close>
              </div>

              <div data-base-ui-swipe-ignore="y" className="katman-govde co-uniteler-govde">
                <Combobox.Root
                  items={comboboxItems}
                  value={activeUnitNo}
                  inputValue={unitQuery}
                  onInputValueChange={(val) => setUnitQuery(val)}
                  onValueChange={(val) => {
                    if (typeof val === "number") {
                      setDrawerOpen(false);
                      setUnitQuery("");
                      onSelectUnit(val, activeSection);
                    }
                  }}
                >
                  <Combobox.InputGroup className="co-unite-ara-grup">
                    <Search size={18} className="co-unite-ara-ikon" aria-hidden />
                    <Combobox.Input
                      id="co-unite-ara"
                      placeholder={strings.searchUnitsPlaceholder}
                      aria-label={strings.searchUnitsPlaceholder}
                      className="co-unite-ara-girdi"
                    />
                    {unitQuery && (
                      <Combobox.Clear
                        aria-label={strings.clearSearch}
                        className="co-unite-ara-temizle"
                        onClick={() => setUnitQuery("")}
                      >
                        <X size={16} aria-hidden />
                      </Combobox.Clear>
                    )}
                  </Combobox.InputGroup>
                </Combobox.Root>

                {filteredUnits.length === 0 ? (
                  <p className="co-bos">{strings.noUnitsFound}</p>
                ) : (
                  <div
                    ref={setUnitListParentEl}
                    className="co-uniteler-sanal"
                    role="listbox"
                    aria-label={strings.openUnits}
                  >
                    <div
                      style={
                        {
                          height: `${unitVirtualizer.getTotalSize()}px`,
                          position: "relative",
                        } as CSSProperties
                      }
                    >
                      {unitVirtualizer.getVirtualItems().map((vRow) => {
                        const u = filteredUnits[vRow.index];
                        if (!u) return null;
                        const prog = unitProgress[u.no] ?? {
                          solved: 0,
                          total: u.soruSayisi,
                          completed: false,
                        };
                        const pct =
                          prog.total > 0
                            ? Math.min(100, Math.round((prog.solved / prog.total) * 100))
                            : prog.completed
                              ? 100
                              : 0;
                        const isSelected = u.no === activeUnitNo;
                        return (
                          <div
                            key={u.no}
                            data-index={vRow.index}
                            ref={unitVirtualizer.measureElement}
                            style={
                              {
                                position: "absolute",
                                top: 0,
                                left: 0,
                                width: "100%",
                                transform: `translateY(${vRow.start}px)`,
                              } as CSSProperties
                            }
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              data-unite-sec={u.no}
                              data-tamamlandi={prog.completed ? "1" : undefined}
                              className="co-unite-sec-satir"
                              onClick={() => {
                                setDrawerOpen(false);
                                setUnitQuery("");
                                onSelectUnit(u.no, activeSection);
                              }}
                            >
                              <div className="co-unite-sec-ust">
                                <span className="co-unite-sec-ad">
                                  <span className="co-no">
                                    {strings.unitPrefix} {u.no}
                                  </span>{" "}
                                  <span>{u.baslik}</span>
                                </span>
                                <span className="co-unite-sec-sag">
                                  {prog.completed && (
                                    <span
                                      className="co-unite-tamam-rozet"
                                      title={strings.unitCompleted}
                                      aria-label={strings.unitCompleted}
                                    >
                                      <Check size={15} aria-hidden />
                                    </span>
                                  )}
                                  <span className="co-unite-sec-sayi">
                                    {prog.solved}/{prog.total}
                                  </span>
                                </span>
                              </div>
                              <span className="co-ilerleme" aria-hidden="true">
                                <i style={{ width: `${pct}%` }} />
                              </span>
                            </button>
                            {isSelected && unitData && unitData.konular.length > 1 && (
                              <div className="co-unite-alt-konular">
                                {unitData.konular.map((k) => (
                                  <button
                                    key={k.no}
                                    type="button"
                                    className="co-konu-kisa-cip"
                                    data-cekmece-konu={k.no}
                                    aria-current={activeTopicNo === k.no ? "true" : undefined}
                                    onClick={() => {
                                      setDrawerOpen(false);
                                      // after the drawer has closed and handed focus back
                                      window.setTimeout(() => jumpToTopicInUnit(k.no), 250);
                                    }}
                                  >
                                    <span className="co-no">{k.goster ?? k.no}</span>
                                    <span className="co-konu-kisa-ad">{k.baslik}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
