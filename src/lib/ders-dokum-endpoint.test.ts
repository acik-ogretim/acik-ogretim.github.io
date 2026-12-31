import { describe, expect, it } from "vitest";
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
