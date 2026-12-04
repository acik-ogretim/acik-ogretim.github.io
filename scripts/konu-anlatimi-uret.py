#!/usr/bin/env python3
"""Written topic explanations (konu anlatımı) for the study room, one Gemini call per topic.

Usage: python3 scripts/konu-anlatimi-uret.py <ders> [--konu 1.3.1 ...] [--paralel 12]
Sources per topic: the book text and the long narration lines labelled with the topic (both from
src/data/calisma-odasi/<ders>.json). Output: data/calisma-odasi/anlatim/<ders>.json, {no: markdown}.
Topics already in the output are skipped, so a rerun only pays for missing ones; pass --konu to redo some.
"""
import argparse
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
MODEL = "gemini-4-hydrogen"
ATLA = re.compile(r"^(değerlendirme soruları|yararlanılan kaynaklar|yararlanılan ve önerilen kaynaklar|kaynakça|özet|özet \(devamı\))$", re.I)

ISTEM = """Sen bir üniversite dersinin konu anlatımını yazan deneyimli bir öğretim elemanısın. Ders: {ders}. Konu: {no} {baslik}.
Aşağıda bu konunun ders kitabındaki metni ve aynı konunun sesli anlatımından alınmış konuşma dökümü var.
Görev: sınava hazırlanan bir öğrencinin yalnız bunu okuyarak konuyu eksiksiz öğrenebileceği yazılı bir konu anlatımı yaz.

Kurallar:
- Kitaptaki bütün bilgileri kapsa: tanımlar, kişiler ve görüşleri, tarihler, sınıflandırmalar, örnekler, karşılaştırmalar. Sınavda sorulabilecek hiçbir ayrıntıyı atlama.
- Uzunluğu içerik belirler: kısa konu 2 paragraf, uzun konu 8 ile 12 paragraf olabilir. Kitap metnini kısaltıp özetlemek yerine açıklayarak anlat. Kitap metni yaklaşık {kitap_sozcuk} sözcük; anlatım bundan kısa olmasın.
- Kitapta ve dökümde olmayan bilgi, sayı, tarih ya da alıntı ekleme. Döküm yalnız açıklama ve örnek için kaynaktır; konuşma biçimini, soru-cevabı ve konuşmacı adlarını alma.
- Düzgün biçimlendirilmiş bir ders notu gibi yaz (Markdown): konu uzunsa "### " ile 2-5 alt başlık aç; tanımlanan kavramı ve kişi adını ilk geçtiği yerde **kalın** yaz; türler, aşamalar, özellikler, ilkeler gibi sayılabilen şeyleri "- " ya da "1. " listesiyle ver (her madde bir iki cümle açıklama taşısın); geri kalanı kısa paragraflarla anlat. Bir paragraf tek bir fikri işlesin. Konu başlığını tekrar yazma, tablo ve emoji kullanma.
- Doğal, akıcı Türkçe kullan: cümle sonlarını çeşitlendir, her cümleyi "-dır/-maktadır" ile bitirme, "bu bölümde", "sonuç olarak", "özetle", "önemlidir" gibi kalıp ve geçiş cümleleri kullanma. Uzun tire ve orta tire kullanma.
- Okura süreç ya da iç ses anlatma: "bu bölümde", "bu sayfada", "aşağıdaki", "derste", "canlı derste", "hoca şöyle dedi", "kitapta şöyle geçer", "ele alınan" gibi ders, kitap ya da sayfa üzerine konuşan cümleler yazma. Bilgiyi doğrudan ve konunun kendisi olarak anlat; sesli anlatımdaki konuşmacıya ya da dersin hocasına bilgi atfetme. Kitabın yazarına ya da editörüne yalnız bir görüşü ya da tanımı onun adıyla vermek gerekirse atıf yap.
- Yalnız Markdown metni döndür; başına ya da sonuna açıklama, kod bloğu çiti yazma.

KİTAP METNİ:
{kitap}

SESLİ ANLATIM DÖKÜMÜ:
{dokum}
"""

YAPILI_ISTEM = """Sen bir üniversite dersinin konu anlatımını yazan deneyimli bir öğretim elemanısın. Ders: {ders}. Konu: {no} {baslik}.
Aşağıda bu konunun ders kitabındaki metni, aynı konunun sesli anlatımından alınmış konuşma dökümü ve şu an sitede yayımlanan anlatım var.
Görev: yayımlanan anlatımı, aşağıdaki yapıda ve daha zengin biçimde yeniden yaz. Sınava hazırlanan öğrenci yalnız bunu okuyarak konuyu öğrenebilmeli.

Başlıklar (tam bu adlarla, bu sırayla, "### " ile). Bir başlığın dayanağı kitapta ya da dökümde yoksa o başlığı hiç yazma; boş ya da uydurma bölüm olmasın:
### Tanım
Kavramın kitaptaki tanımı ve kapsamı. Kavram ya da kişi adını ilk geçtiği yerde **kalın** yaz.
### Neden önemli
Kavramın tasarım pratiğinde ya da kimlik çalışmasında neyi değiştirdiğini, kitabın gerekçesiyle anlat.
### Örnek
Gerçek kurum, marka ya da vakadan somut örnek. Yalnız kitapta ya da dökümde geçen örneği kullan; ad, tarih ve sayıyı değiştirme.
### Sık yapılan hata
Kitabın uyardığı ya da kitaptaki ayrımdan çıkan yanlış anlama ya da uygulama hatası (ör. logoyu markanın tamamı sanmak). Tek hata, kısa.
### Kendini yokla
Tam bu biçimde bir soru ve cevabı (cevap sitede tıklayınca açılacak):
:::yokla
Soru cümlesi?
---
**Cevap:** Kısa ve doğrudan cevap.

**Açıklama:** Cevabın nedenini anlatan bir ya da iki cümle.
:::

Kurallar:
- Kitaptaki bütün bilgileri koru: tanım, kişi, görüş, tarih, sınıflandırma, örnek, karşılaştırma. Mevcut anlatımdaki hiçbir bilgiyi kaybetme. Uzun konularda "Tanım" ile "Neden önemli" arasına kitaptaki sınıflandırma ve aşamalar için "### " ile ek alt başlıklar açabilirsin; sayılabilen şeyleri "- " ya da "1. " listesiyle ver.
- Kitapta ve dökümde olmayan bilgi, sayı, tarih, kurum ya da alıntı ekleme. Döküm yalnız açıklama ve örnek için kaynaktır; konuşma biçimini, soru-cevabı ve konuşmacı adlarını alma.
- Anlatım mevcut olandan kısa olmasın. Kitap metni yaklaşık {kitap_sozcuk} sözcük, mevcut anlatım yaklaşık {mevcut_sozcuk} sözcük.
- Doğal, akıcı Türkçe kullan: cümle sonlarını çeşitlendir, her cümleyi "-dır/-maktadır" ile bitirme, "bu bölümde", "sonuç olarak", "özetle", "önemlidir" gibi kalıp ve geçiş cümleleri kullanma. Uzun tire ve orta tire kullanma. Süreç notu, "kitapta şöyle denir" gibi kaynak anlatısı yazma; bilgiyi doğrudan anlat. Konu başlığını tekrar yazma, tablo ve emoji kullanma.
- Okura süreç ya da iç ses anlatma: "bu bölümde", "bu sayfada", "aşağıdaki", "derste", "canlı derste", "hoca şöyle dedi", "kitapta şöyle geçer", "ele alınan" gibi ders, kitap ya da sayfa üzerine konuşan cümleler yazma. Bilgiyi doğrudan ve konunun kendisi olarak anlat; sesli anlatımdaki konuşmacıya ya da dersin hocasına bilgi atfetme. Kitabın yazarına ya da editörüne yalnız bir görüşü ya da tanımı onun adıyla vermek gerekirse atıf yap.
- Yalnız Markdown metni döndür; başına ya da sonuna açıklama, kod bloğu çiti yazma.

KİTAP METNİ:
{kitap}

SESLİ ANLATIM DÖKÜMÜ:
{dokum}

MEVCUT ANLATIM:
{mevcut}
"""

ALISTIRMA_ISTEM = """Sen bir üniversite dersinin ölçme sorularını hazırlayan öğretim elemanısın. Ders: {ders}. Ünite {unite}: {baslik}.
Aşağıda bu ünitenin konu metinleri var. Görev: ünite sonuna, rapor ödevindeki soru türlerinde benzer alıştırmalar yaz. Rapor ödevinin gerçek sorularını bilmiyorsun ve tahmin etmeyeceksin; yalnız ünite metninden soru çıkar.

Biçim (tam bu başlıklar ve blok yapısı; her alıştırmanın cevabı sitede tıklayınca açılır):
### Çalışma soruları
#### A. Çoktan seçmeli
Üç soru. Her soru bir blok:
:::yokla
Soru cümlesi?

- A) ...
- B) ...
- C) ...
- D) ...
---
**Cevap:** Doğru şıkkın harfi ve metni.

**Açıklama:** Gerekçe, bir ya da iki cümle.
:::
#### B. Boşluk doldurma
İki soru; cümlede boşluk "........" ile gösterilir. Cevap satırında yalnız eksik terim, açıklamada kısa not.
#### C. Açık uçlu
Bir soru. Cevap satırında tek cümlelik ana fikir, açıklamada 3-5 maddelik cevap iskeleti ver (hangi kavramlar, hangi sırayla, hangi örnek).

Kurallar:
- Yalnız ünite metnindeki bilgiyi sor; çizim isteme. "Bir kurum ... talebiyle başvurmuştur", "Bir kütüphane, kültür merkezi, atölye ... kullanmaktadır" gibi kurum senaryosu kurma; kavramın bilgisini doğrudan yokla. Çoktan seçmelide yanlış şıklar makul olsun, doğru şık sırası karışık olsun.
- Doğal Türkçe yaz, uzun tire ve orta tire kullanma, süreç notu ya da kaynak anlatısı ekleme. "Ünite metnine göre", "metinde", "derste", "kitapta" gibi metin ya da ders üzerine konuşan ifadeler kullanma; soruyu ve açıklamayı bilginin kendisi üzerinden kur.
- Yalnız Markdown metni döndür; kod bloğu çiti yazma.

ÜNİTE METNİ:
{metin}
"""


def dokum_metni(paket: dict, no: str) -> str:
    parcalar = []
    for m in paket.get("medyalar", []):  # packages built before the media contract have none
        if m.get("cesit") != "uzun-anlatim":
            continue
        a = m.get("konuAraliklari", {}).get(no)
        if a:
            parcalar.extend(s["m"] for s in m["satirlar"][a["ilk"] : a["ilk"] + a["say"]])
    return " ".join(parcalar)


def gapi_yaniti(istem: str, etiket: str) -> str:
    for deneme in range(3):
        r = subprocess.run(["gapi", "generate", "--stdin", "--model", MODEL], input=istem, capture_output=True, text=True, timeout=600)
        metin = re.sub(r"^```(?:markdown)?\s*|\s*```$", "", r.stdout.strip())
        # The CLI's non-streamed output wraps the text in interaction metadata; never store that.
        metin = re.sub(r"\n*Interaction ID:.*$", "", metin, flags=re.S).strip()
        if r.returncode == 0 and len(metin) > 80 and not re.search(r"^(steps:|signature:|model_output|service_tier:)", metin, re.M):
            return metin.replace("\u2014", ",").replace("\u2013", "-")
    raise RuntimeError(f"{etiket}: yanıt okunamadı: {r.stderr[-300:] or r.stdout[:300]}")


def uret(paket: dict, k: dict, mevcut: str = "", yapili: bool = False) -> str:
    ortak = dict(ders=paket["ders"], no=k.get("goster") or k["no"], baslik=k["baslik"], kitap=k.get("metin") or "(yok)", kitap_sozcuk=len((k.get("metin") or "").split()), dokum=dokum_metni(paket, k["no"]) or "(yok)")
    if yapili:
        metin = gapi_yaniti(YAPILI_ISTEM.format(**ortak, mevcut=mevcut or "(yok)", mevcut_sozcuk=len(mevcut.split())), k["no"])
        if ":::yokla" in metin and not re.search(r"^:::yokla\n.+\n---\n.+\n:::$", metin, re.M | re.S):
            raise RuntimeError(f"{k['no']}: yokla bloğu biçimi bozuk")
        return metin
    return gapi_yaniti(ISTEM.format(**ortak), k["no"])


def alistirma(paket: dict, unite: int) -> str:
    u = next(x for x in paket["uniteler"] if x["no"] == unite)
    konular = {k["no"]: k for k in paket["konular"]}
    parca = [f"## {konular[n]['baslik']}\n{konular[n].get('metin') or ''}" for n in u["konular"] if n in konular and n.count(".") == 2]
    metin = "\n\n".join(parca)
    return gapi_yaniti(ALISTIRMA_ISTEM.format(ders=paket["ders"], unite=unite, baslik=u["baslik"], metin=" ".join(metin.split()[:6000])), f"alıştırma {unite}")


def rapora_hazirlik(paket: dict, bilgi: str) -> dict[str, str]:
    """x.4 "Rapora Hazırlık" anlatımları: resmî ders bilgisindeki "gözden geçir" tablosundan, hiçbir model çağrısı olmadan."""
    konular = {k["no"]: k["baslik"] for k in paket["konular"]}
    # The table is "Konu | Ünite | Kitapta" or "Konu | Hatırla | Kitapta"; the unit always comes from the first number in the Kitapta column.
    satirlar = []
    for m in re.finditer(r"^\|([^|]+)\|([^|]+)\|([^|]+)\|\s*$", bilgi, re.M):
        topic, middle, refs = (x.strip() for x in m.groups())
        numbers = [x.strip() for x in refs.split(",") if re.fullmatch(r"\d+(?:\.\d+)+", x.strip())]
        if not numbers or topic in ("Konu", "---"):
            continue
        recall = "" if re.fullmatch(r"\d", middle) else middle
        satirlar.append((topic, int(numbers[0].split(".")[0]), numbers, recall))
    sonuc = {}
    for u in paket["uniteler"]:
        no = u["no"]
        kendi = [s for s in satirlar if s[1] == no]
        if kendi:
            maddeler = "\n".join(
                f"- **{ad}:** " + (f"{recall} (" if recall else "") + ", ".join(f"{k} {konular[k]}" for k in nolar if k in konular) + (")" if recall else "")
                for ad, _, nolar, recall in kendi
            )
            sonuc[f"{no}.4"] = (
                "### Rapora hazırlık\n\nRapor soruları 1-5. ünitelerin konularından gelir. "
                "Cevaplarını yüklemeden önce bu ünitenin şu konularını alt başlıklarıyla bir kez daha oku ve cevaplarını bu kavramlarla karşılaştır:\n\n"
                + maddeler
            )
        else:
            sonuc[f"{no}.4"] = "### Rapora hazırlık\n\nRapor soruları 1-5. ünitelerin konularından gelir; bu ünite rapor konularına dahil değildir."
    return sonuc


YOKLA_PROMPT = """Aşağıda bir ders konusunun anlatımı var. Konunun anlatımına dayanan, öğrencinin kendini yoklayacağı tek bir soru yaz. Cevabı anlatımdan çıkarılabilir olsun; anlatımda olmayan bilgi sorma.

Yalnız şu biçimde döndür, başka hiçbir şey yazma:
:::yokla
Soru cümlesi?
---
**Cevap:** Kısa ve doğrudan cevap.

**Açıklama:** Cevabın nedenini anlatan bir ya da iki cümle.
:::

Doğal Türkçe yaz, uzun tire ve orta tire kullanma; "kitapta", "derste", "bu bölümde" gibi ders ya da kitap üzerine konuşan ifadeler yazma.

KONU: {title}

ANLATIM:
{body}
"""
YOKLA_BLOCK = re.compile(r"^:::yokla\n.*?\n:::[ \t]*$", re.M | re.S)


def renew_yokla(topic: dict, current: str) -> str:
    block = gapi_yaniti(YOKLA_PROMPT.format(title=topic["baslik"], body=YOKLA_BLOCK.sub("", current)), topic["no"])
    match = YOKLA_BLOCK.search(block)
    if not match or "**Cevap:**" not in block or "**Açıklama:**" not in block:
        raise RuntimeError(f"{topic['no']}: yokla bloğu biçimi bozuk")
    return YOKLA_BLOCK.sub(lambda _: match.group(0), current, count=1)


CHECKLIST_PROMPT = """Aşağıda bir ders konusunun açık uçlu bir sorusu var. Öğrenci soruyu kendi cümleleriyle yazılı cevaplayacak. Senden hazır cevap değil, öğrencinin kendi cevabını kontrol edeceği evet hayır soruları isteniyor.

Kurallar:
- 3 ya da 4 madde yaz. Her madde "-" ile başlasın ve soru işaretiyle bitsin; evet ya da hayır diye cevaplanabilsin ("... yazdın mı?", "... açıkladın mı?", "... bir örnekle destekledin mi?").
- Maddeler iyi bir cevapta bulunması gereken öğeleri yoklasın ama cevabın kendisini vermesin: tanım, gerekçe, sonuç ya da örnek cümlesi yazma, kopyalanabilir bilgi içermesin.
- Her maddenin sonuna, öğrencinin eksik çıkarsa dönüp okuyacağı konunun numarasını köşeli parantezle ekle, örneğin [3.1.7]. Yalnız aşağıdaki KONULAR listesindeki numaraları kullan.
- Doğal Türkçe yaz, uzun tire ve orta tire kullanma; "kitapta", "derste", "metne göre" gibi ifadeler yazma.
- Yalnız maddeleri döndür, başka hiçbir şey yazma.

SORU:
{question}

KONULAR:
{topics}

KONU METNİ (dayanak):
{body}
"""
ANY_BLOCK = re.compile(r"^:::yokla\n(.*?)\n---\n(.*?)\n:::[ \t]*$", re.M | re.S)


def gen_checklist(question: str, topics: dict, body: str, label: str) -> str:
    listing = "\n".join(f"{no} {title}" for no, title in topics.items())
    reply = gapi_yaniti(CHECKLIST_PROMPT.format(question=question, topics=listing, body=body[:6000] or "(yok)"), label)
    lines = [line.strip() for line in reply.splitlines() if line.strip().startswith("-")]
    ok = 3 <= len(lines) <= 4
    for line in lines:
        text = re.sub(r"\s*\[(\d+(?:\.\d+)*)\]\s*$", "", line)
        ref = re.search(r"\[(\d+(?:\.\d+)*)\]\s*$", line)
        ok = ok and text.rstrip().endswith("?") and bool(ref) and ref.group(1) in topics and "Cevap" not in line
    if not ok:
        raise RuntimeError(f"{label}: kontrol listesi biçimi bozuk")
    return "\n".join(lines)


def open_block(question: str, checklist: str) -> str:
    return f":::acik\n{question.strip()}\n---\n{checklist}\n:::"


def to_checklists(paket: dict, no: str, text: str) -> str:
    topics = {k["no"]: k["baslik"] for k in paket["konular"] if k["no"].startswith(no.split(".")[0] + ".") and k["no"].count(".") == 2}
    topics.setdefault(no, next(k["baslik"] for k in paket["konular"] if k["no"] == no))
    body = ANY_BLOCK.sub("", text)
    return ANY_BLOCK.sub(lambda m: open_block(m.group(1), gen_checklist(m.group(1), topics, body, no)), text)


def rebuild_exercises(paket: dict, unit: int, text: str) -> str:
    """Çalışma soruları: numbered questions, one Cevapları göster for A and B at the end, C as a self-check list without an answer."""
    cut = text.find("### Çalışma soruları")
    head, section = text[:cut].rstrip(), text[cut:]
    parts = re.split(r"^#### ", section, flags=re.M)[1:]
    topics = {k["no"]: k["baslik"] for k in paket["konular"] if k["no"].startswith(f"{unit}.") and k["no"].count(".") == 2}
    out, answers, counter = ["### Çalışma soruları"], [], 0
    for part in parts:
        title, _, rest = part.partition("\n")
        out.append(f"#### {title.strip()}")
        for m in ANY_BLOCK.finditer(rest):
            question, answer = m.group(1).strip(), m.group(2).strip()
            if title.strip().startswith("C."):
                out.append(open_block(question, gen_checklist(question, topics, "", f"{unit}.4 C")))
                continue
            counter += 1
            stem, *options = question.split("\n")
            options = [o for o in options if o.strip()]
            out.append(f"{counter}. {stem.strip()}" + ("\n" + "\n".join(f"   {o.strip()}" for o in options) if options else ""))
            cevap = re.search(r"\*\*Cevap:\*\*\s*(.*?)(?:\n\s*\n|$)", answer, re.S)
            aciklama = re.search(r"\*\*Açıklama:\*\*\s*(.*)", answer, re.S)
            answers.append(f"{counter}. **Cevap:** {cevap.group(1).strip() if cevap else answer}" + (f"\n   **Açıklama:** {aciklama.group(1).strip()}" if aciklama else ""))
    out.append("#### Cevaplar\n:::cevaplar\n" + "\n".join(answers) + "\n:::")
    return head + "\n\n" + "\n\n".join(out)


REPLACE_PROMPT = """Aşağıda bir ders konusunun anlatımı ve bu konu için daha önce yazılmış bir açık uçlu kendini yokla sorusu var. Bu soru ödev sorularına fazla benzediği için kullanılamıyor. Konuya dayanan, öncekinden farklı bir açıdan yeni bir açık uçlu soru yaz ve öğrencinin kendi cevabını kontrol edeceği evet hayır maddeleri ekle.

Kurallar:
- Soru, kavramın bilgisini doğrudan yoklasın. "Bir kurum ... talebiyle başvurmuştur", "Bir kütüphane, kültür merkezi, atölye ... kullanmaktadır" gibi bir kurum senaryosu kurma; önceki sorunun konusunu, örneğini ve sözcüklerini yineleme.
- Kitaptaki ya da konu metnindeki ad ve örneklerden birini kullanabilirsin, ama soru farklı bir noktayı sorsun.
- Soruyu tek cümleyle, "nedir", "neden", "nasıl ayırt edilir" gibi öğretici bir kalıpla kur.
- Ardından "---" satırı, sonra 3 ya da 4 madde: her madde "-" ile başlasın, soru işaretiyle bitsin, evet hayır diye cevaplanabilsin ve iyi bir cevapta bulunması gereken öğeyi yoklasın; cevabın kendisini, tanım ya da gerekçe cümlesini verme. Her maddenin sonuna dönüp okunacak konunun numarasını köşeli parantezle ekle, örneğin [3.1.7]; yalnız KONULAR listesindeki numaraları kullan.
- Doğal Türkçe yaz, uzun tire ve orta tire kullanma; "kitapta", "derste", "metne göre" gibi ifadeler yazma.
- Yalnız soruyu, "---" satırını ve maddeleri döndür.

ÖNCEKİ SORU (kullanma):
{old}

KONULAR:
{topics}

KONU METNİ:
{body}
"""


def replace_open(paket: dict, no: str, text: str) -> str:
    topics = {k["no"]: k["baslik"] for k in paket["konular"] if k["no"].startswith(no.split(".")[0] + ".") and k["no"].count(".") == 2}
    block = re.search(r"^:::acik\n(.*?)\n---\n(.*?)\n:::[ \t]*$", text, re.M | re.S)
    body = re.sub(r"^:::acik\n.*?\n:::[ \t]*$", "", text, flags=re.M | re.S)
    listing = "\n".join(f"{n} {t}" for n, t in topics.items())
    reply = gapi_yaniti(REPLACE_PROMPT.format(old=block.group(1).strip() if block else "(yok)", topics=listing, body=body[:6000]), no)
    question, _, items = reply.partition("\n---\n")
    lines = [line.strip() for line in items.splitlines() if line.strip().startswith("-")]
    ok = bool(question.strip()) and 3 <= len(lines) <= 4
    for line in lines:
        ref = re.search(r"\[(\d+(?:\.\d+)*)\]\s*$", line)
        ok = ok and re.sub(r"\s*\[[\d.]+\]\s*$", "", line).rstrip().endswith("?") and bool(ref) and ref.group(1) in topics and "Cevap" not in line
    if not ok:
        raise RuntimeError(f"{no}: yeni soru biçimi bozuk")
    return re.sub(r"^:::acik\n.*?\n:::[ \t]*$", lambda _: open_block(question, "\n".join(lines)), text, count=1, flags=re.M | re.S)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("ders")
    ap.add_argument("--konu", nargs="*", default=[])
    ap.add_argument("--paralel", type=int, default=12)
    ap.add_argument("--yapili", action="store_true", help="yaprak konuları tanım/önem/örnek/hata/yokla yapısıyla yeniden yaz ve ünite sonu alıştırmalarını ekle")
    ap.add_argument("--rapora-hazirlik", action="store_true", help="x.4 anlatımlarını resmî ders bilgisi tablosundan yeniden kur; alıştırmaları korur")
    ap.add_argument("--yokla-yenile", action="store_true", help="yalnız Kendini yokla bloklarını Cevap ve Açıklama biçiminde yeniden üret")
    ap.add_argument("--kontrol-yenile", action="store_true", help="açık uçlu Kendini yokla sorularını Cevabını kontrol et listesine, çalışma sorularını toplu cevaplı yapıya çevir")
    ap.add_argument("--farkli-yenile", action="store_true", help="ödev sorularına benzeyen açık uçlu soruları farklı açıdan yeniden yaz (--konu ile)")
    ap.add_argument("--model", default="gemini-4-hydrogen", help="Gemini model (Flash class by default)")
    a = ap.parse_args()
    global MODEL
    MODEL = a.model
    paket = json.loads((KOK / "src" / "data" / "calisma-odasi" / f"{a.ders}.json").read_text())
    yol = KOK / "data" / "calisma-odasi" / "anlatim" / f"{a.ders}.json"
    yol.parent.mkdir(parents=True, exist_ok=True)
    kayit = json.loads(yol.read_text()) if yol.exists() else {}
    if a.farkli_yenile:
        with ThreadPoolExecutor(max_workers=a.paralel) as pool:
            jobs = {pool.submit(replace_open, paket, no, kayit[no]): no for no in a.konu if ":::acik" in kayit.get(no, "")}
            for i, f in enumerate(as_completed(jobs), 1):
                try:
                    kayit[jobs[f]] = f.result()
                    print(f"[{i}/{len(jobs)}] {jobs[f]}", flush=True)
                except Exception as err:
                    print(err, file=sys.stderr, flush=True)
        yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        return

    if a.kontrol_yenile:
        todo = [k["no"] for k in paket["konular"] if k["no"].count(".") != 1 and ":::yokla" in kayit.get(k["no"], "") and ((k["no"] in a.konu) if a.konu else True)]
        units = [u["no"] for u in paket["uniteler"] if "#### Cevaplar" not in kayit.get(f"{u['no']}.4", "") and "### Çalışma soruları" in kayit.get(f"{u['no']}.4", "") and ((f"{u['no']}.4" in a.konu) if a.konu else True)]
        print(f"{len(todo)} konu, {len(units)} çalışma soruları bölümü", flush=True)
        with ThreadPoolExecutor(max_workers=a.paralel) as pool:
            jobs = {pool.submit(to_checklists, paket, no, kayit[no]): no for no in todo}
            jobs.update({pool.submit(rebuild_exercises, paket, u, kayit[f"{u}.4"]): f"{u}.4" for u in units})
            for i, f in enumerate(as_completed(jobs), 1):
                try:
                    kayit[jobs[f]] = f.result()
                    print(f"[{i}/{len(jobs)}] {jobs[f]}", flush=True)
                except Exception as err:
                    print(err, file=sys.stderr, flush=True)
                if i % 10 == 0:
                    yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        return

    if a.yokla_yenile:
        todo = [k for k in paket["konular"] if k["no"].count(".") != 1 and ":::yokla" in kayit.get(k["no"], "") and "**Açıklama:**" not in kayit[k["no"]].split(":::yokla")[1].split(":::")[0] and ((k["no"] in a.konu) if a.konu else True)]
        print(f"{len(todo)} yokla yenilenecek", flush=True)
        with ThreadPoolExecutor(max_workers=a.paralel) as pool:
            jobs = {pool.submit(renew_yokla, k, kayit[k["no"]]): k["no"] for k in todo}
            for i, f in enumerate(as_completed(jobs), 1):
                try:
                    kayit[jobs[f]] = f.result()
                    print(f"[{i}/{len(jobs)}] {jobs[f]}", flush=True)
                except Exception as err:
                    print(err, file=sys.stderr, flush=True)
                if i % 10 == 0:
                    yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        return

    if a.rapora_hazirlik:
        bilgi = (KOK.parent / "ders-kitaplari" / "anadolu-aof" / "tasarim-uygulamasi-i" / "canli" / "ders-bilgisi.md").read_text()
        for no, yeni in rapora_hazirlik(paket, bilgi).items():
            eski = kayit.get(no, "")
            i = eski.find("### Çalışma soruları")
            kayit[no] = yeni + ("\n\n" + eski[i:] if i >= 0 else "")
            print(f"{no}: {len(kayit[no].split())} sözcük", flush=True)
        yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
        return

    def yaprak(no: str) -> bool:
        return no.count(".") == 2

    hedef = [
        k for k in paket["konular"]
        if not ATLA.match(k["baslik"].strip()) and (k.get("metin") or dokum_metni(paket, k["no"]))
        and ((k["no"] in a.konu) if a.konu else (k["no"] not in kayit or (a.yapili and yaprak(k["no"]) and ":::yokla" not in kayit[k["no"]])))
    ]
    alistirmalar = [u["no"] for u in paket["uniteler"] if a.yapili and f"{u['no']}.4" in kayit and "### Çalışma soruları" not in kayit[f"{u['no']}.4"] and (not a.konu or f"{u['no']}.4" in a.konu)]
    print(f"{len(hedef)} konu, {len(alistirmalar)} alıştırma üretilecek", flush=True)
    with ThreadPoolExecutor(max_workers=a.paralel) as havuz:
        isler = {havuz.submit(uret, paket, k, kayit.get(k["no"], ""), a.yapili and yaprak(k["no"])): k["no"] for k in hedef}
        ekler = {havuz.submit(alistirma, paket, u): f"{u}.4" for u in alistirmalar}
        isler.update(ekler)
        for i, f in enumerate(as_completed(isler), 1):
            no = isler[f]
            try:
                if f in ekler:
                    base = kayit[no]
                    cut = base.find("### Alıştırmalar")
                    base = base[:cut] if cut >= 0 else base
                    kayit[no] = base.rstrip() + "\n\n" + f.result()
                else:
                    kayit[no] = f.result()
                print(f"[{i}/{len(isler)}] {no}: {len(kayit[no].split())} sözcük", flush=True)
            except Exception as hata:  # keep the others
                print(hata, file=sys.stderr, flush=True)
            if i % 10 == 0:
                yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")
    yol.write_text(json.dumps(kayit, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
