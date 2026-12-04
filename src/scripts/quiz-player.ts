import { sesSec } from "../lib/ses-sec";
import type { OptionKey, PlayerQuestion, PlayerUI, QuizSettings, Source } from "../lib/types";
import { VARSAYILAN_SUZGEC, suz, suzgecEtkin, suzgecYaz, toplamUniteOku } from "../lib/suzgec";
import { renderEmptyState } from "../lib/empty-state";
import { KIP_OLAYI, KONUM_ISTE_OLAYI, OYNATICI_DURUM_OLAYI, SORU_KONUMU_OLAYI, hizMetni, type OynaticiDurum, type SoruKonumu } from "../lib/ders-olaylari";
import { CalismaBaglantisi, kartiOdakla, okunanSoru } from "./calisma-baglanti";
import { depoOku, depoYaz } from "../lib/calisma-durumu";
import { sakla } from "../lib/ozgun-aciklama";
import { iptalSonra, konus, mobilSes } from "../lib/ses-bekle";
import { pageChannel } from "../lib/speech-channel";
import { iz } from "../lib/hata-ayiklama";

// Player bar icons for the solve-mode button (Lucide play and pause, filled look through currentColor)
const PLAY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M6 4.5v15l13-7.5z"></path></svg>';
const PAUSE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1"></rect><rect x="14" y="4.5" width="4" height="15" rx="1"></rect></svg>';

/** Phone and tablet speech engines drop a speak() issued right after cancel() and stop on pause(). */

export class QuizPlayer {
  questions: PlayerQuestion[];
  currentIndex: number;
  isPlaying: boolean;
  rate: number;
  synth: SpeechSynthesis;
  utterance: SpeechSynthesisUtterance | null;
  ui: PlayerUI;
  isInteractive: boolean;
  corrects: number;
  wrongs: number;
  answeredQuestions: Set<string>;
  settings: QuizSettings;
  progress: Record<string, boolean[]>; // questionId -> list of results (true=correct, false=incorrect)
  originalQuestions: PlayerQuestion[];
  courseSlug: string;
  speechQueue: string[] = [];
  isSpeakingQueue: boolean = false;
  okunan: 'soru' | 'aciklama' | null = null;
  currentSessionId: number = 0;
  speechTimeout: any = null;
  interruptRetries = 0;
  silentAudio: HTMLAudioElement;
  /** Stored answers, position and order (src/scripts/calisma-baglanti.ts). */
  calisma!: CalismaBaglantisi;

  constructor() {
    this.questions = [];
    this.questions = [];
    this.originalQuestions = [];
    this.speechQueue = [];
    this.currentIndex = -1;
    this.isPlaying = false;
    this.isInteractive = false;
    this.corrects = 0;
    // Generate slug using University and Course ID only (skipping department)
    // Common courses are shared across departments within the same university.
    // URL: /anadolu/isletme/genel-muhasebe -> anadolu-genel-muhasebe
    const pathParts = window.location.pathname.split('/').filter(p => p);
    this.courseSlug = pathParts.length >= 3
      ? `${pathParts[0]}-${pathParts[pathParts.length - 1]}`
      : (pathParts.join('-') || 'default-course');

    this.wrongs = 0;
    this.answeredQuestions = new Set();

    this.settings = this.loadSettings();
    this.progress = this.loadProgress();
    this.rate = this.settings.playbackRate;
    this.synth = window.speechSynthesis;
    this.utterance = null;

    // Initialize silent audio for iOS background playback
    // Using a valid 10s silent WAV file to prevent tight-loop CPU issues
    // Using explicit path, Astro will resolve this if in public or handled via import
    this.silentAudio = new Audio("/silent.wav");
    this.silentAudio.loop = true;
    this.silentAudio.volume = 0.01; // Audible but quiet

    this.ui = {
      bar: document.getElementById('quiz-player-bar'),
      playBtn: document.getElementById('btn-play'),
      prevBtn: document.getElementById('btn-prev'),
      nextBtn: document.getElementById('btn-next'),
      speedBtn: document.getElementById('btn-speed'),
      statusText: document.getElementById('player-status-text'),
      iconPlay: document.getElementById('icon-play'),
      iconPause: document.getElementById('icon-pause'),
      progressBar: document.getElementById('player-progress'),
      captionText: document.getElementById('player-caption-text'),
      btnToggleAnswers: document.getElementById('btn-toggle-answers'),
      btnToggleExplanations: document.getElementById('btn-toggle-explanations'),
      btnToggleOptions: document.getElementById('btn-toggle-options'),
      btnToggleInteractive: document.getElementById('btn-toggle-interactive'),
      statsContainer: document.getElementById('stats-container'),
      correctCount: document.getElementById('correct-count'),
      wrongCount: document.getElementById('wrong-count'),
      btnOpenSettings: document.getElementById('btn-open-settings'),
      settingsDrawer: document.getElementById('settings-drawer') || document.getElementById('global-settings-modal'),
      successRate: document.getElementById('success-rate'),
      repeatBtn: document.getElementById('btn-repeat'),
      readQuestionBtn: document.getElementById('btn-read-question'),
      readExplanationBtn: document.getElementById('btn-read-explanation'),
      questionCount: document.getElementById('question-count'),
      btnToggleReader: document.getElementById('btn-toggle-reader'),
      btnStopSpeech: document.getElementById('btn-stop-speech'),
      btnTestVoiceSettings: document.getElementById('btn-test-voice-settings')
    };

    // iOS AudioSession handling (experimental/polyfill support)
    if ('audioSession' in navigator) {
      try {
        (navigator as any).audioSession.type = 'playback';
      } catch (e) {
        console.warn('[QuizPlayer] AudioSession API not supported:', e);
      }
    }

    this.init();
    this.updateReaderUI();
  }

  enableBackgroundAudio(): void {
    if (this.silentAudio.paused) {
      this.silentAudio.play().catch(e => console.warn("[QuizPlayer] Background audio blocked:", e));
    }

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Soru ${(this.currentIndex + 1)}`,
        artist: 'Açık Öğretim Portal',
        album: 'Ders Çalışma Modu',
        artwork: [
          { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }
        ]
      });

      navigator.mediaSession.setActionHandler('play', () => { if (!this.isPlaying) this.play(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (this.isPlaying) this.pause(); });
      navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
      navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
      navigator.mediaSession.setActionHandler('seekbackward', () => this.prev());
      navigator.mediaSession.setActionHandler('seekforward', () => this.next());
    }
  }

  disableBackgroundAudio(): void {
    if (!this.silentAudio.paused) {
      this.silentAudio.pause();
    }
  }

  loadSettings(): QuizSettings {
    const saved = depoOku('quiz-settings');
    const defaultSettings: QuizSettings = {
      // Removed shuffleQuestions
      filterUnite: 'all',
      filterSource: 'all',
      filterExam: 'all',
      filterIncorrect: false,
      filterUnanswered: false,
      showAnswers: true,
      showExplanations: true,
      hideIncorrectOptions: false,
      playbackRate: 1.2,
      readerMode: false,
      voiceURI: '',
      autoAdvance: true
    };
    let loaded = defaultSettings;
    try {
      if (saved) loaded = { ...defaultSettings, ...JSON.parse(saved) };
    } catch {
      // Broken settings record: defaults
    }

    return loaded;
  }

  saveSettings(): void {
    depoYaz('quiz-settings', JSON.stringify(this.settings));
  }

  loadProgress(): Record<string, boolean[]> {
    try {
      const saved = JSON.parse(depoOku(`quiz-progress-${this.courseSlug}`) ?? '{}') as unknown;
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as Record<string, boolean[]>) : {};
    } catch {
      return {};
    }
  }

  saveProgress(): void {
    // Full or blocked storage: solving goes on for this visit
    depoYaz(`quiz-progress-${this.courseSlug}`, JSON.stringify(this.progress));
  }

  init(): void {
    // Load AI explanations override store
    const aiStoreKey = `quiz-ai-explanations-${this.courseSlug}`;
    let aiStore: Record<string, string> = {};
    try {
      aiStore = JSON.parse(depoOku(aiStoreKey) || '{}');
    } catch {
      aiStore = {};
    }

    // Select using class instead of ID valid pattern dependency
    const questionEls = document.querySelectorAll('.question-card');
    questionEls.forEach((el) => {
      // Use data-id which contains the stable DB ID, fallback to DOM ID if needed
      const id = (el as HTMLElement).dataset.id || el.id;
      // The question text is in a <p> tag that is a sibling of the header and before the <ul> options
      const textEl = el.querySelector('.question-text') || el.querySelector('.prose p:first-child') || el.querySelector('.prose p');
      // Use innerHTML instead of innerText to preserve <ol>/<ul> tags for cleanText's new DOM parsing
      const text = textEl ? (textEl as HTMLElement).innerHTML : '';

      const correctOption = el.querySelector('.correct-option');
      const correctKeyText = (correctOption?.querySelector('.option-key') as HTMLElement)?.innerText;
      const rawKey = correctKeyText ? correctKeyText.replace('.', '').trim() : '';
      const normalizeKey = (k: string): OptionKey => {
        const up = k.toUpperCase();
        switch (up) {
          case '':
          case 'A':
          case 'B':
          case 'C':
          case 'D':
          case 'E':
            return up as OptionKey;
          default:
            return '' as OptionKey;
        }
      };
      const correctKey = normalizeKey(rawKey);
      const correctAnswerText = (correctOption?.querySelector('.option-text') as HTMLElement)?.innerText || '';

      const expDiv = el.querySelector('.explanation-box') as HTMLElement;
      let explanation = '';
      if (expDiv) {
        // Check for AI Override in loaded store
        // We use the question's stable ID to look up in the store.
        if (aiStore[id]) {
          const savedAI = aiStore[id];
          //console.log(`[QuizPlayer] Loaded AI override for ${id}`);

          // If we are in the main document context (not just logical player), update the DOM
          // Note: QuizPlayer logic runs on the page where these elements exist.
          // But we need to find the specific content element for this question.
          // Since `el` is the question-card, we can find the explanation content inside it.
          const contentEl = el.querySelector('.explanation-content');

          if (contentEl) {
            sakla(contentEl);
            contentEl.innerHTML = savedAI;
          }
          explanation = savedAI; // Use AI content for player state (TTS)
        }

        if (!explanation) {
          const contentSpan = (expDiv.querySelector('span[set\\:html]') || expDiv.querySelector('span')) as HTMLElement;
          explanation = contentSpan ? contentSpan.innerText : expDiv.innerText.replace(/^\s*açıklama:?/i, '').trim();
        } else {
          // If explanation was set by AI above, we might want to strip HTML for clean text usage if needed elsewhere,
          // but PlayerQuestion.explanation usually keeps the raw text/html for display?
          // Actually looking at original logic, it takes .innerText.
          // If we want TTS to read it nicely, we might need a clean text version.
          // But existing code takes innerText.
          // Let's create a temp div to get clean innerText from the HTML if we loaded AI content.
          const temp = document.createElement('div');
          temp.innerHTML = explanation;
          explanation = temp.innerText;
        }
      }

      const unitText = el.getAttribute('data-unit') || '0';
      const unitNumber = parseInt(unitText);

      // Get options
      const options: { key: OptionKey; text: string }[] = [];
      el.querySelectorAll('.option-item').forEach(optNode => {
        const key = (optNode.querySelector('.option-key') as HTMLElement)?.innerText || '';
        const optText = (optNode.querySelector('.option-text') as HTMLElement)?.innerText || '';
        options.push({ key: normalizeKey(key.trim()), text: optText.trim() });
      });

      const q: PlayerQuestion = {
        id,
        text,
        correctKey,
        correctAnswerText,
        explanation,
        unitNumber,
        source: (el.getAttribute('data-source') || 'soru-bankasi') as Source,
        sinavlar: (el.getAttribute('data-sinav') || '').split(';').filter(Boolean),
        el: el as HTMLElement,
        options
      };

      this.originalQuestions.push(q);
    });

    this.questions = [...this.originalQuestions];
    // Persistent question keys, stored answers and order; moves records written with DOM ids
    this.calisma = new CalismaBaglantisi(this);

    // Bind UI Events
    if (this.ui.speedBtn) {
      this.ui.speedBtn.innerText = hizMetni(this.rate);
      this.ui.speedBtn.onclick = () => this.toggleSpeed();
    }
    if (this.ui.playBtn) this.ui.playBtn.onclick = () => this.togglePlay();
    if (this.ui.prevBtn) this.ui.prevBtn.onclick = () => this.prev();
    if (this.ui.nextBtn) this.ui.nextBtn.onclick = () => this.next();
    // this.ui.speedBtn listener handled above
    if (this.ui.btnToggleAnswers) this.ui.btnToggleAnswers.onclick = () => this.toggleAnswers();
    if (this.ui.btnToggleExplanations) this.ui.btnToggleExplanations.onclick = () => this.toggleExplanations();
    if (this.ui.btnToggleOptions) this.ui.btnToggleOptions.onclick = () => this.toggleOptions();
    if (this.ui.btnToggleInteractive) this.ui.btnToggleInteractive.onclick = () => this.toggleInteractive();
    if (this.ui.btnOpenSettings) this.ui.btnOpenSettings.onclick = () => this.toggleSettings();
    if (this.ui.settingsDrawer) {
      // Scrim taps are handled by src/lib/katman.ts (native <dialog>); Match ID in Layout.astro
      const applyBtn = document.getElementById('btn-apply-filters') || document.getElementById('btn-apply-settings');
      if (applyBtn) applyBtn.onclick = () => this.toggleSettings();

      const closeBtn = document.getElementById('btn-close-settings');
      if (closeBtn) closeBtn.onclick = () => this.toggleSettings();
    }
    if (this.ui.repeatBtn) this.ui.repeatBtn.onclick = () => this.repeat();
    if (this.ui.readQuestionBtn) this.ui.readQuestionBtn.onclick = () => this.speakCurrent();
    if (this.ui.readExplanationBtn) this.ui.readExplanationBtn.onclick = () => this.speakExplanation();
    if (this.ui.btnToggleReader) this.ui.btnToggleReader.onclick = () => this.toggleReader();
    if (this.ui.btnStopSpeech) this.ui.btnStopSpeech.onclick = () => this.stopSpeech();

    // Stop speech when leaving the page
    // Stop speech when leaving the page
    const stopSpeech = () => this.stopSpeech();
    window.addEventListener('beforeunload', stopSpeech);

    // Ensure voices are loaded
    this.populateVoices();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this.populateVoices();
    }
    //window.addEventListener('pagehide', stopSpeech);

    this.setupOptionListeners();
    this.setupSettingsListeners();
    window.addEventListener(KONUM_ISTE_OLAYI, () => {
      this.updateStatusText();
      window.dispatchEvent(new CustomEvent<{ cozme: boolean }>(KIP_OLAYI, { detail: { cozme: this.isInteractive } }));
    });
    // "Seslendir" button in each explanation header reads that question's explanation
    document.addEventListener('click', (e) => {
      const btn = (e.target as Element | null)?.closest('[data-seslendir]');
      const card = btn?.closest<HTMLElement>('.question-card');
      if (!card) return;
      const index = this.questions.findIndex((x) => x.el === card);
      if (index === -1) return;
      this.currentIndex = index;
      this.updateStatusText();
      this.speakExplanation();
    });
    this.setupScrollObserver(); // Initialize scroll observer

    this.applyFilters();
    this.show();
    // Draws stored answers, restores mode and position on reload or a resume link
    this.calisma.baslat();
  }

  isProgrammaticScroll: boolean = false;

  setupScrollObserver(): void {
    const observer = new IntersectionObserver((entries) => {
      // If we are scrolling programmatically, do not update active index locally
      if (this.isProgrammaticScroll) return;

      if (entries.some(entry => entry.isIntersecting)) {
        // The card on the reading line, not the first entry of the batch (calisma-baglanti.ts okunanSoru)
        const index = okunanSoru(this.questions);
        if (index !== -1 && index !== this.currentIndex && !this.isPlaying && !this.synth.speaking) {
          this.currentIndex = index;
          this.updateStatusText();

          if ('mediaSession' in navigator && !this.silentAudio.paused) {
            navigator.mediaSession.metadata = new MediaMetadata({
              title: `Soru ${(this.currentIndex + 1)}`,
              artist: 'Açık Öğretim Portal',
              album: 'Ders Çalışma Modu',
              artwork: [
                { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
                { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }
              ]
            });
          }
        }
      }
    }, {
      root: null,
      // Trigger when element is in the top part of the screen (15% from top to 50% from top)
      // negative margins cut off the view area.
      // -15% top means we ignore top 15% (header area).
      // -50% bottom means we ignore bottom 50%.
      // So we look at the band from 15% to 50% down.
      rootMargin: '-15% 0px -50% 0px',
      threshold: 0
    });

    this.originalQuestions.forEach(q => {
      if (q.el) observer.observe(q.el);
    });
  }


  applyFilters(): void {
    // Chosen order first ("Sırala"), so the filtered list follows it
    this.calisma?.sirala();
    // Shared with the "Süzgeç" sheet so its preview count always matches the list
    const filtered = suz(this.originalQuestions, this.settings, this.progress, toplamUniteOku());

    this.questions = filtered;
    this.currentIndex = this.questions.length > 0 ? 0 : -1;

    // Update visibility in DOM
    this.originalQuestions.forEach(q => {
      if (q.el) q.el.style.display = 'none';
    });
    this.questions.forEach(q => {
      if (q.el) q.el.style.display = 'block';
    });

    // Hide empty unit headers
    const visibleUnits = new Set(this.questions.map(q => q.unitNumber));
    document.querySelectorAll('.unit-separator').forEach(el => {
      const unit = parseInt((el as HTMLElement).dataset.unit || '0');
      (el as HTMLElement).style.display = visibleUnits.has(unit) ? 'block' : 'none';
    });
    // Unit shortcut chips: hide units the filters leave empty
    document.querySelectorAll<HTMLElement>('.btn-unit-nav[data-unit]').forEach(el => {
      el.style.display = visibleUnits.has(parseInt(el.dataset.unit || '0')) ? '' : 'none';
    });
    this.updateCountText();
    this.renderEmpty();
    // Other widgets (top bar unit selector) listen for the visible units
    window.dispatchEvent(new CustomEvent('sorular:filtre', {
      detail: { units: [...visibleUnits].sort((a, b) => a - b), count: this.questions.length, total: this.originalQuestions.length },
    }));

    // Update body classes for view settings
    document.body.classList.toggle('hide-answers', !this.settings.showAnswers);
    document.body.classList.toggle('hide-explanations', !this.settings.showExplanations);
    document.body.classList.toggle('hide-options', this.settings.hideIncorrectOptions);

    this.updateStatusText();
    this.updateStats();
  }

  setupSettingsListeners(): void {
    const bindToggle = (id: string, setting: keyof QuizSettings) => {
      const el = document.getElementById(id) as HTMLInputElement;
      if (el) {
        el.checked = this.settings[setting] as boolean;
        el.onchange = (e) => {
          (this.settings as any)[setting] = (e.target as HTMLInputElement).checked;
          this.saveSettings();
          this.applyFilters();
        };
      }
    };

    // bindToggle('setting-shuffle', 'shuffleQuestions'); // Removed
    bindToggle('setting-incorrect', 'filterIncorrect');
    bindToggle('setting-unanswered', 'filterUnanswered');
    bindToggle('setting-show-answers', 'showAnswers');
    bindToggle('setting-show-explanations', 'showExplanations');
    bindToggle('setting-hide-incorrect-options', 'hideIncorrectOptions');
    bindToggle('setting-auto-advance', 'autoAdvance');

    const unitSelect = document.getElementById('setting-unit') as HTMLSelectElement;
    if (unitSelect) {
      const uniqueUnits = [...new Set(this.originalQuestions.map(q => q.unitNumber))].sort((a, b) => a - b);

      // Update First/Second Half texts dynamically
      const validUnits = uniqueUnits.filter(u => u > 0);
      const maxUnit = validUnits.length > 0 ? Math.max(...validUnits) : 0;
      const mid = Math.ceil(maxUnit / 2);

      // Check for Option 1 (First Half) and Option 2 (Second Half)
      if (unitSelect.options.length >= 3) {
        if (unitSelect.options[1].value === 'first_half') {
          unitSelect.options[1].text = `İlk Yarı (1-${mid})`;
        }
        if (unitSelect.options[2].value === 'second_half') {
          unitSelect.options[2].text = `İkinci Yarı (${mid + 1}-${maxUnit})`;
        }
      }

      if (uniqueUnits.length > 0) {
        // Keep only 'all', 'first_half', 'second_half'
        while (unitSelect.options.length > 3) unitSelect.remove(3);
        uniqueUnits.forEach(u => {
          if (u > 0) {
            const opt = document.createElement('option');
            opt.value = u.toString();
            opt.text = `Ünite ${u}`;
            unitSelect.add(opt);
          }
        });
      }

      // Check if saved filter is valid for this specific course content
      const validValues = Array.from(unitSelect.options).map(o => o.value);
      if (!validValues.includes(this.settings.filterUnite)) {
        // If saved unit (e.g. "14") doesn't exist in this course, reset to all
        this.settings.filterUnite = 'all';
        this.saveSettings();
      }

      unitSelect.value = this.settings.filterUnite;
      unitSelect.onchange = (e) => {
        this.settings.filterUnite = (e.target as HTMLSelectElement).value;
        this.saveSettings();
        this.applyFilters();
      };
    }

    const examSelect = document.getElementById('setting-exam') as HTMLSelectElement;
    if (examSelect) {
      const EXAM_LABEL: Record<string, string> = {
        vize: 'Vize', final: 'Final', butunleme: 'Bütünleme', 'tek-ders': 'Tek Ders',
        'yaz-okulu': 'Yaz Okulu', 'uc-ders': 'Üç Ders', mezuniyet: 'Mezuniyet', genel: '',
      };
      const counts = new Map<string, number>();
      this.originalQuestions.forEach(q => q.sinavlar.forEach(s => counts.set(s, (counts.get(s) || 0) + 1)));
      const exams = [...counts.keys()].sort((a, b) => b.localeCompare(a, 'tr'));
      examSelect.length = 1;
      exams.forEach(s => {
        const [year, type] = s.split(' ');
        const opt = document.createElement('option');
        opt.value = s;
        opt.textContent = `${year || 'Yılı bilinmeyen'} ${EXAM_LABEL[type] ?? type} (${counts.get(s)})`.trim();
        examSelect.appendChild(opt);
      });
      (examSelect.parentElement as HTMLElement).hidden = exams.length === 0;
      if (!exams.includes(this.settings.filterExam)) this.settings.filterExam = 'all';
      examSelect.value = this.settings.filterExam;
      examSelect.onchange = (e) => {
        this.settings.filterExam = (e.target as HTMLSelectElement).value;
        this.saveSettings();
        this.applyFilters();
      };
    }

    const sourceSelect = document.getElementById('setting-source') as HTMLSelectElement;
    if (sourceSelect) {
      const hasExam = this.originalQuestions.some(q => q.source === 'cikmis-soru');
      // a course without exam questions has nothing to split, so the choice is hidden and reset
      (sourceSelect.parentElement as HTMLElement).hidden = !hasExam;
      if (!hasExam && this.settings.filterSource !== 'all') {
        this.settings.filterSource = 'all';
        this.saveSettings();
      }
      sourceSelect.value = this.settings.filterSource;
      sourceSelect.onchange = (e) => {
        this.settings.filterSource = (e.target as HTMLSelectElement).value as QuizSettings['filterSource'];
        this.saveSettings();
        this.applyFilters();
      };
    }

    const voiceSelect = document.getElementById('setting-voice') as HTMLSelectElement;
    if (voiceSelect) {
      voiceSelect.value = this.settings.voiceURI;
      voiceSelect.onchange = (e) => {
        this.settings.voiceURI = (e.target as HTMLSelectElement).value;
        this.saveSettings();
      };
    }

    const rateSelect = document.getElementById('setting-playback-rate') as HTMLSelectElement;
    if (rateSelect) {
      rateSelect.value = this.settings.playbackRate.toFixed(1);
      rateSelect.onchange = (e) => {
        const val = parseFloat((e.target as HTMLSelectElement).value);
        this.settings.playbackRate = val;
        this.rate = val;
        if (this.ui.speedBtn) this.ui.speedBtn.innerText = hizMetni(val);
        this.saveSettings();
        this.durumYay();
      };
    }
  }

  toggleSpeed(): void {
    const rates = [0.8, 1.0, 1.2, 1.5, 2.0, 2.5];

    // Find closest current rate to handle slight floating point diffs or custom values
    let currentIdx = rates.findIndex(r => Math.abs(r - this.rate) < 0.05);
    if (currentIdx === -1) currentIdx = 1; // default to 1.0 position

    this.rate = rates[(currentIdx + 1) % rates.length];

    if (this.ui.speedBtn) this.ui.speedBtn.innerText = hizMetni(this.rate);
    this.settings.playbackRate = this.rate;

    const rateSelect = document.getElementById('setting-playback-rate') as HTMLSelectElement;
    if (rateSelect) {
      // Use toFixed(1) to match "1.0", "2.0" option values
      rateSelect.value = this.rate.toFixed(1);
    }

    this.saveSettings();
    this.durumYay();
  }

  populateVoices(): void {
    const voiceSelect = document.getElementById('setting-voice') as HTMLSelectElement;
    if (!voiceSelect) return;

    const voices = this.synth.getVoices();
    iz('[QuizPlayer] populateVoices: Found voices:', voices.length);

    // Same list as the layout's settings panel: Turkish voices, then multilingual ones (Edge "...Multilingual" voices
    // read Turkish too). This used to rebuild the select with Turkish voices only and wiped the multilingual group.
    const trVoices = voices.filter(v => v.lang.toLowerCase().replace('_', '-').includes('tr-tr'));
    const multiVoices = voices.filter(v => /multilingual/i.test(v.name) && !trVoices.includes(v));
    voiceSelect.innerHTML = '<option value="">Cihazın varsayılan sesi</option>';
    const addGroup = (label: string, list: SpeechSynthesisVoice[]) => {
      if (!list.length) return;
      const group = document.createElement('optgroup');
      group.label = label;
      for (const voice of list) {
        const opt = document.createElement('option');
        opt.value = voice.voiceURI;
        opt.text = `${voice.name} (${voice.lang})`;
        if (voice.voiceURI === this.settings.voiceURI) opt.selected = true;
        group.appendChild(opt);
      }
      voiceSelect.appendChild(group);
    };
    addGroup('Türkçe', trVoices);
    addGroup('Çok dilli', multiVoices);
    if (!trVoices.length && !multiVoices.length) addGroup('Tüm sesler', voices);
  }

  public syncSettings(): void {
    try {
      const saved = depoOku('quiz-settings');
      if (saved) this.settings = { ...this.settings, ...JSON.parse(saved) };
    } catch {
      // Broken settings record: keep the current ones
    }

    // Update UI based on new settings
    this.applyFilters();

    document.body.classList.toggle('hide-answers', !this.settings.showAnswers);
    document.body.classList.toggle('hide-explanations', !this.settings.showExplanations);
    document.body.classList.toggle('hide-options', this.settings.hideIncorrectOptions);

    this.updateStatusText();
    this.updateReaderUI();
  }

  toggleSettings(): void {
    if ((window as any).closeGlobalSettings && this.ui.settingsDrawer instanceof HTMLDialogElement && this.ui.settingsDrawer.open) {
      (window as any).closeGlobalSettings();
    } else if ((window as any).openQuizSettings) {
      (window as any).openQuizSettings();
    }
  }

  togglePlay(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.show();
      this.play();
    }
  }

  toggleAnswers(): void {
    this.settings.showAnswers = !this.settings.showAnswers;
    document.body.classList.toggle('hide-answers', !this.settings.showAnswers);
    this.saveSettings();
    if (this.ui.btnToggleAnswers) {
      this.ui.btnToggleAnswers.classList.toggle('text-accent-ink', this.settings.showAnswers);
      this.ui.btnToggleAnswers.classList.toggle('bg-accent-soft', this.settings.showAnswers);
    }
  }

  toggleExplanations(): void {
    this.settings.showExplanations = !this.settings.showExplanations;
    document.body.classList.toggle('hide-explanations', !this.settings.showExplanations);
    this.saveSettings();
    if (this.ui.btnToggleExplanations) {
      this.ui.btnToggleExplanations.classList.toggle('text-accent-ink', this.settings.showExplanations);
      this.ui.btnToggleExplanations.classList.toggle('bg-accent-soft', this.settings.showExplanations);
    }
  }

  toggleOptions(): void {
    this.settings.hideIncorrectOptions = !this.settings.hideIncorrectOptions;
    document.body.classList.toggle('hide-options', this.settings.hideIncorrectOptions);
    this.saveSettings();
    if (this.ui.btnToggleOptions) {
      this.ui.btnToggleOptions.classList.toggle('text-accent-ink', this.settings.hideIncorrectOptions);
      this.ui.btnToggleOptions.classList.toggle('bg-accent-soft', this.settings.hideIncorrectOptions);
    }
  }

  toggleInteractive(): void {
    this.isInteractive = !this.isInteractive;
    window.dispatchEvent(new CustomEvent<{ cozme: boolean }>(KIP_OLAYI, { detail: { cozme: this.isInteractive } }));

    if (this.isInteractive) {
      document.body.classList.add('hide-answers');
      document.body.classList.add('hide-explanations');
      // Interactive mode requires seeing all options to make a choice
      document.body.classList.remove('hide-options');
      document.body.classList.add('is-interactive-mode');

      if (this.ui.btnToggleInteractive) {
        const btnText = this.ui.btnToggleInteractive.querySelector('.btn-text');
        const btnIcon = this.ui.btnToggleInteractive.querySelector('.btn-icon');
        // Playing: the same accent button shows pause (the separate stop-speech button keeps the square)
        if (btnText) btnText.textContent = 'Bitir';
        if (btnIcon) btnIcon.innerHTML = PAUSE_SVG;
        this.ui.btnToggleInteractive.setAttribute('aria-pressed', 'true');
        this.ui.btnToggleInteractive.setAttribute('aria-label', 'Çözme kipini bitir');
        this.ui.btnToggleInteractive.title = 'Çözme kipini bitir';
      }

      if (this.ui.statsContainer) {
        this.ui.statsContainer.classList.remove('hidden');
        this.ui.statsContainer.classList.add('flex');
      }

      // Answers given earlier stay (cleared only from the menu); solving goes on at the current question
      this.calisma.gorunumuUygula();
      if (this.questions.length > 0) {
        if (this.currentIndex < 0) this.currentIndex = 0;
        this.scrollToCurrent();
        this.updateStats();
      }
    } else {
      document.body.classList.remove('is-interactive-mode', 'hide-answers', 'hide-explanations');

      // Restore hide-options based on settings when exiting interactive mode
      document.body.classList.toggle('hide-options', this.settings.hideIncorrectOptions);

      if (this.ui.btnToggleInteractive) {
        const btnText = this.ui.btnToggleInteractive.querySelector('.btn-text');
        const btnIcon = this.ui.btnToggleInteractive.querySelector('.btn-icon');
        if (btnText) btnText.textContent = 'Çöz';
        if (btnIcon) btnIcon.innerHTML = PLAY_SVG;
        this.ui.btnToggleInteractive.setAttribute('aria-pressed', 'false');
        this.ui.btnToggleInteractive.setAttribute('aria-label', 'Çözme kipini başlat');
        this.ui.btnToggleInteractive.title = 'Çözme kipini başlat';
      }

      if (this.ui.statsContainer) {
        this.ui.statsContainer.classList.add('hidden');
        this.ui.statsContainer.classList.remove('flex');
      }

      // Stored answers stay drawn in reading mode too: the same view comes back after a reload
      this.calisma.gorunumuUygula();

      this.pause();
    }
    this.calisma.kipDegisti();
    this.durumYay();
  }

  toggleReader(): void {
    this.settings.readerMode = !this.settings.readerMode;
    this.saveSettings();
    this.updateReaderUI();

    if (this.settings.readerMode) {
      this.show();
      this.speakCurrent();
    } else {
      this.stopSpeech();
    }
  }

  updateReaderUI(): void {
    if (this.ui.btnToggleReader) {
      this.ui.btnToggleReader.classList.toggle('active', this.settings.readerMode);
      this.ui.btnToggleReader.setAttribute('aria-pressed', String(this.settings.readerMode));
    }
    this.durumYay();

    const speechControls = document.getElementById('speech-controls');
    if (speechControls) {
      speechControls.classList.toggle('border-accent/40', this.settings.readerMode);
    }
  }

  stopSpeech(): void {
    this.currentSessionId++; // Invalidate current session to stop retry loop
    this.speechQueue = [];
    this.isSpeakingQueue = false;
    if (this.speechTimeout) {
      clearTimeout(this.speechTimeout);
      this.speechTimeout = null;
    }
    pageChannel.cancel();
    this.isPlaying = false;
    this.disableBackgroundAudio();
    // Force reset audio state to clean slate
    this.silentAudio.currentTime = 0;
    this.updateUIState();
  }

  setupOptionListeners(): void {
    document.querySelectorAll('.option-item').forEach(el => {
      (el as HTMLElement).onclick = (e) => this.handleOptionClick(e);
    });
  }

  handleOptionClick(e: MouseEvent): void {
    // if (!this.isInteractive) return; // Allow interaction always

    const item = e.currentTarget as HTMLElement;
    const questionEl = item.closest('[id^="question-"]') as HTMLElement;

    // Persistent key (data id): the DOM id changes with the order, the key never does
    const anahtar = questionEl ? this.calisma.anahtar(questionEl) : '';
    if (!questionEl || this.answeredQuestions.has(anahtar)) return;

    const isCorrect = item.classList.contains('correct-option');
    this.answeredQuestions.add(anahtar);

    // Sync current index to the clicked question
    const qIndex = this.questions.findIndex(q => q.el === questionEl);
    if (qIndex !== -1) {
      this.currentIndex = qIndex;
      // Also ensure UI is updated to reflect this as the 'active' question if needed
      this.updateStatusText();
    }

    // Track progress
    if (!this.progress[anahtar]) this.progress[anahtar] = [];
    this.progress[anahtar].push(isCorrect);

    // Keep only last 2 results to manage memory and support "recent" logic
    if (this.progress[anahtar].length > 2) {
      this.progress[anahtar] = this.progress[anahtar].slice(-2);
    }

    this.saveProgress();

    // The answer owns the speech now: the old question queue is invalid, a pending "read the question" timer and a
    // pending auto-advance of an earlier answer must not fire over the feedback (Zeki, 4 Dec 2026: the explanation
    // after a wrong answer was sometimes not read). Reading itself goes through the shared channel below, which
    // waits for a cancel to finish instead of speaking into it.
    this.currentSessionId++;
    if (this.gecisZamani) {
      clearTimeout(this.gecisZamani);
      this.gecisZamani = null;
    }
    if (this.advanceTimer !== null) {
      clearTimeout(this.advanceTimer);
      this.advanceTimer = null;
    }
    if (!this.settings.readerMode) {
      pageChannel.cancel();
    }

    // Reveal explanation and correct answer for both cases
    const expBox = questionEl.querySelector('.explanation-box') as HTMLElement;
    if (expBox) {
      expBox.classList.add('reveal');
      // Scroll to explanation if wrong answer
      if (!isCorrect) {
        this.isProgrammaticScroll = true;
        expBox.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        setTimeout(() => { this.isProgrammaticScroll = false; }, 800);
      }
    }

    const correctItem = questionEl.querySelector('.correct-option') as HTMLElement;
    if (correctItem) correctItem.classList.add('was-revealed');

    // Stored answer; the counter is computed from the stored answers of the course
    this.calisma.cevapKaydet(questionEl, item.dataset.key, isCorrect);

    if (isCorrect) {
      item.classList.add('is-correct');

      if (this.settings.readerMode) {
        this.speakFeedback('Doğru!', this.currentIndex, 500);
      } else {
        this.advanceLater(this.currentIndex, 5000);
      }
    } else {
      item.classList.add('is-wrong');

      // Use the clicked question for feedback text, now guaranteed by index sync
      const q = this.questions[this.currentIndex];
      const ansText = `${q.correctKey}, ${this.cleanText(q.correctAnswerText)}`;
      const latestExp = this.getLatestExplanation(q);
      const expText = latestExp ? `Açıklama: ${this.cleanText(latestExp)}` : '';

      if (this.settings.readerMode) {
        this.speakFeedback(`Yanlış! Doğru cevap: ${ansText}. ${expText}`, this.currentIndex, 1000);
      } else {
        this.advanceLater(this.currentIndex, 5000);
      }
    }
  }

  updateStats(): void {
    if (this.ui.correctCount) this.ui.correctCount.innerText = this.corrects.toString();
    if (this.ui.wrongCount) this.ui.wrongCount.innerText = this.wrongs.toString();
    if (this.ui.questionCount) {
      const current = this.currentIndex >= 0 ? this.currentIndex + 1 : 0;
      this.ui.questionCount.innerText = `${current}/${this.questions.length}`;
    }

    if (this.ui.successRate) {
      const total = this.corrects + this.wrongs;
      const rate = total > 0 ? Math.round((this.corrects / total) * 100) : 0;
      this.ui.successRate.innerText = rate.toString();
    }
  }

  show(): void {
    if (this.ui.bar) {
      this.ui.bar.classList.add('visible');
    }
  }

  hide(): void {
    this.pause();
    if (this.ui.bar) {
      this.ui.bar.classList.remove('visible');
    }
  }

  play(): void {
    this.isPlaying = true;
    this.enableBackgroundAudio();
    this.updateUIState();

    if (this.synth.paused) {
      this.synth.resume();
    } else if (this.speechQueue.length > 0) {
      // If we have items in queue but not paused (e.g. paused during gap), resume queue
      this.processQueue();
    } else {
      this.speakCurrent();
    }
  }

  pause(): void {
    this.isPlaying = false;
    this.disableBackgroundAudio();
    this.updateUIState();

    // Use pause() instead of cancel() to allow resuming
    if (this.synth.speaking) {
      this.synth.pause();
    }
  }

  next(): void {
    if (this.currentIndex < this.questions.length - 1) {
      this.currentIndex++;
      this.soruyaGec();
    }
  }

  prev(): void {
    if (this.currentIndex > 0) {
      this.currentIndex--;
      this.soruyaGec();
    }
  }

  private gecisZamani: ReturnType<typeof setTimeout> | null = null;

  /** Pending auto-advance after an answer. One at a time: a newer answer clears the older one. */
  private advanceTimer: number | null = null;

  /**
   * Goes to the next question after `delay` ms, but only while the learner is still on question `index`
   * (an old timer used to fire after a newer answer and cut its explanation).
   */
  private advanceLater(index: number, delay: number): void {
    if (this.advanceTimer !== null) clearTimeout(this.advanceTimer);
    this.advanceTimer = window.setTimeout(() => {
      this.advanceTimer = null;
      if (this.currentIndex === index && this.isInteractive && this.settings.autoAdvance) this.next(); // stay when auto-advance is off
    }, delay);
  }

  /** Reads the feedback of an answer on the shared speech channel (one request id, a late cancel cannot cut it). */
  private speakFeedback(text: string, index: number, delay: number): void {
    pageChannel.speak(text, {
      rate: this.rate,
      voiceURI: this.settings.voiceURI,
      onEnd: () => this.advanceLater(index, delay),
    });
  }

  private soruyaGec(): void {
    this.scrollToCurrent();
    if (this.settings.readerMode) {
      // Silence the old question at once: a sentence that ended inside the 300 ms wait started the old question's
      // next chunk, and its fade-out swallowed the new question (Zeki, 4 Dec 2026). Quick taps share one timer.
      this.startNewSpeechSession();
      if (this.gecisZamani) clearTimeout(this.gecisZamani);
      this.gecisZamani = setTimeout(() => {
        this.gecisZamani = null;
        this.speakCurrent();
      }, 300);
    }
    this.updateStats();
    this.updateStatusText();
  }

  scrollToCurrent(): void {
    if (this.currentIndex < 0 || this.currentIndex >= this.questions.length) return;
    const q = this.questions[this.currentIndex];
    if (q && q.el) {
      // scrollIntoView honours scroll-padding (floating course bar) and, on phones, the one-question
      // scroll snap (global.css "Mobile question flow"): the card lands exactly in place.
      const azHareket = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.isProgrammaticScroll = true;
      q.el.scrollIntoView({ block: 'start', behavior: azHareket ? 'auto' : 'smooth' });
      // Focus follows the card when it was inside the list (keyboard reading), not when a bar button is in use
      const odak = document.activeElement;
      if (!odak || odak === document.body || odak.closest('.question-card')) kartiOdakla(q.el);
      setTimeout(() => { this.isProgrammaticScroll = false; }, 800);

      // Boxless questions: the current one is tracked by attribute, the floating bar shows its place
      document.querySelectorAll('[data-etkin]').forEach(el => el.removeAttribute('data-etkin'));
      q.el.setAttribute('data-etkin', '');
    }
    const pct = ((this.currentIndex + 1) / this.questions.length) * 100;
    if (this.ui.progressBar) this.ui.progressBar.style.setProperty('--ilerleme', pct + '%'); // CSS-degiskeni: position in the list
    this.updateStatusText();
  }

  /** Course header line: total, or how many questions match the active filters. */
  /** The visible empty state of the question list: no questions at all, or the filters hide every one. */
  renderEmpty(): void {
    const host = document.getElementById('soru-bos');
    if (!host) return;
    const total = this.originalQuestions.length;
    if (this.questions.length > 0) {
      renderEmptyState(host, null);
      return;
    }
    if (total === 0) {
      renderEmptyState(host, { reason: 'Bu derste henüz soru yok', icon: 'none' });
      return;
    }
    const filtered = suzgecEtkin(this.settings);
    renderEmptyState(host, {
      reason: filtered ? 'Süzgeç bütün soruları gizliyor' : 'Gösterilecek soru yok',
      icon: 'filter',
      total,
      unit: 'soru',
      onClear: filtered
        ? () => {
            depoYaz('quiz-settings', suzgecYaz(depoOku('quiz-settings'), VARSAYILAN_SUZGEC));
            this.syncSettings();
          }
        : undefined,
    });
  }

  updateCountText(): void {
    const el = document.getElementById('soru-sayisi');
    if (!el) return;
    const total = this.originalQuestions.length;
    const n = this.questions.length;
    if (n === total) el.textContent = `Toplam ${total} soru bulundu.`;
    else if (n === 0) el.textContent = `Süzgeçteki seçime uyan soru yok (toplam ${total} soru). Süzgeçten seçimi gevşet.`;
    else el.textContent = `Süzgece uyan ${n} soru gösteriliyor (toplam ${total}).`;
  }

  updateStatusText(): void {
    if (this.ui.statusText) this.ui.statusText.innerText = `Soru ${this.currentIndex + 1} / ${this.questions.length}`;
    // The course top bar shows "Ü 4 · 12 / 40": the current question's place inside its (filtered) unit
    const q = this.questions[this.currentIndex];
    const detail: SoruKonumu = { unite: null, sira: 0, uniteToplam: 0, index: this.currentIndex, toplam: this.questions.length };
    if (q) {
      const ayni = this.questions.filter((x) => x.unitNumber === q.unitNumber);
      detail.unite = q.unitNumber;
      detail.sira = ayni.indexOf(q) + 1;
      detail.uniteToplam = ayni.length;
    }
    window.dispatchEvent(new CustomEvent<SoruKonumu>(SORU_KONUMU_OLAYI, { detail }));
    // "Kaldığın yer": recorded per course once the learner has interacted (calisma-baglanti.ts)
    this.calisma?.konumDegisti(q, detail);
  }

  updateUIState(): void {
    if (this.ui.iconPlay) this.ui.iconPlay.style.display = this.isPlaying ? 'none' : 'block';
    if (this.ui.iconPause) this.ui.iconPause.style.display = this.isPlaying ? 'block' : 'none';
    if (this.ui.playBtn) {
      if (this.isPlaying) {
        this.ui.playBtn.classList.add('is-playing', 'bg-accent-soft', 'text-accent-ink');
        this.ui.playBtn.title = 'Durdur';
      } else {
        this.ui.playBtn.classList.remove('is-playing', 'bg-accent-soft', 'text-accent-ink');
        this.ui.playBtn.title = 'Başlat';
        // Clear caption if stop/pause (optional, maybe keep last spoken?)
        // If fully stopped (not paused), clear.
        if (!this.isPlaying && this.ui.captionText) this.ui.captionText.innerText = '';
      }
    }
    if (!this.isPlaying) this.okunan = null;
    this.durumYay();
  }

  /** What the bar and the menu show (single source for src/lib/eylemler.ts). */
  durum(): OynaticiDurum {
    return {
      okuma: !!this.settings.readerMode,
      cozme: this.isInteractive,
      hiz: this.rate || this.settings.playbackRate,
      okunan: this.isPlaying ? this.okunan : null,
    };
  }

  durumYay(): void {
    window.dispatchEvent(new CustomEvent<OynaticiDurum>(OYNATICI_DURUM_OLAYI, { detail: this.durum() }));
  }

  cleanText(text: string | null | undefined): string {
    if (!text) return '';
    iz('[DEBUG cleanText IN]:', text);

    // Use DOM parser
    const div = document.createElement('div');
    // Pre-clean messy br tags inside lists that might break structure
    // Some data has <ol><br><li>... which is invalid and might confuse parsers
    // Replace <br> with ". " to enforce pause in TTS, as requested by user regarding Romen numeral lists separated by BR
    let rawHtml = String(text).replace(/<br\s*\/?>/gi, '. ');
    div.innerHTML = rawHtml;

    // 1. Handle Lists - Prepend numbers to OL items using DOM
    div.querySelectorAll('ol, ul').forEach(list => {
      // Ensure there's a pause before the list starts if it follows text
      const prev = list.previousSibling;
      if (prev && prev.textContent && !prev.textContent.trim().match(/[.!?::;]$/)) {
        // If previous text doesn't end with punctuation (including : ;), force a pause
        prev.textContent += '. ';
      }

      // Get LIs specifically
      const items = list.querySelectorAll('li');
      items.forEach((item, index) => {
        // Prepend number safely for OL, bullet for UL
        // If list is OL or mapped from Roman numerals
        const prefix = (list.tagName === 'OL') ? `${index + 1}. ` : '- ';
        item.prepend(document.createTextNode(prefix));

        // Ensure item ends with punctuation for pause
        if (!item.innerText.trim().match(/[.!?::;]$/)) {
          item.appendChild(document.createTextNode('. '));
        }
      });
    });

    // 2. Use innerText to get text representation
    // innerText preserves newlines for <br> and block elements, which is what we want for speech pauses.
    let extracted = div.innerText;

    // 3. Convert newlines to pauses and collapse spaces
    // Only add a dot if the line doesn't already end with punctuation (including : ; ,)
    // We want to avoid "Title:. Description"
    extracted = extracted.replace(/([^.!?::;,])[\n\r]+/g, '$1. '); // Add dot if missing
    extracted = extracted.replace(/[\n\r]+/g, ' '); // Just space if punctuation exists

    extracted = extracted.replace(/\s+/g, ' ').trim();

    // Fix " .", " .", " ." occurrences (space before punctuation)
    // Also handling : ; , ? !
    extracted = extracted.replace(/\s+([.!?::;,])/g, '$1');

    // Fix double punctuation ("..", "!!", ".,")
    extracted = extracted.replace(/\.{2,}/g, '.'); // .. -> .
    extracted = extracted.replace(/\!{2,}/g, '!'); // !! -> !
    // Fix cases like ;. or ,. generated by previous steps if regex missed something
    extracted = extracted.replace(/([::;,])\./g, '$1'); // ;. -> ;

    // 4. Ensure pause before Roman Numeral list items (e.g. "Text I. Item")
    // If we have "something II. something", it should be "something. II. something"
    // We look for: Non-punctuation + Space + (Roman) + Dot
    extracted = extracted.replace(/([^.!?::;])\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)\./g, '$1. $2.');

    // 5. Convert ellipses (..., …) or dashes (---) to "nokta nokta" for fill-in-the-blank questions
    // This makes TTS say "nokta nokta" instead of silence or weird pauses.
    // Matches 3+ dots OR one or more unicode ellipsis characters OR 3+ dashes
    extracted = extracted.replace(/(\.{3,}|…+|-{3,})/g, ' (nokta nokta) ');

    // 6. Normalize Roman Numerals
    return this.normalizeRomanNumerals(extracted);
  }

  // Helper method for Roman numeral normalization, extracted from original cleanText
  private normalizeRomanNumerals(text: string): string {
    // Note: \b ensure we don't replace "I" inside words, though "I" is tricky in English/Turkish mix.
    // In Turkish context provided: "I." usually appears as "I." or " I "
    return text
      .replace(/\bI\b/g, '1')
      .replace(/\bII\b/g, '2')
      .replace(/\bIII\b/g, '3')
      .replace(/\bIV\b/g, '4')
      .replace(/\bV\b/g, '5')
      .replace(/\bVI\b/g, '6')
      .replace(/\bVII\b/g, '7')
      .replace(/\bVIII\b/g, '8')
      .replace(/\bIX\b/g, '9')
      .replace(/\bX\b/g, '10');
  }

  createUtterance(text: string): SpeechSynthesisUtterance {
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = this.rate;
    sesSec(utter, this.settings.voiceURI);

    return utter;
  }

  startNewSpeechSession(): void {
    this.currentSessionId++;
    pageChannel.cancel();
    this.speechQueue = [];
    this.isSpeakingQueue = false;
  }

  processQueue(sessionId?: number): void {
    const activeSession = sessionId ?? this.currentSessionId;

    // Check if this session is still valid
    if (activeSession !== this.currentSessionId) {
      return;
    }

    // NEW: If user paused, stop processing queue.
    // The queue remains intact, so play() can resume it.
    if (!this.isPlaying) {
      this.isSpeakingQueue = false;
      return;
    }

    if (this.speechQueue.length === 0) {
      this.isSpeakingQueue = false;

      // CONTINUOUS READING: Auto-advance in Reader Mode
      // Only auto-advance if NOT in interactive mode AND auto-advance is enabled
      if (this.settings.readerMode && activeSession === this.currentSessionId && !this.isInteractive && this.settings.autoAdvance) {
        const hasNext = this.currentIndex < this.questions.length - 1;
        if (hasNext) {
          // Delay before next question depends on playback rate (shorter for faster rates)
          const nextDelay = this.rate > 1.5 ? 500 : 1500;
          setTimeout(() => {
            // Check session again to prevent race conditions
            if (activeSession === this.currentSessionId && this.settings.readerMode) {
              this.next();
            }
          }, nextDelay);
        } else {
          // End of all questions
          this.isPlaying = false;
          this.disableBackgroundAudio(); // Stop iOS background audio
          this.updateUIState();
        }
      } else {
        // Queue finished and no auto-advance
        this.isPlaying = false;
        this.disableBackgroundAudio(); // Stop iOS background audio
        this.updateUIState();
      }
      return;
    }

    this.isSpeakingQueue = true;

    // Peek current text (don't remove yet, in case we need to retry)
    const text = this.speechQueue[0];
    iz('[DEBUG TTS]:', text);

    if (!text) {
      this.speechQueue.shift();
      this.processQueue(activeSession);
      return;
    }

    const utter = this.createUtterance(text);
    this.utterance = utter;

    // Caption Logic
    utter.onstart = () => {
      this.interruptRetries = 0;
      // Update Caption
      let displayText = text;
      if (displayText.startsWith('Soru')) displayText = displayText.substring(displayText.indexOf(':') + 1).trim();

      if (this.ui.captionText) {
        let caption = displayText;
        if (caption.length > 50) caption = caption.substring(0, 48) + '...';

        this.ui.captionText.innerText = caption;
        this.ui.captionText.title = text; // Full text on hover
      }

      // Update Media Center / Lock Screen
      // Update Media Center / Lock Screen
      if ('mediaSession' in navigator) {
        // Generate dynamic artwork
        const artworkBlob = this.generateArtwork(this.currentIndex + 1);

        const courseName = document.querySelector('h1')?.innerText || 'Açık Öğretim';

        navigator.mediaSession.metadata = new MediaMetadata({
          title: displayText.length > 60 ? displayText.substring(0, 60) + '...' : displayText,
          artist: courseName,
          album: `Soru ${this.currentIndex + 1}`,
          artwork: [
            { src: artworkBlob, sizes: '512x512', type: 'image/png' }
          ]
        });
      }
    }; // Removed console.log

    utter.onend = () => {
      // Clear keep-alive timer
      if (this.speechTimeout) {
        clearTimeout(this.speechTimeout);
        this.speechTimeout = null;
      }

      // Only shift on success
      if (this.speechQueue.length > 0) this.speechQueue.shift();

      // Reduce delay for faster rates to keep flow natural
      // 0ms for rates > 1.2 to eliminate gaps
      const delay = this.rate > 1.2 ? 0 : 50;
      setTimeout(() => this.processQueue(activeSession), delay);
    };

    utter.onerror = (e) => {
      // Clear timer
      if (this.speechTimeout) {
        clearTimeout(this.speechTimeout);
        this.speechTimeout = null;
      }

      // If manually interrupted/canceled or session changed, stop.
      if (activeSession !== this.currentSessionId) return;

      if ((e.error === 'interrupted' || e.error === 'canceled') && this.interruptRetries < 3) {
        // A late cancel() from the previous request; retry the same chunk a few times, with room for the engine to settle.
        this.interruptRetries++;
        iptalSonra(() => this.processQueue(activeSession));
        return;
      }
      this.interruptRetries = 0;

      // For other errors, skip this chunk to avoid infinite loop
      if (this.speechQueue.length > 0) this.speechQueue.shift();
      setTimeout(() => this.processQueue(activeSession), 10);
    };

    konus(utter, () => activeSession === this.currentSessionId && this.isPlaying);

    // Start keep-alive timer to prevent 15s timeout
    const keepAlive = () => {
      // Desktop Chrome's 15 s cut-off only; on phones pause() ends the utterance and silences the reading.
      if (mobilSes()) return;
      // Don't force resume if paused by user
      if (!this.isPlaying) return;
      if (!this.synth.speaking) return;

      this.synth.pause();
      this.synth.resume();
      this.speechTimeout = setTimeout(keepAlive, 10000);
    };
    if (this.speechTimeout) clearTimeout(this.speechTimeout);
    this.speechTimeout = setTimeout(keepAlive, 10000);
  }

  speakCurrent(): void {
    this.okunan = 'soru';
    if (this.currentIndex < 0 || this.currentIndex >= this.questions.length) {
      return;
    }

    this.enableBackgroundAudio(); // Ensure activity for iOS

    // Ensure we mark as playing, otherwise processQueue will abort
    this.isPlaying = true;
    this.updateUIState();

    this.startNewSpeechSession();
    if (this.synth.paused) this.synth.resume();

    const q = this.questions[this.currentIndex];

    // Chunk 1: Question
    this.speechQueue.push(`Soru ${this.currentIndex + 1}.`);

    const rawText = this.cleanText(q.text);
    // Split by common sentence delimiters to keep chunks short
    const sentences = rawText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [rawText];
    sentences.forEach(s => {
      if (s.trim()) this.speechQueue.push(s.trim());
    });

    // Chunk 2: Options
    // If hiding incorrect options, we still want to read the correct one if it exists
    if (!this.settings.hideIncorrectOptions) {
      this.speechQueue.push("Seçenekler.");
      q.options.forEach(opt => {
        this.speechQueue.push(`${opt.key} şıkkı: ${this.cleanText(opt.text)}.`);
      });
    } else {
      const correctOpt = q.options.find(opt => opt.key === q.correctKey);
      if (correctOpt) {
        // Read the single visible option with key
        this.speechQueue.push(`Cevap: ${correctOpt.key} şıkkı, ${this.cleanText(correctOpt.text)}.`);
      }
    }

    // Chunk 3: Answer/Explanation (if not interactive OR in reader mode)
    if (!this.isInteractive || this.settings.readerMode) {
      let ansParts = [];

      // Determine if we should reveal the answer
      // 1. Setting must be Enabled
      // 2. If Interactive, we must have answered it already
      const isAnswered = this.answeredQuestions.has(q.id);
      const shouldReveal = this.settings.showAnswers && (!this.isInteractive || isAnswered);

      // If we already showed/read the single option (hideIncorrectOptions), don't read "Doğru Cevap" again
      if (shouldReveal && !this.settings.hideIncorrectOptions) {
        ansParts.push(`Doğru Cevap: ${q.correctKey}, ${this.cleanText(q.correctAnswerText)}.`);
      }

      if (this.settings.showExplanations && (!this.isInteractive || isAnswered)) {
        const latestExp = this.getLatestExplanation(q);
        if (latestExp) {
          ansParts.push(`Açıklama: ${this.cleanText(latestExp)}`);
        }
      }

      if (ansParts.length > 0) {
        this.speechQueue.push(ansParts.join(' '));
      }
    }

    // Start
    const mySessionId = this.currentSessionId;
    iptalSonra(() => this.processQueue(mySessionId));
  }

  repeat(): void {
    this.speakCurrent();
  }

  speakExplanation(): void {
    this.okunan = 'aciklama';
    if (this.currentIndex < 0 || this.currentIndex >= this.questions.length) return;
    const q = this.questions[this.currentIndex];
    const latestExp = this.getLatestExplanation(q);
    if (!latestExp) return;

    this.enableBackgroundAudio();

    // Ensure we mark as playing
    this.isPlaying = true;
    this.updateUIState();

    // Visually reveal explanation and answer
    if (q.el) {
      const expBox = q.el.querySelector('.explanation-box') as HTMLElement;
      if (expBox) {
        expBox.classList.add('reveal');
        this.isProgrammaticScroll = true;
        expBox.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        setTimeout(() => { this.isProgrammaticScroll = false; }, 800);
      }

      const correctItem = q.el.querySelector('.correct-option') as HTMLElement;
      if (correctItem) correctItem.classList.add('was-revealed');
      // In solving mode this reveals the answer: kept like "Cevabı göster"
      if (this.isInteractive) this.calisma.goster(q.el);
    }

    this.startNewSpeechSession();

    const expText = `Açıklama: ${this.cleanText(latestExp)}`;
    this.speechQueue.push(expText);

    const mySessionId = this.currentSessionId;
    iptalSonra(() => this.processQueue(mySessionId));
  }

  testVoiceSettings(): void {
    pageChannel.speak("Bu bir ses denemesidir. Bir, iki, üç.", { rate: this.rate, voiceURI: this.settings.voiceURI });
  }

  getLatestExplanation(q: PlayerQuestion): string {
    // Always consult the live store for latest override
    const aiStoreKey = `quiz-ai-explanations-${this.courseSlug}`;
    const aiStore = JSON.parse(localStorage.getItem(aiStoreKey) || '{}');

    // We now use q.id directly as it holds the stable ID (or fallback) used everywhere
    if (aiStore[q.id]) {
      // If stored text is HTML, we return HTML here and let cleanText handle it later.
      return aiStore[q.id];
    }
    return q.explanation || '';
  }

  generateArtwork(questionNum: number): string {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '/android-chrome-512x512.png';

    // Background - Dark Blue like Theme
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 512);

    // Circle Outline - Teal
    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.arc(256, 256, 230, 0, Math.PI * 2);
    ctx.stroke();

    // Text - Question Number
    ctx.fillStyle = '#14b8a6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // "SORU" text
    ctx.font = 'bold 80px sans-serif';
    ctx.fillText('SORU', 256, 180);

    // Number text
    ctx.font = 'bold 220px sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(questionNum.toString(), 256, 340);

    return canvas.toDataURL('image/png');
  }
}