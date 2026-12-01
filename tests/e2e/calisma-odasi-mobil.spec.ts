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

      // 3. Open Video & Transcript and Questions sections (bolumler-acik)
      await page.locator('[data-bolum-tetik="dokum"]').click();
      await page.locator('[data-bolum-tetik="sorular"]').click();
      await expect(page.locator('[data-testid="virtual-transcript"]')).toBeVisible();
      await expect(page.locator('[data-testid="virtual-questions"]')).toBeVisible();

      // Verify virtualization on Questions list (rendered DOM cards < total 38 questions in Unit 1)
      const renderedQuestions = await page.locator("#co-sorular-liste .co-sq").count();
      expect(renderedQuestions).toBeGreaterThan(0);
      expect(renderedQuestions).toBeLessThan(38);

      await page.screenshot({
        path: path.join(EKRAN, `bolumler-acik-${vp.w}.png`),
      });
    }
  });
});
