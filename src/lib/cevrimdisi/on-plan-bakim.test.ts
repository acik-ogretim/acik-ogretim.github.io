import { describe, expect, it, vi } from "vitest";
import { bakimPlanlayici } from "./on-plan-bakim";

describe("foreground offline maintenance", () => {
  it("reconnects while hidden, then retries once in a safe visible page without a manual refresh", async () => {
    let uygun = false, guvenli = false, zamani = false;
    const sira: (() => void)[] = [];
    const calis = vi.fn(async () => {}), unut = vi.fn(), basladi = vi.fn();
    const plan = bakimPlanlayici({ uygun: () => uygun, zamani: () => zamani, unut, bosta: (i) => sira.push(i), guvenli: async () => guvenli, basladi, calis, hata: vi.fn() });
    plan(true); expect(sira).toHaveLength(0); expect(unut).toHaveBeenCalledTimes(1);
    uygun = true; guvenli = true; plan(false); plan(false);
    expect(sira).toHaveLength(1); sira.shift()!();
    await vi.waitFor(() => expect(calis).toHaveBeenCalledTimes(1));
    expect(basladi).toHaveBeenCalledTimes(1);
  });

  it("refreshes version badges but never downloads on an active quiz or another window", async () => {
    const sira: (() => void)[] = [], calis = vi.fn(async () => {}), unut = vi.fn(), basladi = vi.fn(), guvenli = vi.fn(async () => false);
    const plan = bakimPlanlayici({ uygun: () => true, zamani: () => true, unut, bosta: (i) => sira.push(i), guvenli, basladi, calis, hata: vi.fn() });
    plan(true); sira.shift()!(); await vi.waitFor(() => expect(guvenli).toHaveBeenCalledTimes(1));
    expect(unut).toHaveBeenCalledTimes(1); expect(calis).not.toHaveBeenCalled(); expect(basladi).not.toHaveBeenCalled();
  });
});
