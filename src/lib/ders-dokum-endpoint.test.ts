import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getStaticPaths } from "../pages/ders/[university]/[course]/medya/[media].json.ts";
import { courseMediaWithTranscripts, transcriptFiles } from "./ders-medyasi";

describe("actual public transcript route inventory", () => {
  it("publishes only exact verified course media and same bytes as the offline index source", async () => {
    const paths = await getStaticPaths();
    const one = paths.find(p => p.params.university === "ataturk-aof" && p.params.course === "sosyal-hizmet-bilimine-giris" && p.params.media === "youtube-JTEzQ7ke1cI");
    expect(one).toBeDefined();
    const same = transcriptFiles(await courseMediaWithTranscripts("ataturk-aof", "sosyal-hizmet-bilimine-giris")).find(x=>x.mediaId===one!.params.media);
    expect(one!.props.body).toBe(same?.metin);
    const rows = JSON.parse(one!.props.body);
    expect(rows).toHaveLength(168);
    expect(Object.keys(rows[0])).toEqual(["sec","title"]);
    expect(paths.some(p=>p.params.university==="anadolu-aof"&&p.params.course==="iletisime-giris"&&p.params.media==="youtube-tSGjfpnvTTk")).toBe(false);
    expect(paths.some(p=>p.params.university==="auzef"&&p.params.course==="anne-baba-egitimi"&&p.params.media==="youtube-dNzbBi79gQg")).toBe(false);
    expect(paths.some(p=>p.params.university==="ataturk-aof"&&p.params.course==="sosyoloji"&&p.params.media==="youtube-1CsJ2AeNWws")).toBe(false);
    expect(new Set(paths.map(x=>Object.values(x.params).join("/"))).size).toBe(paths.length);
  });
});

it("uses a distinct audio route and identical package projection without exposing invalid audio", async () => {
  const paths = await getStaticPaths();
  const exact = paths.find(p => p.params.university === "ataturk-aof" && p.params.course === "genel-sanat-tarihi" && p.params.media === "ses-uzun-unite-01");
  expect(exact).toBeDefined();
  const full = await courseMediaWithTranscripts("ataturk-aof", "genel-sanat-tarihi");
  const audio = full.audios.find(a => a.transcriptId === "ses-uzun-unite-01");
  expect(audio?.src).toContain("/ata-aof/genel-sanat-tarihi/uzun/unite-01.mp3");
  expect(audio?.transcript).toHaveLength(143);
  expect(exact!.props.body).toBe(transcriptFiles(full).find(x => x.mediaId === "ses-uzun-unite-01")?.metin);
  expect(paths.some(p => p.params.university === "ataturk-aof" && p.params.course === "psikoloji" && p.params.media === "ses-uzun-unite-01")).toBe(false);
  expect(paths.some(p => p.params.university === "auzef" && p.params.course === "cocuklukta-beyin-gelisimi" && p.params.media.startsWith("ses-"))).toBe(false);
});

it("publishes all eight newly recovered video transcripts", async () => {
  const paths = await getStaticPaths();
  for (const id of ["6KUfRxufz8E", "6tW01nhCgFc", "FSvc29mmbnM", "QbHPrNYjNxA", "XmZkgLJugos", "sgPGBunJNYE", "uCiaC6irkHI", "y5JueOGVei4"]) {
    expect(paths.some(p => p.params.media === `youtube-${id}`), id).toBe(true);
  }
  expect(paths.some(p => p.params.media === "youtube-vPk6-7HQDkY")).toBe(true);
  expect(paths.some(p => p.params.media === "youtube-7FEWJx0QzaU")).toBe(false);
});

it("every audio proof in the existing contracts has a public audio-only endpoint", async () => {
  const root = "data/calisma-odasi-medya";
  const expected = readdirSync(root).filter(f => f.endsWith(".json")).flatMap(f => {
    const contract = JSON.parse(readFileSync(join(root, f), "utf8"));
    return (contract.medyalar ?? []).filter((m: { tur?: string; dokumKaniti?: unknown }) => m.tur === "ses" && m.dokumKaniti)
      .map((m: { id: string }) => `${contract.uni}/${contract.ders}/ses-${m.id}`);
  });
  const paths = new Set((await getStaticPaths()).map(p => `${p.params.university}/${p.params.course}/${p.params.media}`));
  expect(expected.length).toBeGreaterThan(0);
  expect(expected.filter((key: string) => !paths.has(key))).toEqual([]);
});

it("reuses exact owned legacy transcript pointers without duplicate files", async () => {
  const media = await courseMediaWithTranscripts("auzef", "cocuklukta-yabanci-dil-olarak-turkce-ogretimi");
  expect(media.videos.find(v => v.id === "-kGcQMR_SB8")?.transcript).toHaveLength(450);
  expect(media.videos.find(v => v.id === "RWIiYVSh4H0")?.transcript).toHaveLength(504);
  const paths = await getStaticPaths();
  expect(paths.some(p => p.params.media === "youtube--kGcQMR_SB8")).toBe(true);
  expect(paths.some(p => p.params.media === "youtube-RWIiYVSh4H0")).toBe(true);
});

it("publishes recovered exact production transcripts but retains the bad duration hold", async () => {
  const paths = new Set((await getStaticPaths()).map(p => `${p.params.university}/${p.params.course}/${p.params.media}`));
  for (const id of ["02", "04", "05", "07"]) expect(paths.has(`ataturk-aof/psikoloji/ses-uzun-unite-${id}`)).toBe(true);
  expect(paths.has("ataturk-aof/psikoloji/ses-uzun-unite-01")).toBe(false);
  expect(paths.has("ataturk-aof/hukukun-temel-kavramlari/ses-uzun-unite-07")).toBe(true);
  expect(paths.has("auzef/anne-baba-egitimi/ses-e7a79308c07e-unite-01-05-ozel-ozet-podcast")).toBe(true);
});
