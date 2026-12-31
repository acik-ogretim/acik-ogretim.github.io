// Book PDFs print unit headings in capitals ("DİL TÜRLERİ"); show them in title case. Turkish casing
// only when a Turkish capital is present, so foreign courses keep English rules (8 Dec 2026).
const KUCUK_TR = new Set(["ve", "ile", "ya", "da", "de", "veya", "ki", "mi"]);
const KUCUK_EN = new Set(["a", "an", "and", "the", "of", "in", "on", "for", "to", "with", "or", "at", "by"]);
export function buyukHarfiDuzelt(metin) {
  if (!metin || /\p{Ll}/u.test(metin)) return metin;
  const tr = /[ÇĞİÖŞÜ]/u.test(metin);
  const yer = tr ? "tr-TR" : "en-US";
  const kucuk = tr ? KUCUK_TR : KUCUK_EN;
  return metin.toLocaleLowerCase(yer).replace(/\p{L}+/gu, (w, i, s) =>
    s[i - 1] === "’" || s[i - 1] === "'" || (i > 0 && kucuk.has(w)) ? w : w[0].toLocaleUpperCase(yer) + w.slice(1),
  );
}
export const topicDisplayTitle = (title) => buyukHarfiDuzelt(title.replace(/^\d+\.\d+(?:\.\d+)*\.?\s+(?=\S)/, ""));
// These transformations are shared by room packaging and written authoring.
const tr = (s) => s.toLocaleLowerCase("tr");
export function normalizeRoomTopics(input) {
  const konuListesi = input.map(k => ({ ...k }));
  // Book headings split over multiple lines become separate topics ("1.2 ... VE" + "1.3 ANLAMAK" or 3+ parts);
  // empty "Özet (devamı)" topics and textless leaf stubs (diagram/table/speaker labels from PDF extraction) carry nothing.
  // Merge into the neighbour topic and drop the empty leaf stubs while keeping parent heading nodes (topics with children).
  // Ids stay as they are (questions, transcripts and records are keyed by them); only printed number (goster) is renumbered.
  const bosluk = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const doluKonu = (k) => Boolean(bosluk(k.metin) || bosluk(k.html) || bosluk(k.anlatim) || k.gorsel);
  const ustDal = (no) => (no.includes(".") ? no.slice(0, no.lastIndexOf(".")) : "");
  const takma = new Map();
  for (let i = 0; i < konuListesi.length; i++) {
    const a = konuListesi[i];
    const govde = bosluk(a.metin);
    if (!a.calisma && !a.gorsel && govde) {
      let eslesenSon = -1;
      for (let j = i + 1; j < Math.min(konuListesi.length, i + 6); j++) {
        if (konuListesi[j].unite !== a.unite) break;
        const parcalar = konuListesi.slice(i, j + 1);
        const araBos = parcalar.slice(1, -1).every((x) => !doluKonu(x) && !x.calisma);
        if (!araBos) break;
        if (govde === bosluk(parcalar.map((x) => x.baslik).join(" "))) {
          eslesenSon = j;
          break;
        }
      }
      if (eslesenSon > i) {
        const hedef = konuListesi[eslesenSon];
        hedef.baslik = govde;
        for (let k = i; k < eslesenSon; k++) takma.set(konuListesi[k].no, hedef.no);
        i = eslesenSon;
        continue;
      }
    }
    if (!doluKonu(a) && !a.calisma && /^özet\s*\(?\s*devamı\s*\)?$/i.test(bosluk(a.baslik))) {
      takma.set(a.no, konuListesi[i - 1]?.no ?? a.no);
    }
  }
  let degisti = true;
  while (degisti) {
    degisti = false;
    const aktif = konuListesi.filter((k) => !takma.has(k.no));
    for (let idx = 0; idx < aktif.length; idx++) {
      const a = aktif[idx];
      if (doluKonu(a)) continue;
      if (aktif.some((x) => x.no.startsWith(a.no + "."))) continue; // parent heading node: keep
      const aDal = ustDal(a.no);
      const ayniUnite = (x) => x.unite === a.unite && x.no !== a.no && doluKonu(x);
      const sonrakiKardes = aktif.slice(idx + 1).find((x) => ayniUnite(x) && ustDal(x.no) === aDal);
      const ebeveyn = aDal ? aktif.find((x) => ayniUnite(x) && x.no === aDal) : null;
      const oncekiKardes = [...aktif.slice(0, idx)].reverse().find((x) => ayniUnite(x) && ustDal(x.no) === aDal);
      const sonrakiDolu = aktif.slice(idx + 1).find(ayniUnite);
      const oncekiDolu = [...aktif.slice(0, idx)].reverse().find(ayniUnite);
      const hedef = sonrakiKardes ?? ebeveyn ?? oncekiKardes ?? sonrakiDolu ?? oncekiDolu;
      if (!hedef) continue;
      if (
        hedef === sonrakiKardes &&
        aktif[idx + 1] === sonrakiKardes &&
        /^çeviri\b/i.test(bosluk(a.baslik)) &&
        !tr(sonrakiKardes.baslik).includes("çeviri")
      ) {
        sonrakiKardes.baslik = `${bosluk(a.baslik)}: ${sonrakiKardes.baslik}`;
      }
      if (!hedef.calisma && a.calisma) hedef.calisma = a.calisma;
      takma.set(a.no, hedef.no);
      degisti = true;
    }
  }
  for (const [k, v] of takma) {
    let cur = v;
    const goruldu = new Set([k]);
    while (takma.has(cur) && !goruldu.has(cur)) {
      goruldu.add(cur);
      cur = takma.get(cur);
    }
    takma.set(k, cur);
  }
  for (let i = konuListesi.length - 1; i >= 0; i--) if (takma.has(konuListesi[i].no)) konuListesi.splice(i, 1);
  const sayac = new Map();
  for (const k of konuListesi) {
    k.baslik = topicDisplayTitle(k.baslik);
    const derinlik = k.no.split(".").length;
    const say = sayac.get(k.unite) ?? [];
    say.length = Math.max(say.length, derinlik);
    say[derinlik - 1] = (say[derinlik - 1] ?? 0) + 1;
    for (let d = derinlik; d < say.length; d++) say[d] = 0;
    sayac.set(k.unite, say);
    k.goster = [k.unite, ...Array.from(say.slice(1, derinlik), (n) => n || 1)].join("."); // Array.from fills holes left by skipped levels
  }
  return { topics: konuListesi, aliases: takma };
}

const RED_ANLATIM_RE =
  /^\s*(?:verilen|sağlanan|paylaşılan|bu görevi?|mevcut\s+(?:girdi|kaynak))[^\n]{0,260}(?:mümkün değildir|yerine getirileme|tamamlanamama|oluşturulamama|hazırlanamama|bulunmamakta|bulunmadığı|bulunmuyor|yeterli değildir|eksiksiz\s+öğrenebileceği)/i;
// Only unbound legacy text can influence pre-normalization, never new bound content.
export function eligibleLegacyRoomNarration(record, topic, lookup) {
  if (record?._provenance?.[topic.no]) return { status: "bound" };
  const result = lookup(record, { ...topic, baslik: topicDisplayTitle(topic.baslik) });
  return result.text && RED_ANLATIM_RE.test(result.text) ? { ...result, text: undefined } : result;
}
export function isRejectedRoomNarration(text) { return RED_ANLATIM_RE.test(text); }
