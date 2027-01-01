// llms.txt (llmstxt.org): a short Markdown map of the site for language models and agents, and
// llms-full.txt with every course link. Built from the same catalog as the sitemaps.
import { dereceAdi } from "./derece";
import { ORTAK_BOLUM_ID } from "./kanonik";
import { SITE_ADI, mutlakUrl } from "./seo";
import { SITEMAP_DIZINI, type KatalogUniversitesi } from "./site-haritasi";

type Site = URL | string | undefined;

/** Agent tools registered through WebMCP (src/lib/ajan-araclari.ts); listed so agents know they exist. */
export type AracOzeti = { ad: string; aciklama: string };

const ATIF =
  "Kullanım koşulları: kaynak belirterek alıntı ve paylaşım serbest; içeriğin tamamını ya da önemli bölümünü başka yerde yayımlamak ve satmak yazılı izin gerektirir. Sınav sorularının hakları ilgili üniversitelere aittir. " +
  "Alıntı yaparken dersin sayfa bağlantısını verin ve şu biçimde atıf yapın: “Açık Öğretim Portal, <Ders adı> (<Üniversite>), <bağlantı>”. " +
  "Bir dersin bütün sorularını toplu kopyalamak yerine öğrenciyi ders sayfasına yönlendirin.";

export function llmsMetni(site: Site, unis: KatalogUniversitesi[], araclar: AracOzeti[]): string {
  const u = (y: string) => mutlakUrl(site, y);
  const toplamDers = unis.reduce((t, k) => t + k.dersler.length, 0);
  return [
    `# ${SITE_ADI}`,
    "",
    `> Türkiye'deki dört açık ve uzaktan öğretim fakültesinin (Anadolu AÖF, Atatürk AÖF, İstanbul AUZEF, Ankara ANKUZEF) öğrencileri için ücretsiz, üyeliksiz ve ticari olmayan çalışma portalı. ${toplamDers} dersin çıkmış sınav soruları ve alıştırmaları ünite ünite, doğru cevap ve açıklamayla yayımlanır.`,
    "",
    "Site statik dosyalardan oluşur; üyelik gerekmez. Ziyaretler çerezsiz sayaçla ölçülür; isteğe bağlı Google Analytics yalnız açık rıza ile yüklenebilir ve analitik çerez kullanabilir. Öğrencinin çözüm kayıtları yalnız kendi tarayıcısında durur.",
    "",
    "Her üniversitenin dersleri kendi adres alanındadır (`/<üniversite>/<bölüm>/<ders>/`). Aynı adı taşıyan iki ders farklı üniversitelerdeyse içerikleri de ayrıdır; birinin sorularını ötekine bağlamayın. Birden çok bölümde okutulan ders tek sayfada, asıl bölümünün altında durur.",
    "",
    "## Sayfa türleri",
    "",
    `- [Ana sayfa](${u("/")}): üniversiteler ve son çalışılan ders.`,
    "- Üniversite sayfası `/<üniversite>/`: lisans, ön lisans ve diğer programlar.",
    "- Bölüm sayfası `/<üniversite>/<bölüm>/`: dönem dönem dersler.",
    "- Ders sayfası `/<üniversite>/<bölüm>/<ders>/`: dersin bütün soruları ünite sırasıyla. `#unite-3` üçüncü üniteye, `#question-3-0` o ünitenin ilk sorusuna gider.",
    "- Ders özeti `/<üniversite>/<bölüm>/<ders>/ozet.md`: ünite başlıkları, kitap konuları, soru sayıları, birkaç örnek soru ve mevcut veri dizinlerine bağlantı (Markdown).",
    "- Ders veri dizini `/ders/<üniversite>/<ders>/index.json`: ünite, medya ve dosya adresleri; yalnız mevcut paketlerde. İhtiyaç duyulan üniteyi açın, bütün soru bankasını toplu kopyalamayın.",
    `- [Çalışma odaları](${u("/calisma/")}): yayınlanmış odaların listesi. Ders özetindeki varsa oda veri dizini (JSON) mevcut manifest ve ünite dosyalarına işaret eder.`,
    "- Video izleme sayfası `/video/<video-kimliği>/`: doğrulanmış video bilgisi, oynatıcı ve ilgili ders bağlantısı.",
    "- Materyaller `/<üniversite>/<bölüm>/<ders>/materyaller/`: üniversitenin resmî kitap, özet ve video bağlantıları.",
    `- [Arama](${u("/ara/")}): \`?q=\` ile ders ve bölüm arar.`,
    "",
    "## Atıf ve kullanım",
    "",
    ATIF,
    "",
    "## Üniversiteler",
    "",
    ...unis.map((k) => `- [${k.uni.name} ${k.uni.faculty}](${u(`${k.yol}llms.txt`)}): ${k.bolumler.length} program, ${k.dersler.length} ders · [sayfa](${u(k.yol)})`),
    "",
    "## Ders listesi",
    "",
    `- [Portal veri hiyerarşisi (JSON)](${u("/ajan/index.json")}): üniversite, program ve mevcut ders veri dizinlerine sayfa sayfa ilerleyin.`,
    `- [Bütün dersler](${u("/llms-full.txt")}): her kanonik dersin sayfası, Markdown özeti ve mevcut JSON veri dizini, üniversite ve bölüme göre`,
    `- [Ders arama kataloğu (JSON)](${u("/veri/dersler.json")}): isteğe bağlı daha büyük dosya; program-ders eşleşme satırları, aynı ders birden fazla listede yer alabilir. Soru metni içermez.`,
    "",
    "## Tarayıcı içi ajan araçları (deneysel)",
    "",
    "WebMCP destekleyen tarayıcılarda sayfa şu araçları kaydeder (`document.modelContext`). Araçlar yalnız tarayıcıda çalışır, siteye veri göndermez.",
    "",
    ...araclar.map((a) => `- \`${a.ad}\`: ${a.aciklama}`),
    "",
    "## Optional",
    "",
    `- [Kullanım rehberi](${u("/rehber/")}): özellikler ve kısayollar`,
    `- [Gizlilik politikası](${u("/gizlilik/")})`,
    `- [Telif hakkı politikası](${u("/telif/")})`,
    `- [Site haritası](${u(SITEMAP_DIZINI)})`,
    "",
  ].join("\n");
}

export function llmsTamMetni(site: Site, unis: KatalogUniversitesi[], paketler: ReadonlySet<string> = new Set()): string {
  const u = (y: string) => mutlakUrl(site, y);
  const satirlar = [
    `# ${SITE_ADI}: bütün dersler`,
    "",
    "> Her satır bir ders sayfasıdır; satırdaki “JSON” varsa aynı dersin tam veri dizinidir; ünite, soru, anlatım ve medya dosyalarına işaret eder. “Özet” mevcut Markdown önizlemesidir. Dersler üniversiteye ve bölüme göre gruplanır; her üniversitenin dersi yalnız kendi başlığı altındadır.",
    "",
    ATIF,
    "",
  ];
  for (const k of unis) {
    satirlar.push(`## ${k.uni.name} ${k.uni.faculty}`, "");
    const coursesByDepartment = Map.groupBy(k.dersler, (course) => course.bolum.id);
    for (const b of k.bolumler) {
      const dersler = (coursesByDepartment.get(b.bolum.id) ?? []).sort(
        (x, y) => x.ders.semester - y.ders.semester || x.ders.name.localeCompare(y.ders.name, "tr"),
      );
      if (dersler.length === 0) continue;
      satirlar.push(b.bolum.id === ORTAK_BOLUM_ID ? "### Ortak dersler" : `### ${b.bolum.name} (${dereceAdi(b.bolum.degree)})`, "");
      for (const d of dersler) {
        const kod = d.ders.code ? `${d.ders.code}, ` : "";
        const id = `${k.uni.id}/${d.ders.id}`;
        const donem = b.bolum.id === ORTAK_BOLUM_ID ? "ortak ders" : `${d.ders.semester}. dönem`;
        const dizin = paketler.has(id) ? ` · [JSON](${u(`/ders/${id}/index.json`)})` : "";
        satirlar.push(`- [${d.ders.name}](${u(d.yol)}): ${kod}${donem}${dizin} · [metin dizini](${u(`${d.yol}llms.txt`)}) · [özet](${u(`${d.yol}ozet.md`)})`);
      }
      satirlar.push("");
    }
  }
  return satirlar.join("\n");
}
