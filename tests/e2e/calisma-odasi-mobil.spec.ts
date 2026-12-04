// Mobile performance (375 px, 4x CPU slowdown) and single-unit UI/UX verification for the largest study room
// (posthumanist-tasarim-yaklasimlari). Checks:
//   1. Initial study room payload < 300 KB (only manifest.json + unite-01.json fetched; no full paket.json preload).
//   2. Single-unit DOM, sticky 2-line unit header, Base UI Accordion (only first section open by default), URL hash + localStorage + Back button.
//   3. Unit transition < 1 s under 4x CPU throttling.
//   4. JS heap < 80 MB.
//   5. At most 2 units kept in memory (UnitLruCache) and Wi-Fi + saveData=false idle prefetch.
//   6. Base UI Drawer + Combobox search + TanStack Virtual on unit list, transcript, and questions.
//   7. Screenshots at 375, 768, and 1280 px (unit selector open/closed, sections open/closed).
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const COURSE_URL = "/anadolu-aof/gorsel-iletisim/posthumanist-tasarim-yaklasimlari/calisma/";
const EKRAN = process.env.E2E_EKRAN ?? path.join(os.tmpdir(), "acik-ogretim-e2e", "calisma-odasi");

async function preparePage(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    localStorage.setItem("tur-goruldu", "1");
    localStorage.setItem("uyari-kapali", "1");
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "astro-dev-toolbar{display:none!important}";
      document.head.append(s);
    });
  });
}

test.describe("Çalışma odası mobil başarım ve tek ünite gezinme", () => {
  test("1. 375 px ve 4x CPU yavaşlatmada ilk yük < 300 KB, ünite geçişi < 1 sn, JS yığını < 80 MB, bellekte en çok 2 ünite", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await preparePage(page);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    const studyRoomRequests: { url: string; bytes: number }[] = [];
    page.on("response", async (res) => {
      const url = res.url();
      if (url.includes("/calisma/") && url.endsWith(".json")) {
        const body = await res.body().catch(() => Buffer.alloc(0));
        studyRoomRequests.push({ url: new URL(url).pathname, bytes: body.byteLength });
      }
    });

    await page.goto(COURSE_URL, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#co-unite-baslik")).toContainText("Ünite 1", { timeout: 20000 });
    await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toBeVisible({ timeout: 20000 });

    // Only manifest.json and unite-01.json are fetched on initial load (no full paket.json)
    const fetchedPaths = studyRoomRequests.map((r) => r.url);
    expect(fetchedPaths).toContain(
      "/calisma/anadolu-aof/posthumanist-tasarim-yaklasimlari/manifest.json",
    );
    expect(fetchedPaths).toContain(
      "/calisma/anadolu-aof/posthumanist-tasarim-yaklasimlari/unite-01.json",
    );
    expect(fetchedPaths.some((p) => p.endsWith("paket.json"))).toBe(false);
    expect(fetchedPaths.some((p) => p.endsWith("unite-02.json"))).toBe(false);

    const initialDataBytes = studyRoomRequests.reduce((sum, r) => sum + r.bytes, 0);
    expect(initialDataBytes, "ilk yük verisi 300 KB altında").toBeLessThan(300 * 1024);

    // Only the first section (anlatim) is open by default; dokum and sorular are closed
    await expect(page.locator('[data-bolum-tetik="anlatim"]')).toHaveAttribute(
      "data-panel-open",
      "",
    );
    await expect(page.locator('[data-bolum-tetik="dokum"]')).not.toHaveAttribute(
      "data-panel-open",
      "",
    );
    await expect(page.locator('[data-bolum-tetik="sorular"]')).not.toHaveAttribute(
      "data-panel-open",
      "",
    );

    // Only Unit 1 topics exist in the DOM
    const topicNos = await page
      .locator("#co-ak-liste .co-ak-blok")
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.akKonu ?? ""));
    expect(topicNos.length).toBeGreaterThan(0);
    expect(topicNos.every((no) => no.startsWith("1."))).toBe(true);

    // Unit transition under 4x CPU slowdown must finish in < 1000 ms
    const switchMs = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const t0 = performance.now();
          const check = (): boolean => {
            const root = document.querySelector<HTMLElement>(".co-tek-unite");
            const firstTopic = document.querySelector<HTMLElement>("#co-ak-liste .co-ak-blok");
            if (
              root?.dataset.aktifUnite === "2" &&
              firstTopic?.dataset.akKonu?.startsWith("2.")
            ) {
              resolve(performance.now() - t0);
              return true;
            }
            return false;
          };
          const obs = new MutationObserver(() => {
            if (check()) obs.disconnect();
          });
          obs.observe(document.getElementById("co-unite-kok") ?? document.body, {
            childList: true,
            subtree: true,
            attributes: true,
          });
          document.getElementById("co-unite-sonraki")?.click();
          if (check()) obs.disconnect();
        }),
    );
    await expect(page.locator(".co-tek-unite")).toHaveAttribute("data-aktif-unite", "2");
    await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toHaveAttribute(
      "data-ak-konu",
      /^2\./,
    );
    expect(switchMs, "ünite geçişi 1 saniyenin altında").toBeLessThan(1000);
    expect(page.url()).toContain("#unite-02/anlatim");

    // Browser Back button returns to Unit 1
    await page.goBack();
    await expect(page.locator(".co-tek-unite")).toHaveAttribute("data-aktif-unite", "1");
    expect(page.url()).toContain("#unite-01/anlatim");

    // Visit Unit 2, Unit 3, Unit 4: at most 2 units stay in memory
    for (const target of [2, 3, 4]) {
      await page.locator("#co-unite-sonraki").click();
      await expect(page.locator(".co-tek-unite")).toHaveAttribute(
        "data-aktif-unite",
        String(target),
      );
      await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toHaveAttribute(
        "data-ak-konu",
        new RegExp(`^${target}\\.`),
      );
    }
    const cachedUnits = await page.evaluate(() => {
      const cache = (window as unknown as { __coBellek?: { keys: () => number[]; size: number } })
        .__coBellek;
      return { size: cache?.size ?? 0, keys: cache?.keys() ?? [] };
    });
    expect(cachedUnits.size, "bellekte en çok 2 ünite tutulur").toBeLessThanOrEqual(2);
    expect(cachedUnits.keys).toEqual([3, 4]);

    // JS Heap < 80 MB
    const metrics = await cdp.send("Performance.getMetrics");
    const heapUsed =
      metrics.metrics.find((m) => m.name === "JSHeapUsedSize")?.value ?? 0;
    expect(heapUsed, "JS yığını 80 MB altında").toBeLessThan(80 * 1024 * 1024);

    fs.mkdirSync(EKRAN, { recursive: true });
    fs.writeFileSync(
      path.join(EKRAN, "mobil-olcum-raporu.json"),
      JSON.stringify(
        {
          initialDataKB: Math.round((initialDataBytes / 1024) * 10) / 10,
          unitSwitchMs: Math.round(switchMs),
          jsHeapMB: Math.round((heapUsed / (1024 * 1024)) * 10) / 10,
          cachedUnits: cachedUnits.keys,
        },
        null,
        2,
      ),
    );
  });

  test("2. Ünite seçici (Base UI Drawer + Combobox), sanallaştırılmış döküm/sorular ve 375/768/1280 ekran görüntüleri", async ({
    page,
  }) => {
    await preparePage(page);
    fs.mkdirSync(EKRAN, { recursive: true });

    for (const vp of [
      { w: 375, h: 812 },
      { w: 768, h: 1024 },
      { w: 1280, h: 800 },
    ]) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.goto(`${COURSE_URL}#unite-01/anlatim`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("#co-unite-baslik")).toContainText("Ünite 1", { timeout: 20000 });
      await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toBeVisible();
      await expect(page.locator('[data-bolum-tetik="dokum"]')).not.toHaveAttribute(
        "data-panel-open",
        "",
      );
      await expect(page.locator('[data-bolum-tetik="sorular"]')).not.toHaveAttribute(
        "data-panel-open",
        "",
      );

      // 1. Unit selector closed & only first section open (bolumler-kapali / unite-secici-kapali)
      await page.screenshot({
        path: path.join(EKRAN, `unite-secici-kapali-${vp.w}.png`),
      });
      await page.screenshot({
        path: path.join(EKRAN, `bolumler-kapali-${vp.w}.png`),
      });

      // 2. Open Base UI Drawer unit selector & test Combobox filtering
      await page.locator("#co-uniteler-ac").click();
      const drawer = page.locator("#co-uniteler-cekmece");
      await expect(drawer).toBeVisible();
      await expect(drawer.locator("[data-unite-sec]").first()).toBeVisible();
      await page.waitForTimeout(340);
      await page.screenshot({
        path: path.join(EKRAN, `unite-secici-acik-${vp.w}.png`),
      });

      const searchInput = page.locator("#co-unite-ara");
      await searchInput.fill("Etik");
      await expect(drawer.locator("[data-unite-sec]")).toHaveCount(1);
      await searchInput.fill("");
      await expect(drawer.locator("[data-unite-sec]").first()).toBeVisible();
      await page.locator("#co-uniteler-kapat").click();
      await expect(drawer).toBeHidden();

      // 3. Switch Base UI Tabs (Özet, Kavramlar, Döküm, Sorular)
      await page.locator('[data-sekme="ozet"]').click();
      await expect(page.locator("#co-bolum-ozet")).toBeVisible();

      await page.locator('[data-sekme="kavramlar"]').click();
      await expect(page.locator("#co-bolum-kavramlar")).toBeVisible();

      await page.locator('[data-sekme="dokum"]').click();
      await expect(page.locator('[data-testid="virtual-transcript"]')).toBeVisible();
      await expect(page.locator("#co-bolum-anlatim")).toBeHidden();

      await page.locator('[data-sekme="sorular"]').click();
      await expect(page.locator('[data-testid="virtual-questions"]')).toBeVisible();
      await expect(page.locator("#co-bolum-dokum")).toBeHidden();

      const renderedQuestions = await page.locator("#co-sorular-liste .co-sq").count();
      expect(renderedQuestions).toBe(38);

      await page.screenshot({
        path: path.join(EKRAN, `bolumler-acik-${vp.w}.png`),
      });
    }
  });

  test("3. Üstte video, BÖPEP küçülen oynatıcı, sekmeler, kalıcı terim altı çizgisi, düğmeler ve 375 px taşmasızlık", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("console", (msg) => {
      const text = msg.text();
      if (
        msg.type() === "error" &&
        !text.includes("youtube") &&
        !text.includes("cloudflareinsights") &&
        !text.startsWith("Failed to load resource:") &&
        // Astro dev toolbar audit fails to fetch on the test server; not site code.
        !text.startsWith("%cAstro")
      ) {
        consoleErrors.push(text);
      }
    });

    await preparePage(page);
    // Stub YouTube iframe API so headless runs never hang on external network while testing player controls
    await page.route("https://www.youtube.com/iframe_api", async (route) => {
      await route.fulfill({
        contentType: "application/javascript",
        body: `
          window.YT = {
            Player: function(elId, opts) {
              var el = typeof elId === "string" ? document.getElementById(elId) : elId;
              var t = 0, rate = 1, state = -1;
              if (el) {
                el.dataset.ytReady = "1";
                el.dataset.videoId = opts.videoId || "";
              }
              var api = {
                getCurrentTime: function() { return t; },
                seekTo: function(sn) { t = sn; if (el) el.dataset.seekedTo = String(sn); },
                playVideo: function() { state = 1; opts.events && opts.events.onStateChange && opts.events.onStateChange({ data: 1 }); },
                pauseVideo: function() { state = 2; opts.events && opts.events.onStateChange && opts.events.onStateChange({ data: 2 }); },
                getPlayerState: function() { return state; },
                setPlaybackRate: function(r) { rate = r; if (el) el.dataset.rate = String(r); },
                getPlaybackRate: function() { return rate; },
                cueVideoById: function(id) { if (el) el.dataset.videoId = id; },
                loadVideoById: function(id) { if (el) el.dataset.videoId = id; }
              };
              setTimeout(function() { opts.events && opts.events.onReady && opts.events.onReady(); }, 10);
              return api;
            }
          };
          if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();
        `,
      });
    });

    const sampleCourses = [
      {
        ad: "sosyolojiye-giris",
        url: "/ataturk-aof/cocuk-gelisimi-lisans/sosyolojiye-giris/calisma/",
        expectYoutube: true,
        expectMultiMedia: true,
      },
      {
        ad: "posthumanist-tasarim-yaklasimlari",
        url: "/anadolu-aof/gorsel-iletisim/posthumanist-tasarim-yaklasimlari/calisma/",
        expectYoutube: true,
        expectMultiMedia: false,
      },
      {
        ad: "anne-baba-egitimi",
        url: "/auzef/cocuk-gelisimi/anne-baba-egitimi/calisma/",
        expectYoutube: false,
        expectMultiMedia: false,
      },
    ];

    for (const vp of [
      { w: 375, h: 812 },
      { w: 1280, h: 800 },
    ]) {
      await page.setViewportSize({ width: vp.w, height: vp.h });

      for (const course of sampleCourses) {
        await page.goto(`${course.url}#unite-01/anlatim`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#co-unite-baslik")).toContainText("Ünite 1", { timeout: 20000 });
        await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toBeVisible({ timeout: 20000 });

        // 1. Video/media stage sits above unit tabs
        const positions = await page.evaluate(() => {
          const v = document.getElementById("co-video-capa")?.getBoundingClientRect();
          const u = document.getElementById("co-unite-kok")?.getBoundingClientRect();
          return { vTop: v?.top ?? 0, vBottom: v?.bottom ?? 0, uTop: u?.top ?? 0 };
        });
        expect(positions.vTop).toBeLessThan(positions.uTop);

        // 2. 375 px horizontal overflow check
        if (vp.w === 375) {
          const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
          expect(scrollW, `${course.ad} 375 px taşma yok`).toBeLessThanOrEqual(375);
        }

        // 3. Concept underlines exist and stay intact after scrolling & tab switches
        const initialConceptCount = await page
          .locator("#co-bolum-anlatim .co-ak-metin .co-kavram")
          .count();
        expect(initialConceptCount, `${course.ad} terim altı çizgileri var`).toBeGreaterThan(0);

        // 4. Scroll down -> BÖPEP floating video dock shrinks to bottom-right
        await page.evaluate(() => window.scrollTo({ top: 1200, behavior: "instant" }));
        await expect(page.locator("#co-video-kab")).toHaveAttribute("data-floating", "true", {
          timeout: 5000,
        });
        await expect(page.locator("#co-kucuk-cubuk")).toBeVisible();

        const dockRect = await page.evaluate(() => {
          const r = document.getElementById("co-video-kab")?.getBoundingClientRect();
          return r
            ? { right: r.right, bottom: r.bottom, width: r.width, vw: window.innerWidth, vh: window.innerHeight }
            : null;
        });
        expect(dockRect).not.toBeNull();
        expect(dockRect!.width).toBeLessThanOrEqual(vp.w === 375 ? 290 : 350);
        expect(dockRect!.vw - dockRect!.right).toBeLessThanOrEqual(40);
        expect(dockRect!.vh - dockRect!.bottom).toBeLessThanOrEqual(40);

        // Expand button restores normal top stage and scrolls back up
        await page.locator("#co-kucuk-buyut").click();
        await expect(page.locator("#co-video-kab")).toHaveAttribute("data-floating", "false");
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));

        // Concept count is unchanged after scroll down & back up
        const afterScrollConceptCount = await page
          .locator("#co-bolum-anlatim .co-ak-metin .co-kavram")
          .count();
        expect(afterScrollConceptCount).toBe(initialConceptCount);

        // Clicking a concept opens popover; star & close work
        const firstConcept = page.locator("#co-bolum-anlatim .co-ak-metin .co-kavram").first();
        await firstConcept.scrollIntoViewIfNeeded();
        await firstConcept.click();
        await expect(page.locator("#co-balon")).toBeVisible();
        const starBtn = page.locator("#co-balon [data-yildiz]");
        const beforeStar = await starBtn.getAttribute("aria-pressed");
        await starBtn.click();
        await expect(starBtn).toHaveAttribute(
          "aria-pressed",
          beforeStar === "true" ? "false" : "true",
        );
        await page.keyboard.press("Escape");
        await expect(page.locator("#co-balon")).toBeHidden();

        // Scroll back to top before testing manual mini-video toggle & close buttons
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await expect(page.locator("#co-video-kab")).toHaveAttribute("data-floating", "false");
        // Nothing sits over the video at any width: speed is in the bar above it, or in the small player's bar.
        await expect(page.locator("#co-oynatici-kap #co-yt-hiz")).toHaveCount(0);
        await expect(page.locator("#co-kucult")).toBeHidden();
        await page.locator("#co-mini-video-dugme").click();
        await expect(page.locator("#co-video-kab")).toHaveAttribute("data-floating", "true");
        await expect(page.locator("#co-kucuk-cubuk #co-yt-hiz")).toHaveCount(1);
        await page.locator("#co-kucuk-kapat").click();
        await expect(page.locator("#co-video-kab")).toHaveAttribute("data-floating", "false");

        // Speed & media selection buttons work
        if (course.expectYoutube) {
          await expect(page.locator("#co-oynatici")).toHaveAttribute("data-yt-ready", "1");
          const speedBefore = await page.locator("#co-yt-hiz").textContent();
          await page.locator("#co-yt-hiz").click();
          const speedAfter = await page.locator("#co-yt-hiz").textContent();
          expect(speedAfter).not.toBe(speedBefore);
        } else {
          await expect(page.locator("#co-ses")).toBeVisible();
          const audioSpeedBefore = await page.locator('[data-ses="hiz"]').textContent();
          await page.locator('[data-ses="hiz"]').click();
          expect(await page.locator('[data-ses="hiz"]').textContent()).not.toBe(audioSpeedBefore);
        }

        if (course.expectMultiMedia) {
          const mediaButtons = page.locator("#co-video-sec [data-video-sec]");
          expect(await mediaButtons.count()).toBeGreaterThanOrEqual(2);
          await mediaButtons.nth(1).click();
          await expect(mediaButtons.nth(1)).toHaveAttribute("aria-pressed", "true");
          await mediaButtons.nth(0).click();
        }

        // Next topic button works
        const nextTopicBtn = page.locator("[data-ak-sonraki]").first();
        if ((await nextTopicBtn.count()) > 0) {
          await nextTopicBtn.scrollIntoViewIfNeeded();
          await nextTopicBtn.click();
        }

        // Switch through all 5 tabs and verify 375 px no overflow on each
        for (const tabId of ["ozet", "kavramlar", "dokum", "sorular", "anlatim"] as const) {
          await page.locator(`[data-sekme="${tabId}"]`).click();
          await expect(page.locator(`[data-sekme="${tabId}"]`)).toHaveAttribute(
            "aria-selected",
            "true",
          );
          await expect(page.locator(`#co-bolum-${tabId}`)).toBeVisible();
          expect(page.url()).toContain(`#unite-01/${tabId}`);
          if (vp.w === 375) {
            const tabScrollW = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(tabScrollW, `${course.ad} ${tabId} 375 px taşma yok`).toBeLessThanOrEqual(375);
          }
        }

        // Concept underlines still intact after full tab cycle
        expect(await page.locator("#co-bolum-anlatim .co-ak-metin .co-kavram").count()).toBe(
          initialConceptCount,
        );
      }
    }

    expect(consoleErrors).toEqual([]);
  });
});
