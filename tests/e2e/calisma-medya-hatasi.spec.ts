import { expect, test } from "@playwright/test";

const url = "/anadolu-aof/felsefe/modern-felsefe-i/calisma/#unite-04/anlatim";

for (const scenario of [{ width: 375, online: true }, { width: 1280, online: false }]) {
  test(`media failure is explained accurately at ${scenario.width}px`, async ({ page }) => {
    await page.setViewportSize({ width: scenario.width, height: 844 });
    await page.addInitScript(online => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online }), scenario.online);
    await page.route("https://www.youtube.com/iframe_api", route => route.fulfill({
      contentType: "application/javascript",
      body: `window.YT = {Player: function(_, opts) {
        setTimeout(() => opts.events.onError({data: 101}), 20);
        return {getCurrentTime:()=>0, seekTo:()=>{}, playVideo:()=>{}, pauseVideo:()=>{}, getPlayerState:()=>-1, setPlaybackRate:()=>{}, getPlaybackRate:()=>1, cueVideoById:()=>{}, loadVideoById:()=>{}};
      }}; window.onYouTubeIframeAPIReady?.();`,
    }));
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const status = page.locator("#co-bildirim");
    await expect(status).toBeVisible({ timeout: 20000 });
    if (scenario.online) {
      await expect(status).toContainText("Video şu anda oynatılamadı");
      await expect(status).not.toContainText("İnternet bağlantısı yok");
      await expect(status.getByRole("link", { name: "YouTube’da aç" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=1250L9CD2Fg");
    } else {
      await expect(status).toContainText("İnternet bağlantısı yok");
      await expect(status.locator("#co-bildirim-youtube")).toBeHidden();
    }
    await expect(page.locator("#co-unite-baslik")).toContainText("Ünite 4");
    await expect(page.locator("#co-ak-liste .co-ak-blok").first()).toBeVisible();
  });
}
