// Live study room check: the published site shows each sample course with a timed video transcript and written topic
// explanations (Zeki, 23 Nov 2026: "gerekli derslerin konu anlatımları ve videoları sisteme entegre edilmemiş").
// Runs on demand against CANLI_URL, never against the dev server:
//   CANLI_URL=https://acik-ogretim.github.io npx playwright test -c playwright.canli.config.ts
// Screenshots go to E2E_EKRAN (default <tmp>/acik-ogretim-e2e/canli); they are evidence, not baselines, and live in Drive.
import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANLI = (process.env.CANLI_URL ?? '').replace(/\/$/, '');
const EKRAN = process.env.E2E_EKRAN ?? path.join(os.tmpdir(), 'acik-ogretim-e2e', 'canli');
const DERSLER = [
  { ad: 'sosyolojiye-giris', yol: '/ataturk-aof/cocuk-gelisimi-lisans/sosyolojiye-giris/calisma/', dokumVar: true },
  { ad: 'posthumanist-tasarim-yaklasimlari', yol: '/anadolu-aof/gorsel-iletisim/posthumanist-tasarim-yaklasimlari/calisma/', dokumVar: true },
  { ad: 'anne-baba-egitimi', yol: '/auzef/cocuk-gelisimi/anne-baba-egitimi/calisma/', dokumVar: false },
];

test.skip(!CANLI, 'live check runs on demand with CANLI_URL (playwright.canli.config.ts)');

for (const d of DERSLER) {
  test(`çalışma odası canlı: ${d.ad}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('tur-goruldu', '1');
      localStorage.setItem('uyari-kapali', '1');
    });
    await page.goto(CANLI + d.yol, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#co-video-capa')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#co-ak-liste .co-ak-blok').first()).toBeVisible({ timeout: 30000 });
    expect(await page.locator('#co-bolum-anlatim .co-ak-metin .co-kavram').count()).toBeGreaterThan(0);
    if (d.dokumVar) {
      await page.locator('[data-sekme="dokum"]').click();
      await expect(page.locator('#co-dokum .co-satir').first()).toBeVisible({ timeout: 15000 });
      expect(await page.locator('#co-dokum .co-satir').count()).toBeGreaterThan(10);
    } else {
      await page.locator('[data-sekme="sorular"]').click();
      await expect(page.locator('#co-bolum-sorular')).toBeVisible({ timeout: 15000 });
    }
    fs.mkdirSync(EKRAN, { recursive: true });
    await page.screenshot({ path: path.join(EKRAN, `${d.ad}-${test.info().project.name}.png`) });
  });
}
