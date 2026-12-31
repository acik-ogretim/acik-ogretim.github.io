// Shared preference binding: imported once from Layout, including pages without controls.
import { UNIVERSITE_YILDIZ_ANAHTARI, universiteYildizlari, universiteYildizDegistir, favorilerOnce } from "../lib/universite-yildiz";
  let liste = universiteYildizlari();
  const gruplar = [...document.querySelectorAll<HTMLElement>("[data-uni-sirala]")].map((el) => ({
    el, items: [...el.querySelectorAll<HTMLElement>(":scope > [data-uni-sira]")],
  }));
  const guncelle = () => {
    for (const kutu of document.querySelectorAll<HTMLInputElement>("[data-uni-favori]")) kutu.checked = liste.includes(kutu.dataset.uniFavori ?? "");
    for (const {el, items} of gruplar) {
      const sira = favorilerOnce(items, (x) => x.dataset.uniSira ?? "", liste);
      if (sira.some((item, i) => item !== el.children[i])) for (const item of sira) el.append(item);
    }
  };
  for (const kutu of document.querySelectorAll<HTMLInputElement>("[data-uni-favori]")) {
    kutu.addEventListener("change", () => {
      liste = universiteYildizDegistir(liste, kutu.dataset.uniFavori ?? "", kutu.checked);
      try { localStorage.setItem(UNIVERSITE_YILDIZ_ANAHTARI, JSON.stringify(liste)); } catch { /* page-only preference */ }
      guncelle();
    });
  }
  window.addEventListener("storage", (e) => {
    if (e.key === UNIVERSITE_YILDIZ_ANAHTARI || e.key === null) { liste = universiteYildizlari(); guncelle(); }
  });
  guncelle();
