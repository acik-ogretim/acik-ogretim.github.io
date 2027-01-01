// Academic calendar: one data file (official dates), pure helpers shared by the pages and their client scripts.
import veri from "../data/academic-calendar.json";

export type Tur = "sinav" | "kayit" | "diger";
export const TAKVIM_TUR_ADI: Record<Tur, string> = { sinav: "Sınav", kayit: "Kayıt", diger: "Diğer" };
export interface Etkinlik {
  ad: string;
  bas: string;
  son: string;
  tur: Tur;
}
export interface Takvim {
  uni: string;
  ad: string;
  kaynak: string;
  alindi: string;
  not?: string;
  baglantilar: [string, string][];
  etkinlikler: Etkinlik[];
}

export const turBul = (grup: string, ad: string): Tur =>
  grup === "Sınavlar" ? "sinav" : grup === "Kayıt" || /kayıt|kaydı|ders seçimi|ekle-sil/i.test(ad) ? "kayit" : "diger";

export const AKADEMIK_YIL: string = veri.year;

export const TAKVIMLER: Takvim[] = veri.calendars.map((c) => ({
  uni: c.university,
  ad: c.name,
  kaynak: c.source,
  alindi: c.retrievedAt,
  not: "note" in c ? (c.note as string) : undefined,
  baglantilar: c.links as [string, string][],
  etkinlikler: c.groups
    .flatMap((g) => g.events.map(([ad, bas, son]) => ({ ad, bas, son: son ?? bas, tur: turBul(g.title, ad) })))
    .sort((a, b) => a.bas.localeCompare(b.bas) || a.son.localeCompare(b.son)),
}));

const GUN = 86_400_000;
const tarih = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const gunFarki = (ilk: string, son: string) => Math.round((tarih(son).getTime() - tarih(ilk).getTime()) / GUN);

/** Today in Turkey as YYYY-MM-DD: the dates are Turkish calendar days whatever the device's zone is. */
export const bugun = (an = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(an);

// The registration every enrolled student has to do; amnesty, transfer and new-admission rows stay in the list only
const DONEM_KAYDI = /kayıt yenileme|ders kaydı|ders seçimi/i;

/** Default view for continuing students. Special admission, summer school and graduation remain in the full calendar. */
export const onemliEtkinlik = (e: Pick<Etkinlik, "ad" | "tur">): boolean => {
  const ad = e.ad.toLocaleLowerCase("tr-TR");
  if (/yaz okulu|mezuniyet|yatay geçiş|dikey geçiş|uluslararası|ikinci üniversite|af başvurusu|af kaydı/.test(ad)) return false;
  return e.tur === "sinav" || DONEM_KAYDI.test(ad) ||
    /sınav(?:ı)? (?:merkez(?:i)? tercihi|giriş belgesi|sonuç(?:ları)?|sonucu)/.test(ad);
};

/** The running or next event of a kind; an ongoing one sorts first because it started earlier. */
export const siradaki = (etkinlikler: Etkinlik[], tur: Tur, gun: string) =>
  etkinlikler.find((e) => e.tur === tur && e.son >= gun && (tur !== "kayit" || DONEM_KAYDI.test(e.ad)));

const bicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const gunAdi = new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" });
export const tarihAraligi = (e: Etkinlik) =>
  e.son === e.bas ? bicim.format(tarih(e.bas)) : bicim.formatRange(tarih(e.bas), tarih(e.son));

/** Calendar day is inclusive on both ends; a running range belongs to 'devam'. */
export const etkinlikDurumu = (e: Pick<Etkinlik, "bas" | "son">, gun: string): "devam" | "yaklasan" | "gecmis" =>
  e.son < gun ? "gecmis" : e.bas > gun ? "yaklasan" : "devam";

/** Compact calendar tile; cross-month/year ranges retain both endpoints. */
export function tarihRozeti(e: Pick<Etkinlik, "bas" | "son">): { gun: string; ay: string } {
  const bas = tarih(e.bas), son = tarih(e.son);
  const ay = new Intl.DateTimeFormat("tr-TR", { month: "short", timeZone: "UTC" });
  const ayniAy = e.bas.slice(0, 7) === e.son.slice(0, 7);
  if (ayniAy) return { gun: e.bas === e.son ? String(bas.getUTCDate()) : `${bas.getUTCDate()}–${son.getUTCDate()}`, ay: new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(bas) };
  const farkliYil = bas.getUTCFullYear() !== son.getUTCFullYear();
  const ucu = (d: Date) => `${d.getUTCDate()} ${ay.format(d)}${farkliYil ? " " + d.getUTCFullYear() : ""}`;
  return { gun: ucu(bas), ay: ucu(son) };
}

/** The tile already shows day/month, and both years for a cross-year interval. */
export const rozetDisiYil = (e: Pick<Etkinlik, "bas" | "son">): string =>
  e.bas.slice(0, 4) === e.son.slice(0, 4) ? e.bas.slice(0, 4) : "";

/** Weekday for one or two day events ("Cumartesi-Pazar"), length for longer ones ("15 gün"). */
export const sureMetni = (e: Etkinlik) => {
  const n = gunFarki(e.bas, e.son) + 1;
  if (n > 2) return `${n} gün`;
  return n === 1 ? gunAdi.format(tarih(e.bas)) : `${gunAdi.format(tarih(e.bas))}-${gunAdi.format(tarih(e.son))}`;
};

/** "12 gün kaldı", "Bugün" or, for a period already running, how long it stays open. */
export const kalanMetni = (e: Etkinlik, gun: string) => {
  if (e.bas > gun) {
    const n = gunFarki(gun, e.bas);
    return n === 1 ? "Yarın" : `${n} gün kaldı`;
  }
  const n = gunFarki(gun, e.son);
  return n === 0 ? "Bugün" : `Sürüyor, ${n} gün sonra biter`;
};

const icsMetni = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`);
const icsGun = (iso: string, ek = 0) => new Date(tarih(iso).getTime() + ek * GUN).toISOString().slice(0, 10).replaceAll("-", "");

/** All-day events; DTEND is exclusive, so it is the day after the last one. */
export const ics = (etkinlikler: Etkinlik[], okul: string, an = new Date()) => {
  const damga = `${an.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AOF Portal//Akademik Takvim//TR",
    ...etkinlikler.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(`${okul}-${e.ad}`)}-${icsGun(e.bas)}@acik-ogretim.github.io`,
      `DTSTAMP:${damga}`,
      `DTSTART;VALUE=DATE:${icsGun(e.bas)}`,
      `DTEND;VALUE=DATE:${icsGun(e.son, 1)}`,
      `SUMMARY:${icsMetni(`${okul}: ${e.ad}`)}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
};
