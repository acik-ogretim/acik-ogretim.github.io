import { Accordion } from "@base-ui/react/accordion";
import { Combobox } from "@base-ui/react/combobox";
import { Drawer } from "@base-ui/react/drawer";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDown,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Headphones,
  ListChecks,
  ListTree,
  MoveHorizontal,
  Play,
  Printer,
  Search,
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
import { anlatimHtml, dusunHtml, kitaptaParagraf, mdHtml } from "../lib/calisma-odasi/akis";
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
import { yildizKimligi } from "../lib/calisma-odasi/yildiz";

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
  onMediaSlotReady: (slot: HTMLElement | null) => void;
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

function TopicBlock({
  topic,
  topicIndex,
  totalTopics,
  medias,
  concepts,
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
  starredSet: ReadonlySet<string>;
  isCurrent: boolean;
  isReading: boolean;
  speechSupported: boolean;
  matchConceptIndices: (text: string) => number[];
}) {
  const strings = STUDY_ROOM_STRINGS;
  const bodyHtml = useMemo(() => {
    if (topic.anlatim) {
      return `<div class="co-ak-anlatim">${mdHtml(topic.anlatim)}</div>`;
    }
    const notes = anlatimHtml(topic);
    if (notes) {
      return `<div class="co-ak-anlatim">${notes}</div>`;
    }
    const paragraphs = topic.metin
      .split("\n")
      .filter((x) => x.trim())
      .map((x) => `<p>${x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
      .join("");
    return paragraphs ? `<div class="co-ak-anlatim co-ak-kitapmetni">${paragraphs}</div>` : "";
  }, [topic]);

  const [detailsReady, setDetailsReady] = useState(false);
  useEffect(() => {
    if (detailsReady) return;
    const id = window.setTimeout(() => setDetailsReady(true), 950 + topicIndex * 60);
    return () => window.clearTimeout(id);
  }, [detailsReady, topicIndex]);

  const notesHtml = useMemo(
    () => (detailsReady ? anlatimHtml(topic) : ""),
    [detailsReady, topic],
  );
  const thinkContent = useMemo(
    () => (detailsReady ? dusunHtml(topic).replace(/^<h4[^>]*>[^<]*<\/h4>/, "") : ""),
    [detailsReady, topic],
  );

  const { topicConcepts, properNames } = useMemo(() => {
    if (!detailsReady) return { topicConcepts: [], properNames: [] };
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
  }, [concepts, detailsReady, matchConceptIndices, topic]);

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
        {(mediaChips.length > 0 || (topic.anlatim && speechSupported)) && (
          <div className="co-ak-cipler">
            {mediaChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                className="co-cip"
                data-ak-medya={chip.id}
                data-no={topic.no}
              >
                {chip.tur === "ses" ? <Headphones size={14} aria-hidden /> : <Play size={14} aria-hidden />}
                <span>{chip.label}</span>
              </button>
            ))}
            {topic.anlatim && speechSupported && (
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
              data-lazy-src={topic.gorsel}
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
  openSections,
  activeSection,
  playingLineIndex,
  activeTopicNo,
  readingTopicNo,
  speechSupported,
  activeMedia,
  answers,
  starredSet,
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
  onMediaSlotReady,
}: StudyRoomUnitViewProps) {
  const strings = STUDY_ROOM_STRINGS;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unitQuery, setUnitQuery] = useState("");
  const [highlightedQuestionId, setHighlightedQuestionId] = useState<string | null>(null);
  const [renderedTopicLimit, setRenderedTopicLimit] = useState(1);

  useEffect(() => {
    setRenderedTopicLimit(1);
    const total = unitData?.konular.length ?? 0;
    if (total <= 1) return;
    const t1 = window.setTimeout(() => setRenderedTopicLimit(Math.min(total, 6)), 900);
    const t2 = window.setTimeout(() => setRenderedTopicLimit(total), 1600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [activeUnitNo, unitData]);

  const topicsContainerRef = useRef<HTMLDivElement | null>(null);
  const [transcriptParentEl, setTranscriptParentEl] = useState<HTMLDivElement | null>(null);
  const [questionsParentEl, setQuestionsParentEl] = useState<HTMLDivElement | null>(null);
  const [unitListParentEl, setUnitListParentEl] = useState<HTMLDivElement | null>(null);
  const [mediaSlotEl, setMediaSlotEl] = useState<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const units = manifest.uniteler;
  const currentUnitIndex = useMemo(
    () => Math.max(0, units.findIndex((u) => u.no === activeUnitNo)),
    [units, activeUnitNo],
  );
  const currentUnitMeta: CalismaManifestUnite | undefined = units[currentUnitIndex] ?? units[0];
  const prevUnit = currentUnitIndex > 0 ? units[currentUnitIndex - 1] : null;
  const nextUnit = currentUnitIndex < units.length - 1 ? units[currentUnitIndex + 1] : null;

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

  const transcriptVirtualizer = useVirtualizer({
    count: transcriptLines.length,
    getScrollElement: () => transcriptParentEl,
    estimateSize: () => 88,
    overscan: 10,
  });

  const questions: CalismaUniteSorusu[] = useMemo(
    () => unitData?.sorular ?? [],
    [unitData],
  );

  const questionsVirtualizer = useVirtualizer({
    count: questions.length,
    getScrollElement: () => questionsParentEl,
    estimateSize: () => 270,
    overscan: 5,
  });

  useImperativeHandle(
    handleRef,
    () => ({
      scrollToTranscriptLine: (index: number) => {
        if (index < 0 || index >= transcriptLines.length) return;
        transcriptVirtualizer.scrollToIndex(index, { align: "center" });
      },
      scrollToQuestion: (questionId: string) => {
        const idx = questions.findIndex((q) => q.id === questionId);
        if (idx < 0) return;
        setHighlightedQuestionId(questionId);
        questionsVirtualizer.scrollToIndex(idx, { align: "center" });
        window.setTimeout(() => {
          setHighlightedQuestionId((prev) => (prev === questionId ? null : prev));
        }, 2200);
      },
      setDrawerOpen: (open: boolean) => setDrawerOpen(open),
    }),
    [transcriptLines.length, transcriptVirtualizer, questions, questionsVirtualizer],
  );

  useEffect(() => {
    if (openSections.includes("dokum") && transcriptParentEl) {
      transcriptVirtualizer.measure();
    }
    if (openSections.includes("sorular") && questionsParentEl) {
      questionsVirtualizer.measure();
    }
  }, [openSections, transcriptParentEl, questionsParentEl, transcriptVirtualizer, questionsVirtualizer]);

  useEffect(() => {
    if (drawerOpen && unitListParentEl) {
      unitVirtualizer.measure();
    }
  }, [drawerOpen, unitListParentEl, unitVirtualizer]);

  useEffect(() => {
    onMediaSlotReady(mediaSlotEl);
  }, [onMediaSlotReady, mediaSlotEl, openSections, activeUnitNo]);

  useEffect(() => {
    if (topicsContainerRef.current && openSections.includes("anlatim") && unitData) {
      onTopicsRendered(topicsContainerRef.current);
    }
  }, [unitData, openSections, onTopicsRendered]);

  const virtualTranscriptItems = transcriptVirtualizer.getVirtualItems();
  useEffect(() => {
    if (transcriptParentEl && openSections.includes("dokum") && virtualTranscriptItems.length > 0) {
      onTranscriptRendered(transcriptParentEl);
    }
  }, [virtualTranscriptItems, transcriptParentEl, openSections, onTranscriptRendered, activeMedia]);

  const jumpToSection = (sectionId: UnitSectionId) => {
    const nextOpen = openSections.includes(sectionId)
      ? openSections
      : [...openSections, sectionId];
    onOpenSectionsChange(nextOpen, sectionId);
    window.requestAnimationFrame(() => {
      document.getElementById(`co-bolum-${sectionId}`)?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    });
  };

  const jumpToTopicInUnit = (topicNo: string) => {
    if (!openSections.includes("anlatim")) {
      onOpenSectionsChange([...openSections, "anlatim"], "anlatim");
    }
    setRenderedTopicLimit(unitData?.konular.length ?? 999);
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

  return (
    <div
      className="co-tek-unite"
      data-aktif-unite={activeUnitNo}
      data-aktif-bolum={activeSection}
      onTouchStart={(e) => {
        if (!swipeEnabled || e.touches.length !== 1) return;
        touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }}
      onTouchEnd={(e) => {
        if (!swipeEnabled || !touchStartRef.current || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
        const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
        touchStartRef.current = null;
        if (Math.abs(dx) >= 72 && Math.abs(dx) > Math.abs(dy) * 2.5) {
          if (dx < 0 && nextUnit) onSelectUnit(nextUnit.no, activeSection);
          else if (dx > 0 && prevUnit) onSelectUnit(prevUnit.no, activeSection);
        }
      }}
    >
      {/* Sticky Single-Unit Header */}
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

      {/* Short in-unit Table of Contents */}
      <nav className="co-unite-icindekiler" aria-label={strings.inUnitTocLabel}>
        <div className="co-unite-bolum-cipler">
          {UNIT_SECTION_IDS.map((secId) => {
            const isOpen = openSections.includes(secId);
            const count =
              secId === "anlatim"
                ? unitData?.konular.length ?? currentUnitMeta?.konular.length ?? 0
                : secId === "dokum"
                  ? transcriptLines.length
                  : questions.length || currentUnitMeta?.soruSayisi || 0;
            return (
              <button
                key={secId}
                type="button"
                className="co-cip co-bolum-cip"
                data-bolum-atla={secId}
                aria-pressed={isOpen}
                onClick={() => jumpToSection(secId)}
              >
                {secId === "anlatim" && <BookOpen size={14} aria-hidden />}
                {secId === "dokum" && <Play size={14} aria-hidden />}
                {secId === "sorular" && <ListChecks size={14} aria-hidden />}
                <span>{strings.sections[secId]}</span>
                <span className="co-cip-sayi">{count}</span>
              </button>
            );
          })}
          <button
            type="button"
            className="co-cip co-bolum-cip"
            data-ak-yazdir={activeUnitNo}
            aria-label={strings.printUnit}
            title={strings.printUnit}
          >
            <Printer size={14} aria-hidden />
          </button>
        </div>

        {unitData && unitData.konular.length > 1 && (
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
        )}
      </nav>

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

      {/* Three Collapsible Unit Sections via Base UI Accordion */}
      <Accordion.Root
        multiple
        value={openSections}
        onValueChange={(nextVal) => {
          const cast = (nextVal as UnitSectionId[]).filter((v) =>
            (UNIT_SECTION_IDS as readonly string[]).includes(v),
          );
          const added = cast.find((x) => !openSections.includes(x));
          onOpenSectionsChange(cast, added ?? cast[0] ?? activeSection);
        }}
        className="co-bolumler-akordeon"
      >
        {/* 1. Topic Explanations (Open by default) */}
        <Accordion.Item
          value="anlatim"
          id="co-bolum-anlatim"
          className="co-akordeon-oge"
        >
          <Accordion.Header className="co-akordeon-baslik">
            <Accordion.Trigger
              className="co-akordeon-tetik"
              data-bolum-tetik="anlatim"
            >
              <span className="co-akordeon-tetik-sol">
                <BookOpen size={18} aria-hidden />
                <span className="co-akordeon-ad">{strings.sections.anlatim}</span>
                <span className="co-akordeon-sayac">
                  {unitData?.konular.length ?? currentUnitMeta?.konular.length ?? 0}
                </span>
              </span>
              <ChevronDown size={18} className="co-akordeon-ok" aria-hidden />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="co-akordeon-panel" keepMounted>
            <div className="co-akordeon-ic co-cv-bolum" ref={topicsContainerRef} id="co-ak-liste">
              {loading && !unitData ? (
                <p className="co-bos">{strings.loadingUnit}</p>
              ) : !unitData || unitData.konular.length === 0 ? (
                <p className="co-bos">{strings.noTopicsInUnit}</p>
              ) : (
                unitData.konular.slice(0, renderedTopicLimit).map((k, idx) => (
                  <TopicBlock
                    key={k.no}
                    topic={k}
                    topicIndex={idx}
                    totalTopics={unitData.konular.length}
                    medias={unitData.medyalar}
                    concepts={unitData.kavramlar}
                    starredSet={starredSet}
                    isCurrent={activeTopicNo === k.no}
                    isReading={readingTopicNo === k.no}
                    speechSupported={speechSupported}
                    matchConceptIndices={matchConceptIndices}
                  />
                ))
              )}
            </div>
          </Accordion.Panel>
        </Accordion.Item>

        {/* 2. Video and Timed Transcript (Virtualized with TanStack Virtual) */}
        <Accordion.Item
          value="dokum"
          id="co-bolum-dokum"
          className="co-akordeon-oge"
        >
          <Accordion.Header className="co-akordeon-baslik">
            <Accordion.Trigger
              className="co-akordeon-tetik"
              data-bolum-tetik="dokum"
            >
              <span className="co-akordeon-tetik-sol">
                <Play size={18} aria-hidden />
                <span className="co-akordeon-ad">{strings.sections.dokum}</span>
                <span className="co-akordeon-sayac">{transcriptLines.length}</span>
              </span>
              <ChevronDown size={18} className="co-akordeon-ok" aria-hidden />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="co-akordeon-panel">
            <div className="co-akordeon-ic">
              <div id="co-medya-yuva" ref={setMediaSlotEl} className="co-medya-yuva" />
              {transcriptLines.length === 0 ? (
                <p className="co-bos">{strings.noTranscriptInUnit}</p>
              ) : (
                <div
                  ref={setTranscriptParentEl}
                  className="co-sanal-kap co-dokum-sanal"
                  data-testid="virtual-transcript"
                >
                  <ol
                    className="co-dokum"
                    id="co-dokum"
                    style={
                      {
                        height: `${transcriptVirtualizer.getTotalSize()}px`,
                        position: "relative",
                      } as CSSProperties
                    }
                  >
                    {virtualTranscriptItems.map((virtualRow) => {
                      const s = transcriptLines[virtualRow.index];
                      if (!s) return null;
                      const prevLine =
                        virtualRow.index > 0 ? transcriptLines[virtualRow.index - 1] : null;
                      const showTopicHeader = Boolean(
                        s.konu && (!prevLine || prevLine.konu !== s.konu),
                      );
                      const topicObj = s.konu ? topicMap.get(s.konu) : undefined;
                      const isPlaying = s.i === playingLineIndex;
                      return (
                        <li
                          key={s.i}
                          data-index={virtualRow.index}
                          ref={transcriptVirtualizer.measureElement}
                          className="co-dokum-sanal-satir"
                          style={
                            {
                              position: "absolute",
                              top: 0,
                              left: 0,
                              width: "100%",
                              transform: `translateY(${virtualRow.start}px)`,
                            } as CSSProperties
                          }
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
                              >
                                {s.m}
                              </span>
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
          </Accordion.Panel>
        </Accordion.Item>

        {/* 3. Questions (Virtualized with TanStack Virtual) */}
        <Accordion.Item
          value="sorular"
          id="co-bolum-sorular"
          className="co-akordeon-oge"
        >
          <Accordion.Header className="co-akordeon-baslik">
            <Accordion.Trigger
              className="co-akordeon-tetik"
              data-bolum-tetik="sorular"
            >
              <span className="co-akordeon-tetik-sol">
                <ListChecks size={18} aria-hidden />
                <span className="co-akordeon-ad">{strings.sections.sorular}</span>
                <span className="co-akordeon-sayac">
                  {solvedInUnit}/{questions.length || currentUnitMeta?.soruSayisi || 0}
                </span>
              </span>
              <ChevronDown size={18} className="co-akordeon-ok" aria-hidden />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="co-akordeon-panel">
            <div className="co-akordeon-ic" id="co-p-sinav">
              {questions.length === 0 ? (
                <p className="co-bos">{strings.noQuestionsInUnit}</p>
              ) : (
                <>
                  <p className="co-sq-ozet" id="co-sq-ozet">
                    {solvedInUnit} / {questions.length} {strings.solvedSummary}
                    {solvedInUnit > 0 ? `, ${correctInUnit} ${strings.correctCountSuffix}` : ""}
                  </p>
                  <div
                    ref={setQuestionsParentEl}
                    className="co-sanal-kap co-sorular-sanal"
                    data-testid="virtual-questions"
                  >
                    <div
                      className="co-sq-liste"
                      id="co-sorular-liste"
                      style={
                        {
                          height: `${questionsVirtualizer.getTotalSize()}px`,
                          position: "relative",
                        } as CSSProperties
                      }
                    >
                      {questionsVirtualizer.getVirtualItems().map((virtualRow) => {
                        const q = questions[virtualRow.index];
                        if (!q) return null;
                        const ans = answers[q.id];
                        const relatedTopic = findNearestTopic(q.konu, unitData?.konular ?? []);
                        const supportingParagraph =
                          ans && relatedTopic ? kitaptaParagraf(relatedTopic.metin, q) : null;
                        return (
                          <div
                            key={q.id}
                            data-index={virtualRow.index}
                            ref={questionsVirtualizer.measureElement}
                            className="co-sq-sanal-satir"
                            style={
                              {
                                position: "absolute",
                                top: 0,
                                left: 0,
                                width: "100%",
                                transform: `translateY(${virtualRow.start}px)`,
                              } as CSSProperties
                            }
                          >
                            <article
                              className="co-sq"
                              data-sq={q.id}
                              data-cevaplandi={ans ? "1" : undefined}
                              data-vurgula={highlightedQuestionId === q.id ? "" : undefined}
                            >
                              <div className="co-sq-ust">
                                <span className="co-no">{virtualRow.index + 1}</span>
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
                                        <p className="co-dayanak">{supportingParagraph}</p>
                                      </details>
                                    )}
                                    {relatedTopic && (
                                      <button
                                        type="button"
                                        className="co-dugme"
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
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion.Root>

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
