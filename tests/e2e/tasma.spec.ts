// Overflow audit across 375, 768 and 1280 px viewports on the Home page, Course page and Study Room page.
// Fails if any visible element overflows the viewport right edge or has scrollWidth > clientWidth without
// an intentional horizontal scroll container.
import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const EKRAN = process.env.E2E_EKRAN ?? path.join(os.tmpdir(), "acik-ogretim-e2e", "tasma");
const GENISLIKLER = [
  { w: 375, h: 812 },
  { w: 768, h: 1024 },
  { w: 1280, h: 800 },
] as const;

const SAYFALAR = [
  { ad: "ana-sayfa", yol: "/" },
  {
    ad: "ders-sayfasi",
    yol: "/anadolu-aof/gorsel-iletisim/posthumanist-tasarim-yaklasimlari/",
  },
  {
    ad: "calisma-odasi",
    yol: "/anadolu-aof/gorsel-iletisim/posthumanist-tasarim-yaklasimlari/calisma/",
  },
] as const;

type TasmaBulgusu = {
  etiket: string;
  neden: string;
  scrollWidth: number;
  clientWidth: number;
  right: number;
  viewportWidth: number;
};

async function preparePage(page: Page) {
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

async function tasmalariBul(page: Page): Promise<TasmaBulgusu[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const bulgular: TasmaBulgusu[] = [];

    const etiketYaz = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : "";
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}`
          : "";
      return `${tag}${id}${cls}`;
    };

    const yatayKaydirmaliAtasiVar = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = getComputedStyle(cur);
        if (
          st.overflowX === "auto" ||
          st.overflowX === "scroll" ||
          st.overflowX === "hidden" ||
          st.overflowX === "clip"
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    // 1. Document root check
    const docEl = document.documentElement;
    if (docEl.scrollWidth > docEl.clientWidth + 1) {
      bulgular.push({
        etiket: "html",
        neden: `scrollWidth (${docEl.scrollWidth}) > clientWidth (${docEl.clientWidth})`,
        scrollWidth: docEl.scrollWidth,
        clientWidth: docEl.clientWidth,
        right: docEl.scrollWidth,
        viewportWidth: vw,
      });
    }

    // 2. Walk every element
    const all = document.querySelectorAll("*");
    for (const el of all) {
      if (!(el instanceof HTMLElement)) continue;
      if (el.closest("astro-dev-toolbar")) continue;
      const st = getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
      // Skip screen-reader-only elements
      if (
        el.classList.contains("sr-only") ||
        el.classList.contains("co-gizli") ||
        (el.offsetWidth <= 1 && el.offsetHeight <= 1)
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;

      const kendiYatayKaydirmali = st.overflowX === "auto" || st.overflowX === "scroll";
      const kendiKlip = st.overflowX === "hidden" || st.overflowX === "clip";

      // Right edge beyond viewport (unless inside a horizontal scroll/clip container)
      if (r.right > vw + 1.5 && !yatayKaydirmaliAtasiVar(el)) {
        bulgular.push({
          etiket: etiketYaz(el),
          neden: `right (${Math.round(r.right)}) > viewport (${vw})`,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          right: Math.round(r.right),
          viewportWidth: vw,
        });
        continue;
      }

      // Element's own scrollWidth > clientWidth without intentional overflow-x scroll/auto/hidden/clip
      if (
        !kendiYatayKaydirmali &&
        !kendiKlip &&
        el.clientWidth > 0 &&
        el.scrollWidth > el.clientWidth + 2 &&
        !yatayKaydirmaliAtasiVar(el)
      ) {
        bulgular.push({
          etiket: etiketYaz(el),
          neden: `scrollWidth (${el.scrollWidth}) > clientWidth (${el.clientWidth})`,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          right: Math.round(r.right),
          viewportWidth: vw,
        });
      }
    }

    return bulgular.slice(0, 30);
  });
}

test.describe("Taşma denetimi (375, 768 ve 1280 px)", () => {
  const rapor: Record<string, TasmaBulgusu[]> = {};

  for (const s of SAYFALAR) {
    for (const g of GENISLIKLER) {
      test(`${s.ad} (${g.w} px) taşma olmamalı`, async ({ page }) => {
        await page.setViewportSize({ width: g.w, height: g.h });
        await preparePage(page);
        await page.goto(s.yol, { waitUntil: "domcontentloaded" });

        if (s.ad === "calisma-odasi") {
          await expect(page.locator("#co-unite-baslik")).toBeVisible({ timeout: 20000 });
          await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toBeVisible({
            timeout: 20000,
          });
        } else if (s.ad === "ders-sayfasi") {
          await expect(page.locator("#ders-adi")).toBeVisible({ timeout: 20000 });
        } else {
          await expect(page.locator("h1:visible").first()).toBeVisible({ timeout: 20000 });
        }

        const bulgular = await tasmalariBul(page);
        const anahtar = `${s.ad}-${g.w}`;
        rapor[anahtar] = bulgular;

        fs.mkdirSync(EKRAN, { recursive: true });
        await page.screenshot({ path: path.join(EKRAN, `tasma-${anahtar}.png`) });
        fs.writeFileSync(
          path.join(EKRAN, "tasma-raporu.json"),
          JSON.stringify(rapor, null, 2),
        );

        expect(
          bulgular,
          `${anahtar} taşma bulguları: ${JSON.stringify(bulgular)}`,
        ).toEqual([]);
      });
    }
  }
});
