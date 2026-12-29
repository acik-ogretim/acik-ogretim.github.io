# AGENTS.md kurallarının ayrıntısı (Açık Öğretim Çalışma Portalı)

`AGENTS.md` dosyasını 10 KB altında tutmak ve kuralları neden diliyle özetlemek için taşınan tam dosya haritası, E2E test bayrakları ve medya saklama ayrıntıları aşağıda kelimesi kelimesine korunmuştur.

# Açık Öğretim Çalışma Portalı - Agent Instructions

This file serves as the primary instruction manual for AI agents working on this project.

## 🚀 Project Overview
**Açık Öğretim Çalışma Portalı** is a free, open-source, and modern study platform for Open Education Faculty (AÖF) students in Turkey. It provides access to course materials, past exam questions, and interactive quizzes.

**Key Features:**
*   **Static Site Generation (SSG):** Built with Astro v7.
*   **No Database:** Uses static JSON files (`data/`) as the data source.
*   **Interactive Quiz:** Custom `QuizPlayer` class (Vanilla JS/TS) for solving tests.
*   **Accessibility:** Web Speech API integration for TTS (Text-to-Speech).
*   **Offline-First:** Designed to be lightweight and fast.
*   **Chat Assistant (BYOK):** React islands + TanStack AI; the user's own provider key stays in the browser.
*   **Record Sync:** Opt-in transfer of browser records between devices; the site never receives data.
*   **Discussion & Error Reports:** giscus (GitHub Discussions) and prefilled GitHub issue forms.
*   **Cookieless Visit Counter:** Cloudflare Web Analytics plus an anonymous unique-visitor Worker.

## 🗺️ Where Things Live
*   `src/pages/durum.astro`, `src/components/DurumTablosu.tsx`, `scripts/durum-uret.mjs`: university/course inventory from source files, published as `public/durum.json`. Regenerate with `npm run durum:uret` after content changes. Published media connections: `scripts/medya-bagla.mjs` (YouTube), `scripts/auzef-bagla.mjs` (existing AUZEF outputs). Sources, counting rules and checks: `docs/icerik-durumu.md`. E2E: `npm run test:e2e:durum` against a built site.
*   `src/pages/sohbet.astro`, `src/components/sohbet/` (`Sohbet`, `SohbetCekmece`, `SaglayiciAyarlari`, `SinavKarti`, `BelgeKarti`): chat page, "Derse sor" drawer, provider/key form, mini quiz and document cards.
*   `src/lib/chat/`: `providers.ts` (providers, models, keys), `tools.ts` (chat tools), `gecmis.ts` (history), `enrich.ts` (explanation menu).
*   `src/pages/yedek.astro` + `src/lib/yedek.ts`, `rs-esitle.ts`, `google-esitle.ts`, `p2p-esitle.ts`, `bulut-esitle.ts`: moving records across devices (never export `*-api-key`).
*   `src/lib/viewport.ts` (started from `Layout.astro`): keeps `--app-height`, `--klavye` and `data-keyboard` on `<html>` so bottom panels (search, chat drawer, Tartisma) sit above the on-screen keyboard; the player bar hides while the keyboard is open. `src/lib/eylemler.ts` is the single action registry (id, label, icon, shortcut, run) plus the bar selection stored in `cubuk-duzeni`; `src/lib/cubuk.ts` draws the player bar from it (all widths, trailing buttons drop into the menu when the row is full); `src/components/MobilMenu.tsx` is the headroom top bar (all widths), the menu (bottom sheet on phones, centered dialog from 768 px) and the bar edit mode (@dnd-kit). Shortcuts: M menu, Home top, End bottom, Ctrl+K search. The player bar menu button opens the menu through the `mobil-menu:ac` window event.
*   `src/components/Tartisma.astro`: question/course discussion (giscus) and one-tap error reports.
*   `src/pages/kullanim-kosullari.astro`, `gizlilik.astro`, `rehber.astro`, `hakkimizda.astro`, `iletisim.astro`: legal and help pages. Update `rehber.astro` and `gizlilik.astro` whenever a user-facing feature changes.
*   `workers/sayac/` (`worker.js`, `sema.sql`, `kur.py`): visit counter Worker (Cloudflare + D1).
*   `public/logo.svg`, `public/favicon.svg`: logo and favicon.
*   The settings drawer is in `src/layouts/Layout.astro`; the provider form inside it is `SaglayiciAyarlari.tsx`, which also holds the links to /yedek, the guide, terms and privacy.
*   **Çevrimdışı (offline)**, details and browser limits in [docs/cevrimdisi.md](docs/cevrimdisi.md): `src/sw/sw.ts` (service worker, type check with `npx tsc -p src/sw`) is bundled by `src/integrations/cevrimdisi.ts` at `astro:build:done` into `dist/sw.js` with the shell list, the department page list and per-university version manifests (`/cevrimdisi-surum.json`, `/cevrimdisi-surum/<uni>.json`); `scripts/cevrimdisi-uret.mjs <dist>` reruns that step. Shared logic in `src/lib/cevrimdisi/` (`anahtar.ts` keys and cache names, `sema.ts` Zod, `paket.ts` download/resume/delete, `istemci.ts`, `kayit.ts` started from `Layout.astro`, `ders-dugmesi.ts`, `liste.ts`); pages `/cevrimdisi/` and `/offline/`. There is no worker in `astro dev`. Never let a cache operation touch localStorage records. A new page every visitor needs offline goes into `KABUK_SAYFALARI` in the integration. E2E: `CEVRIMDISI_DIST=<preview dist> npm run test:e2e:cevrimdisi`.
*   Search and agent readiness (details, sources and decisions: [docs/yz-ve-ajan-hazirligi.md](docs/yz-ve-ajan-hazirligi.md)):
    *   `src/components/SeoHead.astro` (rendered by `Layout.astro`; pass `description`, `noindex`, `jsonLd`, `markdown` to Layout): canonical, description, Open Graph, Twitter, JSON-LD, `llms.txt` link, and the WebMCP loader. Helpers in `src/lib/seo.ts`.
    *   `src/lib/yapisal-veri.ts`: JSON-LD builders (Organization, WebSite, BreadcrumbList, LearningResource) and the Zod validator. Do not add FAQPage, HowTo, Quiz or top-level Course: Google has no eligible rich result for this Turkish site, and the validator fails on them.
    *   `src/lib/site-haritasi.ts`: indexable catalog (canonical courses with questions) shared by `src/pages/sitemap-index.xml.ts`, `sitemap-sayfalar.xml.ts`, `sitemap-[university].xml.ts` (one sitemap per university), `robots.txt.ts` (`src/lib/robots.ts`), `llms.txt.ts` and `llms-full.txt.ts` (`src/lib/llms.ts`). `@astrojs/sitemap` is not used.
    *   `src/lib/kanonik.ts` + `scripts/ortak-dersler.py`: courses taught in 6+ programs of a university live under the synthetic `ortak` department (`data/courses/<uni>/ortak.json`, regenerated with `python3 scripts/ortak-dersler.py --uret`; AUZEF groups come from `acik-ogretim-mcp/data/eslesme/auzef-ders-kimligi.json`). Department pages link shared courses to `/<uni>/ortak/<course>?bolum=<dept>` (`src/lib/ders-bolumu.ts` preserves the back link), while courses in 2-5 programs stay in their own departments without redirecting.
    *   `src/pages/[university]/[department]/[course]/ozet.md.ts` + `src/lib/ders-ozeti.ts`: per-course Markdown summary (units, topics, counts, three sample questions). A course's full question set is not published in one machine-readable file; the course package keeps it as one JSON file per unit (`/ders/<uni>/<ders>/unite/<n>.json`), and the course page draws its cards from those files in the browser (the questions are no longer in the page HTML; search engine priority was dropped, Zeki, 21 November 2026). Until `scripts/ders-paketi-uret.mjs` writes `public/ders/`, the temporary endpoints under `src/pages/ders/[university]/[course]/` produce the package; delete them when the real producer lands.
    *   `src/lib/ajan-araclari.ts` (tool definitions, Zod v4 schemas, JSON Schema via `z.toJSONSchema`) + `src/lib/webmcp.ts` (registration on `document.modelContext`, fallback `navigator.modelContext`): experimental WebMCP tools that wrap `eylemler.ts`, `suzgec.ts` and `calisma-durumu.ts`. Loaded only when the browser has a model context. Clearing actions stay closed to agents.
    *   Preview build for checking heads without the full 2 GB build: `ONIZLEME_BOLUMLERI="uni/dept,..." npx astro build --outDir dist-seo`, then `SEO_DIST=dist-seo npx vitest run scripts/tests/seo-dist.test.ts`; delete `dist-seo` afterwards. `public/google0d22887dbe37facb.html` is the Search Console verification file: keep it.

## Study room, offline and delivery rules (4 Dec 2026)
Lessons with evidence: suru `docs/dersler/2026-12-04-gece.md`.
*   **No controls on top of the video, at any width or player state.** The speed button lives in the bar above the video (`#co-medya-ust`) or in the small player's bar (`#co-kucuk-cubuk .co-kucuk-eylemler`); the shrink button is not drawn on the video. A UI fix is checked at 375, 768 and 1280 px and in the large, small and fullscreen player before a card is closed (`tests/e2e/calisma-odasi-mobil.spec.ts` locks the speed button). Why: fcd6cc41 fixed phones only and the desktop small player kept the pills over YouTube's title; Zeki thought the code had regressed.
*   **A cached file whose name does not change with its content is served network-first** (`src/sw/sw.ts`); the stored copy answers only when the network fails. Why: study-room unit files were cache-first and showed old topic texts online.
*   **"Dersi indir" stores everything the course needs offline**, including the study room page, its manifest and every unit file (`src/lib/cevrimdisi/paket.ts`, `paket.test.ts`). A new page a course needs offline joins the download in the same commit.
*   **A delivered file is checked where it lands.** After copying a book PDF or other artifact into `public/`, compare its SHA-256 with the source and with the live URL before calling the work done. Why: the GİT411U book card was closed while the site still served a two-hour-old PDF.

## 🛠️ Tech Stack & Environment
*   **Framework:** Astro v7.5.3
*   **Language:** TypeScript
*   **Styling:** Tailwind CSS v4
*   **Data Validation:** Zod
*   **Testing:** Vitest
*   **Package Manager:** npm

## 💻 Dev Environment Tips
*   **Start Dev Server:** `npm run dev` (Runs on `http://localhost:4321`)
*   **Build:** `npm run build` (Outputs to `dist/`)
    * Astro 7.5.3 requires Node 22.23.4+ on the 22.x line; CI selects current Node 22. TypeScript 6.0.3 is pinned because `@astrojs/check` 0.9.12 has no TypeScript 7 peer support. Keep the direct Vite version aligned with Astro (8.4.5); esbuild 0.28.2 is a direct dependency of the offline build integration.
    * For a dependency-only validation on a machine with the sibling textbook repository present, do not regenerate tracked course topics: set `KITAP_DIZINI` to a verified nonexistent location, use `KONU_CIKTI` in an isolated temporary directory, and run `astro build --outDir <temporary-dist>` plus both postbuild checks against that same output. The ordinary full content-generation workflow remains unchanged.
*   **Test:** `npm test` (Runs Vitest)
*   **Preview:** `npm run preview`

## 🧪 Testing Instructions
*   **Unit Tests:** Located in `src/lib/*.test.ts`. Run `npm test` to execute.
*   **E2E (Playwright):** `npm run test:e2e` runs every spec; `npm run test:e2e:calisma` runs the study state scenarios (`tests/e2e/calisma-durumu.spec.ts`: resume position, stored answers, clearing with undo, Sırala, mode switch, shared course back link, backup and mocked Google sync, scroll jump) on a 390x844 phone and a 1280x800 desktop project. The config starts `astro dev` itself or reuses a running one. Another session may own port 4321: use `E2E_PORT=4331 npm run test:e2e:calisma`. When the bundled Chromium of this Playwright version is missing, point `PW_CHROMIUM_PATH` at a local one (here `/opt/pw-browsers/chromium_headless_shell`). Screenshots go to `E2E_EKRAN` (default `$TMPDIR/acik-ogretim-e2e`), traces to `E2E_CIKTI`; open the screenshots and look at them, a green run is not enough. Scenario data: `test-uni/course-senaryo` and `course-senaryo-2`, written by `python3 tests/e2e/fikstur.py`. The dev server reloads when other sessions edit files; rerun a single failure (`-g "5\. "`) before treating it as real.
*   **Study state:** `src/lib/calisma-durumu.ts` (per course `kaldigin-yer`, `cevaplar-<uni>-<ders>`, Zod), `src/lib/soru-siralama.ts` (order, pure), `src/scripts/calisma-baglanti.ts` (player glue). Records use the question's data id, never the card DOM id. Rules: docs/tasarim/mobil-2026-11/DESIGN.md §10.
*   **Manual Testing:** Always verify UI changes in mobile view (Responsive Design).
*   **Checks:** Run `npx astro check`, `npx tsc -p src/sw --noEmit`, `npm run test -- --run`, and `git diff --check`. This repository currently has no configured ESLint command.

## 📏 Code Style & Standards
*   **Strict Types:** Avoid `any`. Use interfaces/types defined in `src/lib/types.ts`.
*   **SSOT:** `src/lib/schemas.ts` is the Single Source of Truth for data models.
*   **Naming:**
    *   Components: `PascalCase` (`QuizPlayer.astro`)
    *   Functions/Vars: `camelCase` (`calculateScore`)
    *   Files: `kebab-case` for pages (`[course-id].astro`)
*   **Detailed Guide:** See [PROJECT_STANDARDS.md](docs/PROJECT_STANDARDS.md) for full rules.

## 📄 Documentation Index
*   [Product Requirements (PRD)](docs/PRD.md)
*   [Technical Architecture (TAD)](docs/TECHNICAL_ARCHITECTURE.md)
*   [Agent Roles](docs/AGENT_ROLES.md)
*   [System Analysis](docs/SYSTEM_ANALYSIS.md)

## 🤖 Agent Behavior Guidelines
*   **Context Awareness:** Always check `docs/` before creating new features.
*   **Proactivity:** If you see a bug or improvement opportunity, fix it (or propose it).
*   **Language:** Communicate in **Turkish** with the user, but write code/comments in **English**.

## Medya nerede durur (Zeki, 23 Kasım 2026)

"bizim script ve kod depolarımıza hep video ses resimler ekleniyor. bunlar ayrı depolarda ve uygun şekilde kategorize edilmiş olması lazım", "direkt site vb. kullanıyorsa ancak o zaman kalmalı", "tekrardan aynı şekilde üretilebilir şeyler gdrive'a adım adım taşınmalı".

- Bu depoya yalnız uygulamanın ya da sitenin doğrudan kullandığı medya girer; izinli yollar kökteki `.medya-izinli` dosyasında.
- Yeniden üretilebilen medya (render edilmiş video, parçalardan birleşen ses, pafta, ekran görüntüsü, resmî kaynaktan yeniden inen PDF) Drive'da durur: "Açık Öğretim ve Podcast İçerikleri/<kurum>/<ders>/". Git'e onu üreten komut ve Drive kimliği yazılır.
- Geri üretilemeyen medya (ücretli çizim, TTS parçası) kategorize medya deposuna gider: ders görselleri `WildGenie/ders-gorsel` (`<kurum>/<ders>/{sahne,kitaplik,kapak,pafta}`), ders sesleri `WildGenie/ders-ses` (`<kurum>/<ders>/{kisa,uzun,unite-NN}`).
- Commit öncesi kapı: `sh scripts/medya-kapisi.sh` (sürü deposundaki betiğin kopyası). Ayrıntı ve taşıma sırası: suru `docs/ops/medya-depolari.md`, kart C-527f3fc2. Taşıma bitene kadar var olan dosyalar yerinde kalır; geçmişten ayıklama yalnız Zeki onayıyla.
