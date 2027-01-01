// Shared preference binding: imported once from Layout, including pages without controls.
import { UNIVERSITE_YILDIZ_ANAHTARI, universiteYildizlari, universiteYildizDegistir, favorilerOnce } from "../lib/universite-yildiz";
  let liste = universiteYildizlari();
  const gruplar = [...document.querySelectorAll<HTMLElement>("[data-uni-sirala]")].map((el) => ({
    el, items: [...el.querySelectorAll<HTMLElement>(":scope > [data-uni-sira]")],
  }));
  const guncelle = () => {
    for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>("[data-uni-favori]")) {
      const selected = liste.includes(control.dataset.uniFavori ?? "");
      if (control instanceof HTMLInputElement) control.checked = selected;
      else {
        control.setAttribute("aria-pressed", String(selected));
        control.title = selected ? "Favorilerden çıkar" : "Favorilere ekle";
      }
    }
    for (const {el, items} of gruplar) {
      const sira = favorilerOnce(items, (x) => x.dataset.uniSira ?? "", liste);
      if (sira.some((item, i) => item !== el.children[i])) for (const item of sira) el.append(item);
    }
  };
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement>("[data-uni-favori]")) {
    const update = () => {
      const id=control.dataset.uniFavori ?? "";
      if(!id)return;
      const selected=control instanceof HTMLInputElement ? control.checked : !liste.includes(id);
      liste=universiteYildizDegistir(liste,id,selected);
      try { localStorage.setItem(UNIVERSITE_YILDIZ_ANAHTARI, JSON.stringify(liste)); } catch { /* page-only preference */ }
      guncelle();
      // Reordering moves the card in the DOM, restore keyboard focus to this same button.
      if(control instanceof HTMLButtonElement)control.focus({preventScroll:true});
    };
    control.addEventListener(control instanceof HTMLInputElement?"change":"click",update);
  }
  window.addEventListener("storage", (e) => {
    if (e.key === UNIVERSITE_YILDIZ_ANAHTARI || e.key === null) { liste = universiteYildizlari(); guncelle(); }
  });
  guncelle();
