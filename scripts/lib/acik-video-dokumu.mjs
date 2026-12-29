/** First-party native YouTube sidecars opt into explicit, current-book-only attribution. */
export function acikSahipliVideoDokumu(d, medya, dersKimligi, konuUnite, kapsar) {
  if (d?.konuEslemesi !== "acik") return null; // legacy sidecars unchanged
  const invalid = { gecerli: false, satirlar: [] };
  if (
    d.yayinaUygun !== true || d.sahiplik !== "birinci-taraf" || d.medya !== medya.id ||
    d.videoId !== medya.kaynak || d.ders !== dersKimligi ||
    !Number.isFinite(d.sure) || d.sure <= 0 ||
    (Number.isFinite(medya.sure) && Math.abs(d.sure - medya.sure) > 2) ||
    !Array.isArray(d.satirlar)
  ) return invalid;
  let onceki = -1;
  const satirlar = [];
  for (const b of d.satirlar) {
    if (
      !Number.isFinite(b?.bas) || !Number.isFinite(b?.bit) ||
      b.bas < Math.max(0, onceki) || b.bit <= b.bas || b.bit > d.sure + 2 ||
      typeof b.metin !== "string" || !b.metin.trim()
    ) return invalid;
    onceki = b.bas;
    const u = Number.isInteger(b.unite) && b.unite > 0 && kapsar(medya, b.unite) ? b.unite : null;
    const konu = u !== null && typeof b.konu === "string" && konuUnite.get(b.konu) === u ? b.konu : null;
    satirlar.push({
      i: satirlar.length, bas: b.bas, bit: b.bit, k: b.konusmaci ?? "", m: b.metin,
      konu, g: konu && Number.isFinite(b.guven) ? b.guven : 0, ...(u === null ? {} : { u }),
    });
  }
  // A partial caption file is not a complete timeline just because the metadata matches.
  const tolerans = Math.min(30, Math.max(3, d.sure * 0.05));
  if (!satirlar.length || satirlar[0].bas > tolerans || satirlar.at(-1).bit < d.sure - tolerans) return invalid;
  return { gecerli: true, satirlar };
}
