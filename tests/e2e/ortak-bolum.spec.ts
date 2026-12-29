import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const EKRAN = process.env.E2E_EKRAN ?? path.join(os.tmpdir(), 'acik-ogretim-e2e');

test.describe('Ortak Dersler bölümü ve geri bağlantısı', () => {
  for (const vp of [
    { ad: '390', width: 390, height: 844 },
    { ad: '1280', width: 1280, height: 800 },
  ]) {
    test(`${vp.ad}px: üniversite listesinde Ortak Dersler, bölüm bağlantısı ve geri bağlantısı`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.addInitScript(() => {
        localStorage.setItem('tur-goruldu', '1');
        localStorage.setItem('uyari-kapali', '1');
        document.addEventListener('DOMContentLoaded', () => {
          const s = document.createElement('style');
          s.textContent = 'astro-dev-toolbar{display:none!important}';
          document.head.append(s);
        });
      });

      fs.mkdirSync(EKRAN, { recursive: true });

      // 1. University page lists Ortak Dersler
      await page.goto('/anadolu-aof');
      const ortakCard = page.locator('[data-testid="dept-card-ortak"]');
      await expect(ortakCard).toBeVisible();
      await expect(ortakCard.locator('a')).toHaveAttribute('href', '/anadolu-aof/ortak');
      await page.screenshot({ path: path.join(EKRAN, `ortak-uni-${vp.ad}.png`) });

      // 2. Ortak Dersler page shows shared compulsory courses
      await page.goto('/anadolu-aof/ortak');
      await expect(page.locator('[data-testid="course-card-turk-dili-i"]')).toBeVisible();
      await expect(page.locator('[data-testid="course-card-ataturk-ilkeleri-ve-inkilap-tarihi-i"]')).toBeVisible();
      await expect(page.locator('[data-testid="course-card-ingilizce-i"]')).toBeVisible();
      await page.screenshot({ path: path.join(EKRAN, `ortak-liste-${vp.ad}.png`) });

      // 3. Adalet links 6+ shared courses to /ortak?bolum=adalet, and 2-program courses to /adalet/<course>
      await page.goto('/anadolu-aof/adalet');
      await expect(page.locator('[data-testid="course-card-turk-dili-i"] a')).toHaveAttribute(
        'href',
        '/anadolu-aof/ortak/turk-dili-i?bolum=adalet',
      );
      await expect(page.locator('[data-testid="course-card-idare-hukukuna-giris"] a')).toHaveAttribute(
        'href',
        '/anadolu-aof/adalet/idare-hukukuna-giris',
      );

      // 4. Opening the shared course from Adalet preserves Adalet as back link and carries ?bolum=adalet to subpages
      await page.goto('/anadolu-aof/ortak/turk-dili-i?bolum=adalet');
      await page.waitForFunction(() => !!(window as unknown as { quizPlayer?: { calisma?: unknown } }).quizPlayer?.calisma);
      await expect(page.locator('a[data-geri-bolum]').first()).toHaveAttribute('href', '/anadolu-aof/adalet');
      if (vp.width >= 768) {
        await expect(page.locator('a[data-geri-bolum]').first()).toBeVisible();
        await expect(page.locator('a[data-geri-bolum]').first()).toHaveText('Adalet');
      } else {
        const mobilGeri = page.locator('header[aria-label="Ders çubuğu"] a[aria-label="Geri: Adalet"]');
        await expect(mobilGeri).toBeVisible({ timeout: 15000 });
        await expect(mobilGeri).toHaveAttribute('href', '/anadolu-aof/adalet');
      }
      await expect(page.locator('a[data-materyaller]')).toHaveAttribute(
        'href',
        '/anadolu-aof/ortak/turk-dili-i/materyaller?bolum=adalet',
      );
      await expect(page.locator('a[data-ders-anlatimi]')).toHaveAttribute(
        'href',
        '/anadolu-aof/ortak/turk-dili-i/calisma/?bolum=adalet',
      );
      await expect(page.locator('.question-card').first()).toBeVisible();
      await page.screenshot({ path: path.join(EKRAN, `ortak-ders-${vp.ad}.png`) });
    });
  }
});
