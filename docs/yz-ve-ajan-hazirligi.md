# Yapay Zekâ Araması ve Ajan Hazırlığı

Bu belge, Açık Öğretim Portal'ın arama motorları, yapay zekâ arama hizmetleri ve tarayıcı içi yapay zekâ ajanları için neler sunduğunu, her kararın hangi kaynağa dayandığını ve hangi kısımların deneysel olduğunu anlatır. Kaynaklar 21 Kasım 2026'da okundu.

## Kısa özet

Site artık her sayfada kanonik adres, açıklama, Open Graph ve Twitter etiketleri taşır. Ana sayfa, katalog sayfaları ve ders sayfaları Google'ın bu site için hâlâ desteklediği yapılandırılmış veriyi yazar. Arama motorları üniversite başına bir site haritası okur; yapay zekâ hizmetleri için `llms.txt` ile `llms-full.txt` dosyaları ve her dersin Markdown özeti (`ozet.md`) üretilir. WebMCP destekleyen tarayıcılarda sayfa, ajanlara yedi araç sunar. WebMCP araçları çerez, izleme ya da veri toplama eklemez. 31 Aralık 2026 güncellemesinden itibaren isteğe bağlı GA4 ayrı bir rıza kontrollü ölçüm katmanıdır; çerezsiz sayaç ayrı kalır.

## Eklenenler ve dosyaları

**Sayfa başlığı**: `src/components/SeoHead.astro` her sayfanın `<head>` bölümüne kanonik bağlantı, açıklama (en çok 160 karakter), `og:*` ve `twitter:*` etiketleri, `rel="describedby"` ile `llms.txt` bağlantısı ve varsa JSON-LD yazar. `Layout.astro` bileşeni çağırır; sayfalar `noindex`, `jsonLd` ve `markdown` özelliklerini Layout'a verir. Yardımcı işlevler `src/lib/seo.ts` içindedir.

**Kanonik adres**: GitHub Pages `/x` adresini `/x/` adresine yönlendirdiği için kanonik adres sondaki eğik çizgiyle yazılır. Birden çok bölümde okutulan ders tek sayfada durur (`src/lib/kanonik.ts`); diğer bölüm adresleri Astro'nun yönlendirme sayfasıdır ve site haritasına girmez.

**Dizinden çıkarılan sayfalar**: arama sonucu (`/ara`), kişisel sayfalar (`/derslerim`, `/ilerleme`, `/ayarlar`, `/yedek`), `/istatistik`, `/offline`, sorusu olmayan ders ve bölüm sayfaları `noindex, follow` alır. Bu sayfalar robots.txt ile kapatılmaz, çünkü Google `noindex` etiketini ancak sayfayı tarayınca görür.

**Ders sayfası açıklaması**: ders adı, kodu, üniversite, bölüm, gerçek soru sayısı, çıkmış soru sayısı ve sınav yılları birleştirilerek üretilir (`dersAciklamasi`).

**Yapılandırılmış veri**: `src/lib/yapisal-veri.ts` üreticileri ve doğrulayıcısı. Ana sayfada `Organization` ve `WebSite` (arama `/ara/?q=`), üniversite ve bölüm sayfalarında `BreadcrumbList`, ders sayfasında `BreadcrumbList` ile `LearningResource` (konusu `about` alanında `Course` olarak, sağlayıcısı üniversite). Eski ana sayfa işaretlemesindeki yanlış arama adresi (`/search?q=`) düzeltildi.

**Site haritası**: `src/lib/site-haritasi.ts` ve uç noktalar `src/pages/sitemap-index.xml.ts`, `sitemap-sayfalar.xml.ts`, `sitemap-[university].xml.ts`. Dizin `https://acik-ogretim.github.io/sitemap-index.xml` adresindedir. Standart `/sitemap.xml` adresi aynı üreticinin eşdeğer girişidir; altbilgiden erişilir. Robots ve Search Console için mevcut dizin adresi korunur. Her üniversitenin kendi dosyası vardır; yalnız sorusu olan kanonik ders sayfaları, soru içeren bölümler ve üniversite sayfası girer. `@astrojs/sitemap` kaldırıldı, çünkü yönlendirme sayfalarını ve sorusuz dersleri de listeliyordu. `lastmod` yazılmaz: CI kopyasında dosya tarihleri derleme anını gösterir, Google yanlış `lastmod` değerine güvenmeyi bırakır.

**robots.txt**: `src/lib/robots.ts`. Bütün tarayıcılara açık; yalnız `/veri/` kapalı. Yapay zekâ tarayıcıları adıyla ayrıca listelenir ve aynı kuralları alır (adlandırılmış bir grup `*` grubunu devre dışı bıraktığı için kural her grupta tekrarlanır).

**llms.txt ve llms-full.txt**: `src/lib/llms.ts`. `llms.txt` site amacını, üniversiteleri, sayfa türlerini, atıf biçimini ve ajan araçlarını anlatır. `llms-full.txt` her üniversite ve bölüm altında bütün dersleri, sayfa ve özet bağlantılarıyla listeler.

**Ders özeti**: `src/lib/ders-ozeti.ts` ve `src/pages/[university]/[department]/[course]/ozet.md.ts`. Künye, dersin amacı, ünite başlıkları, kitap konuları, ünite başına soru sayısı, en sık sorulan üç örnek soru ve atıf satırı. Ders sayfası özeti `<link rel="alternate" type="text/markdown">` ile gösterir.

**Ajan araçları**: `src/lib/ajan-araclari.ts` (tanımlar, Zod şemaları) ve `src/lib/webmcp.ts` (kayıt). Ayrıntı aşağıda.

## Kaynaklar ve verilen kararlar

**Yapay zekâ özetleri için ek dosya gerekmez.** Google, AI Overviews ve AI Mode için ek gereksinim olmadığını, sayfanın dizinde olması ve snippet ile gösterilebilmesinin yettiğini söyler; yeni makine okunur dosya ya da işaretleme istemez, yapılandırılmış verinin görünür metinle uyuşmasını ister. Bu yüzden asıl iş kanonik, açıklama, iç bağlantı ve doğru yapılandırılmış veridir. `llms.txt` Google için değil, onu okuyan diğer hizmetler ve ajanlar için eklendi. Kaynak: [AI features and your website](https://developers.google.com/search/docs/appearance/ai-features).

**Course yalnız konu olarak.** Google'ın Course list zengin sonucu yalnız İngilizce sonuçlarda çıkar, en az üç ders ve geçerli `provider` ister ve eğitmenli, kayıtlı öğrencili ders için kullanılır ([Course list](https://developers.google.com/search/docs/appearance/structured-data/course)). Course Info ve Learning Video zengin sonuçları Haziran 2025'te kaldırıldı ([Simplifying the search results page](https://developers.google.com/search/blog/2025/06/simplifying-search-results), [Search Engine Land özeti](https://searchengineland.com/google-to-drop-support-for-several-rich-result-types-to-simplify-the-search-results-page-456969)). Bu site dersi vermez, dersin çalışma sayfasını sunar. Bu yüzden sayfanın kendisi `LearningResource` olarak, ders ise `about` alanında `Course` olarak tarif edilir.

**Quiz ve soru işaretlemesi eklenmedi.** Education Q&A (Quiz) yalnız İngilizce, Portekizce, Vietnamca ve Meksika İspanyolcasında çalışır ve `eduQuestionType: Flashcard` ister; sitedeki sorular çoktan seçmelidir ([Education Q&A](https://developers.google.com/search/docs/appearance/structured-data/education-qa?hl=tr)). Practice problem işaretlemesi Ocak 2026'da Search Console'dan kaldırıldı ([PPC Land](https://ppc.land/google-phases-out-practice-problem-and-dataset-structured-data/)). FAQPage ve HowTo da eklenmedi. Doğrulayıcı bu türleri hata sayar, böylece biri yanlışlıkla eklerse test kırılır.

**SearchAction duruyor.** Google site bağlantısı arama kutusunu 2024'te kaldırdı ([Farewell, Sitelinks Search Box](https://developers.google.com/search/blog/2024/10/sitelinks-search-box?hl=tr)); `WebSite` işaretlemesi site adı için kullanılmaya devam eder. SearchAction ajanlara arama adresini gösterdiği için bırakıldı.

**llms.txt biçimi.** Öneriye göre dosya bir H1 başlık, bir alıntı özeti, isteğe bağlı açıklama paragrafları ve `[ad](adres): not` satırlarından oluşan H2 listeleriyle yazılır; `## Optional` bölümü kısa bağlamda atlanabilir. Sayfaların Markdown sürümü `rel="alternate" type="text/markdown"`, kapsayan `llms.txt` ise `rel="describedby"` ile gösterilebilir. Kaynak: [llmstxt.org](https://llmstxt.org/index.md).

**Yapay zekâ tarayıcılarına izin.** Site ücretsiz bir eğitim sitesi olduğu için öğrencinin bir yapay zekâ hizmetinde siteyi bulması istenir. Listelenen adlar OpenAI (GPTBot, OAI-SearchBot, ChatGPT-User), Anthropic (ClaudeBot, Claude-SearchBot, Claude-User), Google (Google-Extended, Gemini-Deep-Research), Perplexity, Apple, Microsoft, DuckDuckGo, Mistral, Meta, Amazon ve Common Crawl tarayıcılarıdır. Kaynak: [Search Engine Journal AI crawler listesi](https://www.searchenginejournal.com/ai-crawler-user-agents-list/558130/). Google-Extended ayrı bir tarayıcı değil, Googlebot verisinin model eğitimi ve bazı ürünlerde kullanılmasına verilen izindir.

**Soruların tamamı tek dosyada yayımlanmaz.** Sınav sorularının hakları üniversitelere aittir (`/telif`). Bir dersin bütün sorularını tek makine okunur dosyada vermek toplu kopyalamayı kolaylaştırır ve derleme çıktısını büyütür; site daha önce 2 GB sınırına dayandı (`src/lib/kanonik.ts`). Bu yüzden `ozet.md` yalnız üç örnek soru ve bağlantı verir, `llms-full.txt` yalnız ders listesi taşır. Tarayıcı içi sohbetin okuduğu `/veri/<uni>/<ders>.json` dosyaları sitede kalır ama robots.txt ile taramaya kapatılmıştır.

**Soru metinleri ders sayfasının HTML'inde değildir (21 Kasım 2026).** Ders sayfası yalnız iskeleti (başlık, ünite başlıkları, künye, sayaçlar) taşır; kartlar tarayıcıda `/ders/<uni>/<ders>/unite/<n>.json` ünite dosyalarından çizilir. Karar: arama motoru önceliği yok (Zeki, 21 Kasım 2026); sayfa HTML'i 2,7 MB'tan 192 KB'a indi. Etkisi: arama motorları ve JavaScript çalıştırmayan ajanlar kart metnini sayfadan görmez; `ozet.md` (üç örnek soru), `llms.txt`, `llms-full.txt`, başlık, açıklama ve JSON-LD değişmeden kalır. Ünite dosyaları robots.txt ile kapatılmamıştır (sayfayı çizen tarayıcının okuması gerekir).

**Üniversite verisi ayrı.** Site haritası üniversite başına ayrı dosyadır; `llms-full.txt` ve `ders_ara` aracı her dersi kendi üniversitesinin kimliğiyle verir. Aynı adlı dersler farklı üniversitelerde ayrı kayıttır.

## Ajan araçları (WebMCP, deneysel)

WebMCP, sayfanın tarayıcıdaki ajana araç tanıtmasını sağlayan bir öneridir. Durumu 21 Kasım 2026 itibarıyla:

**Tarayıcı ve bayrak**: Chrome'da geliştirici denemesi 146 ile başladı, origin trial 149 ile 156 arasında sürer, gönderim hedefi 157'dir ([blink-dev Intent to Experiment](https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8/m/OJxuQRP3AAAJ)). Yerelde denemek için `chrome://flags/#enable-webmcp-testing` açılıp Chrome yeniden başlatılır ([Chrome WebMCP belgesi](https://developer.chrome.com/docs/ai/webmcp), [origin trial duyurusu](https://developer.chrome.com/blog/ai-webmcp-origin-trial)). Diğer tarayıcılarda destek yoktur. Origin trial jetonu eklenmedi; yayındaki sitede araçlar yalnız bayrağı açık tarayıcıda görünür.

**API biçimi**: güncel taslakta `document.modelContext.registerTool(arac, { signal })` kullanılır; araç `name`, `title`, `description`, `inputSchema` (JSON Schema), `execute(girdi, { signal })` ve `annotations` (`readOnlyHint`, `consequentialHint` ve diğerleri) taşır, kayıt `AbortSignal` ile geri alınır ([taslak](https://webmachinelearning.github.io/webmcp), [Imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)). İlk Chrome sürümleri aynı nesneyi `navigator.modelContext` altında veriyordu; kod ikisine de bakar. Chrome 155 öncesinde girdinin JSON metni olarak gelebildiği için araçlar metni de çözümler.

**Yükleme maliyeti**: `SeoHead.astro` içindeki 451 baytlık betik yalnız `modelContext` varsa araç modülünü dinamik olarak yükler (yaklaşık 68 KB, içinde Zod 4). Destek olmayan tarayıcı hiçbir şey indirmez.

**Araçlar**: hepsi mevcut sayfa kodunu çağırır.

- `ders_ara`: `/veri/dersler.json` kataloğunda ad, kod ya da bölümle arar; Türkçe harfleri katlar, üniversiteyle süzer.
- `dersi_ac`: katalogdaki ders adresine gider.
- `uniteye_git`, `soruya_git`: menüdeki gibi `#unite-N` ve `#question-N-i` kartına kaydırır.
- `sorulari_filtrele`: `src/lib/suzgec.ts` ile `quiz-settings` kaydını değiştirir ve `quizPlayer.syncSettings()` çağırır (Süzgeç penceresinin "Uygula" düğmesiyle aynı yol).
- `kaldigim_yere_don`: `src/lib/calisma-durumu.ts` kaydını okur ve `#kaldigin-yer` devam bağlantısını açar.
- `eylem_calistir`: `src/lib/eylemler.ts` kayıt defterindeki eylemi çalıştırır. Cevap ve kaldığın yer silen üç eylem (`uniteyi-temizle`, `dersi-temizle`, `yeri-sifirla`) ajana kapalıdır.

**Gizlilik**: araçlar yalnız tarayıcıda çalışır; sayfayı kaydırır, `localStorage` içindeki süzgeç ayarını yazar ve kaldığın yeri okur. Siteye ya da üçüncü tarafa istek göndermez (katalog sitenin kendi statik dosyasıdır). Ajanın gördüğü bilgiyi ajanın kendi hizmeti işler; bu, `gizlilik.astro` ve `rehber.astro` içinde yazılıdır.

## Doğrulama

**Birim testleri**: `src/lib/seo.test.ts`, `yapisal-veri.test.ts`, `ders-ozeti.test.ts`, `ajan-araclari.test.ts`. WebMCP kaydı sahte bir `modelContext` ile sınanır (kayıt sayısı, `AbortSignal`, ikinci kaydın öncekini iptal etmesi, girdi doğrulaması).

**Derleme çıktısı denetimi**: tam derleme 2 GB'a yaklaştığı için birkaç bölümlük önizleme derlenir, sonra çıktı denetlenir:

```bash
ONIZLEME_BOLUMLERI="auzef/hemsirelik-lisans-tamamlama,ataturk-aof/sosyal-hizmet-lisans-tamamlama-programi" \
  NODE_OPTIONS=--max-old-space-size=1800 npx astro build --outDir dist-seo
SEO_DIST=dist-seo npx vitest run scripts/tests/seo-dist.test.ts
rm -rf dist-seo
```

`ONIZLEME_BOLUMLERI` yalnız yerel önizleme içindir (`src/lib/api.ts`); CI'da tanımsızdır. Denetim şunlara bakar: robots.txt kuralları ve site haritası satırı; site haritasındaki her adresin var olan, yönlendirme olmayan, kanonik adresi kendisi olan ve `noindex` taşımayan bir sayfa olması; her sayfada tek kanonik, tek açıklama, Open Graph ve Twitter etiketleri; her JSON-LD bloğunun Zod doğrulamasından geçmesi; `llms.txt` biçimi ve `llms-full.txt` içindeki her özet bağlantısının dosyası; özetlerde en çok üç örnek soru.

**Ölçüm (21 Kasım 2026, iki bölümlük önizleme)**: 40 ders özeti toplam 176 KB (ders başına ortalama 4,4 KB), sayfa başına başlık eki yaklaşık 2,5 KB, ders özeti başına derleme süresi ortalama 22 ms. Soru içeren yaklaşık 2.700 ders için tam derlemede tahmini ek: özetler 12 MB, sayfa başlıkları 25 MB, süre 1 dakika civarı. 2 GB sınırının yüzde ikisinin altında kalır.

**Elle denetim**: yayından sonra [Zengin Sonuçlar Testi](https://search.google.com/test/rich-results) ve [Schema.org doğrulayıcısı](https://validator.schema.org/) ile ana sayfa ve bir ders sayfası denetlenir.

## Search Console'da site haritası

Site haritası dizini: `https://acik-ogretim.github.io/sitemap-index.xml`. Search Console'da mülk seçilir, **Dizin oluşturma > Site haritaları** açılır, "Yeni site haritası ekle" alanına `sitemap-index.xml` yazılıp **Gönder** düğmesine basılır. Dizin içindeki üniversite haritalarını Google kendisi okur. Doğrulama dosyası `public/google0d22887dbe37facb.html` yerinde kalmalıdır.

## Paylaşım görselleri

Ana sayfa, üniversite, bölüm, her kanonik ders ve statik sayfalar (ara, rehber, sohbet, derslerim, hakkımızda vb.) derleme sırasında iki görsel üretir: geniş kart `/og/<sayfa>.png` (1200x630) ve kare kart `/og/kare/<sayfa>.png` (800x800). Görseli olmayan sayfa (ör. sorusu olmayan bölüm) 512 piksellik kare logoya ve `summary` kartına döner.

**Meta etiketleri**: `og:image` iki kez yazılır, önce geniş kart sonra kare kart; her biri kendi `og:image:width/height/type/alt` etiketlerini taşır. `twitter:image` geniş karttır, `twitter:card` `summary_large_image`. Platformların çoklu `og:image` içinden hangisini seçtiği değişir: WhatsApp'ın hangisini gösterdiği gerçek bir telefonda denenmelidir (teyit bekliyor). Önbellekteki eski önizleme için bağlantıya `?v=2` eklenerek denenir.

**Yerleşim (geniş kart)**: üç bölge. Orta sütun (ortadaki 630 piksel, WhatsApp'ın kare kırpmasında kalan kısım) site imzasını, ders adını (en çok üç satır, sonra üç nokta), büyük olguyu ve sınav yıllarını taşır; kırpıldığında tam bir kart olarak okunur. Soldaki 285 piksellik panel üniversite etiketini, bölümü ve dereceyi; sağdaki panel olgu kutularını (sınav türleri, toplam soru, ünite, açıklamalı) ve logoyu taşır. Paneller hafif yüzey rengi ve ince ayırıcı çizgiyle ayrılır. Üniversite, bölüm, ana sayfa ve statik sayfa kartları aynı bölge mantığını kullanır. Kare kart kırpma değil, kareye göre ayrıca tasarlanmıştır: bağlam satırı, ders adı, büyük olgu, yıl satırları, site adı ve logo.

**Yapı**: `src/pages/og/[...yol].png.ts` ve `src/pages/og/kare/[...yol].png.ts` (statik uç noktalar), `src/lib/og/veri.ts` (hangi sayfada ne yazar, alt metin), `src/lib/og/cizim.ts` (satori ile iki yerleşim, resvg ile PNG, sharp ile palet PNG), `src/lib/og/uret.ts` (önbellekli üretim), `src/lib/ders-sayilari.ts` (saf sayım yardımcıları, testli). `SeoHead.astro` görsel yolunu `Astro.url.pathname` üzerinden bulur.

**Kartın içeriği**: büyük olgu çıkmış soru sayısıdır ("1.240 çıkmış soru"; hiç yoksa "439 alıştırma sorusu"), altında sınav yılı aralığı ("2016-2017 ile 2024-2025 arası sınavlar · 9 yıl", tek yıl varsa "2024-2025 sınavı"). Yan kutular: sınav türleri (en çok dört), toplam soru, ünite, soruların en az yüzde 80'i açıklamalıysa "Açıklamalı". Bölüm, üniversite ve ana sayfa kartları aynı olguları ders toplamlarından alır. Değeri sıfır ya da bilinmeyen blok yazılmaz. Sayılar `tr-TR` biçimindedir. Ders sayfasının meta açıklaması da aynı biçimi kullanır (`dersAciklamasi`).

**Yazı tipi**: Inter (SIL OFL 1.1), Latin ve Latin Genişletilmiş-A kümesine indirgenmiş dört dosya `scripts/og/fonts/` altında, lisansı `OFL.txt`.

**Biçim seçimi**: palet PNG seçildi. İlk tasarımda 142 kart için ortalama: palet PNG 12,8 KB, WebP q80 22,5 KB, JPEG q82 44,7 KB. LinkedIn'in resmî listesi JPG, PNG ve GIF olduğu için WebP seçilmedi.

**Önbellek**: kart içeriğinin özeti (`OG_SURUM` ve yerleşim adıyla birlikte) `.cache/og/` altında dosya adı olur (git dışı). CI `actions/cache` ile bu klasörü saklar (`deploy.yml`).

**Yeniden üretme**: tasarım `src/lib/og/cizim.ts` içindedir; değiştirince `OG_SURUM` değerini artırın. `node --experimental-strip-types scripts/og/olc.mts /tmp/og-olc` örnek kartları iki yerleşimle yazar. Gerçek veriyle bakmak için önizleme derlemesi (yukarıdaki komut) sonrasında `dist-seo/og/` açılır; `seo-dist.test.ts` her iki görselin varlığını, boyutunu ve meta etiketlerini denetler.

## Kalanlar

**Origin trial jetonu**: araçların bayraksız Chrome'da da görünmesi istenirse origin trial'a kayıt olunup jeton `<meta http-equiv="origin-trial">` olarak eklenir; deneme Chrome 156'da biter.

**Ünite adı kuralı**: ders sayfası ve `ozet.md` ünite başlığını aynı önceliklerle seçer, ama kod iki yerdedir. Ders sayfası sadeleştirilirken bu seçim tek bir yardımcıya taşınabilir.


## 31.12.2026: arama, video kaynakları ve ölçüm

- Google Search Central [AI arama rehberi](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) uyarınca yeni anahtar kelime sayfaları, hayali şema veya AI dosya çoğaltımı yerine mevcut kanonik ders sayfasında gerçek kaynak, doğrulanmış programlar, video başlığı ve zaman kodlu bölüm bağlantıları görünür hale getirildi. Çalışma odası noindex politikası ve soru bankası değişmedi.
- Mevcut video eşlemesi 82 ders/160 benzersiz YouTube videosu ve 3866 bölüm girdisi içeriyor. Gerçek yükleme tarihi, açıklama, süre/thumbnail doğrulanmadan VideoObject veya video sitemap üretme. Google'ın [video SEO rehberi](https://developers.google.com/search/docs/appearance/video) ana içeriği video olan sayfalar üzerinde gerekli koşullar öngörür; ders/soru sayfasını sahte izleme sayfası olarak işaretleme.
- 31 Aralık canlı sitemap index ve beş alt dosya HTTP 200, XML geçerli, aynı kanonik alan adında toplam 3112 URL. Lastmod veri kaynağı yok; bugünün tarihi her derse yazılmaz. Search Console eski couldn't fetch kaydı yeniden gönderimle doğrulanmalı.
- Google Analytics 4 gerçek web akışının Enhanced Measurement ayarı kapalı, yalnız page views. [Basic consent mode](https://developers.google.com/tag-platform/security/guides/consent?consentmode=basic): tag, izin olmadan yüklenmez; sorgu/parça/referrer, öğrenci cevabı, e-posta ve kullanıcı kimliği ölçüm parametresi olarak gönderilmez. Reklam sinyalleri kapalı; mevcut Cloudflare ölçümü ayrı korunur. Kod src/lib/google-analytics.ts, src/components/GoogleAnalyticsConsent.astro. GitHub Pages build ayarları PUBLIC_GA4_MEASUREMENT_ID (public ID) ve PUBLIC_GA4_ENABLED. Production'da etkinleştirmeden önce GA4_ENABLED=true repository variable, Enhanced Measurement kapalı olduğunun gerçek akışta tekrar kontrolü, saklama/yurt dışı aktarım/veri sorumlusu aydınlatması ve KVKK uygunluk değerlendirmesi, rıza kabul/ret/geri alma ağ testi gerekir. Varsayılan kapalıdır. [GA4 pageview kılavuzu](https://developers.google.com/analytics/devguides/collection/ga4/views) ve [KVKK çerez rehberi](https://www.kvkk.gov.tr/SharedFolderServer/CMSFiles/fb193dbb-b159-4221-8a7b-3addc083d33f.pdf) temel referanslardır; teknik uygulama hukuki uygunluk garantisi değildir.

### Arama görünürlüğü: gerçek sorgu örneği (31.12.2026)
Koordinatörün gözlemi: Google'da `AUZEF anne baba eğitimi çıkmış sorular` sorgusu, kişiselleştirme kapalı (pws=0, İstanbul IP konumu; oturum açık, gizli pencere değil). İlk sonuç sayfasında WildGenie 2:38:42 vize soru çözümü video bloğunda, AUZEF Çocuk Gelişimi Vize/Final Podcasts oynatma listesi organik sonuçta bulundu; portal bulunmadı. AI Overview lolonolo/mobildefter/sorucum kaynaklarını gösterdi. Bu tek sorgu anlık gözlemdir; bütün sorguları, sıralama sebebini veya dizine eklenme durumunu kanıtlamaz. Önce ortak SEO ve gezinme düzeltmelerinin testleri, ardından Search Console gerçek URL ve sorgu performansı izlenmeli.

### Takip edilecek ölçümlü performans işi
Layout tüm sayfalarda KaTeX CSS ve iki CDN betiğini yüklüyor. Matematik içeriği ve dinamik yüklenen soru DOM'unu koruyarak yalnız matematik gerçekten gerektiğinde yükleme; çevrimdışı, Safari/iOS ve ilk/sonradan açılan soru denetimiyle ayrı ölçümlü değişiklik yapılmalı. Bu sürümde doğrulanmamış global değişiklik yapılmadı.

### 31.12.2026 — Ders üretim önceliği için izinli, toplu etkinlik ölçümü
İstenen karar: hangi gerçek derslere ilgi olduğu ve hangi derslerde çalışma başladığı. GA4 Enhanced Measurement (özellikle site araması ve form etkileşimi) kapalı kalır; ikinci GTM etiketi/modeli yok. Mevcut basic consent etiketi kullanılır. Sayfa ölçümüne verilmiş eski onay, genişleyen kapsam için yeterli değildir; v2 açık izin gerekir, v1 ret otomatik korunur. Her gönderimde güncel izin kontrol edilir, başka sekmeden ret de GA etiketini devre dışı bırakır.

| Sabit olay adı | Gerçek koşul | Öncelik kararı |
|---|---|---|
| course_open | Gerçek kanonik ders sayfası açılışı | Ders ilgisi; var olan sayfa yolu raporuyla karşılaştır |
| study_room_open | Gerçek çalışma odası sayfası | Anlatım/oda talebi |
| quiz_start | Kullanıcı çözme düğmesine dokunur ve kip gerçekten açılır | Çalışmaya başlama niyeti |
| offline_download_complete | Kullanıcının başlattığı ilk indirme veya yarım indirmeyi sürdürme `tamam` döner | İçeriği çevrimdışı taşıma isteği |
| course_search_select | Gerçek site arama sonucu ders bağlantısı seçilir | Portal içi ders keşfi; yazılan arama metni değil |

Olaylar sayfada geçici olarak yinelenmez; oturum/cihaz için portal tarafından üretilen kalıcı olay geçmişi yoktur. Yalnız `institution_id` (herkese açık dört üniversiteden biri), `course_id` (gerçek kanonik ders slug'ı), sorgusuz/parçasız genel `page_location`, boş `page_referrer`. Ders seçimi olayında sayfa konumu gerçek arama sayfasının güvenli genel karşılığıdır; hedef ders parametrededir. Öğrencinin cevapları, doğru/yanlış, soru ID'si, ham arama metni, kişi adı, e-posta, kullanıcı kimliği, kayıtlı ilerleme ve reklam sinyali gönderilmez. Google'ın izinli etiketi yine analitik çerez tanımlayıcılarını ve cihaz/ağ bilgilerini işleyebilir; bunlar "tamamen anonim" iddiası değildir. Bağlantısız eylemler için sonradan gönderilmek üzere yeni bir telemetri kuyruğu oluşturulmaz; kapalı sekmede arka plan indirmesi rapora dahil değildir. Otomatik sürüm güncellemesi indirme talebi olarak sayılmaz.

**GA4 raporu:** Etkinlikler raporunda olay adı ve olay sayısı; Keşifler'de filtre olarak olay adı, satır olarak mevcut Sayfa yolu (ders/oda açılışları), gerektiğinde olay kapsamlı `institution_id` özel boyutu. `course_id` parametresi aramadan seçilen hedefi gerçek sayfa konumunu çarpıtmadan karşılaştırmaya yarar; binlerce ders olduğu için yüksek kardinaliteye sahip, standart raporda "(other)" altında birleşebilir. Önce mevcut sayfa-yolu raporu ve düşük kardinaliteli üniversite boyutu değerlendirilmeli; hedef ders bazında arama/indirme analizi için gerekiyorsa `course_id` olay kapsamlı özel boyut olarak ayrıca kaydedilir (bu işte hiçbir GA4 yönetim kaydı oluşturulmadı). GA4 gerçek veri toplandıktan sonra rapor gecikmesi olabilir. [Google olayları](https://developers.google.com/analytics/devguides/collection/ga4/events), [olay parametreleri](https://developers.google.com/analytics/devguides/collection/ga4/event-parameters) ve [özel boyutlar](https://support.google.com/analytics/answer/14240153).
Google dış aramalarındaki gerçek sorgu kelimeleri yalnız Search Console toplu sorgu raporundan ayrıca değerlendirilir. Portal içi arama metni toplanmaz; `course_search_select` arama sonucundan gerçekten seçilen dersi ifade eder. Olay sayısı rıza veren ziyaretçilerin toplam olay adedidir, öğrenci sayısı veya tüm talep değildir. Üretim önceliği birden çok haftanın verisi, gerçek kitap/soru kaynakları ve kullanıcı talepleri birlikte değerlendirilerek belirlenmeli.
- Yerel gerçek sayfa tarayıcı deneyi (375px Chrome): GA kapalı geliştirme sunucusundan gerçek AUZEF Anne Baba Eğitimi sayfası, çalışma odası ve site arama sayfası; test paneli üzerinden aynı gerçek modül sahte `G-TEST123` ile çağrıldı, bütün dış istekler engellendi ve Google etiketi isteği yerel boş kayıtçıyla karşılandı. İzin öncesi 0; dört test etiketi isteği yakalandı, gerçek çözme düğmesi kip false→true, gerçek arama sonucu tıklaması yalnız açık ders kimliği, oda açılışı, sonra ret/yeniden yükleme +0 etiket. Çevrimdışı tamamlanma dinleyicisi ayrı açıkça işaretli test olayından doğrulandı; bu test gerçek yeni ders indirmesi ya da canlı GA4 trafiği üretmedi. Eski v1 onayında yeni izin gösterildi (0 etiket), v1 redde panel otomatik açılmadı (0 etiket). Birim testleri sabit olay alanlarını, v1→v2 geçişini, ret ve farklı sekmede ret bayrağını denetler.
- Ayrı iki-sekme gerçek tarayıcı deneyi: sahte izinli iki açık ders sayfası, birinci sekmede ret; ikinci sekmede GA devre dışı bayrağı etkinleşti ve gerçek çözme düğmesine dokunulduktan sonra ölçüm komut sayısı 6→6 kaldı. İki sahte tag isteği yakalandı; 0 gerçek dış gönderim. Son 15/15 analitik birim testi; portal tip denetimi 325 dosya/0 hata.


## 1 Ocak 2027: gerçek sitemap ve ölçüm denetimi

- 31 Aralık Search Console son okuma hata, 0 keşfedilen URL; 1 Ocak 03:35 TSİ ana sitemap ve 03:37 ATA alt sitemap Google Inspection Tool canlı testi Page fetch Successful, Crawl allowed Yes. Beş alt XML HTTP 200, 3.112 URL, 15/15 örnek kanonik; 28 Aralık indeksleme raporu yalnız bir indeksli URL gösteriyor. Canlı erişim, sitemap işleme ve indeksleme ayrı kabul adımlarıdır. Gereksiz tekrar gönderme yerine yeni okuma ve keşif sayısı izlenir.
- D1 sayaç günlük UTC, IP ve kullanıcı aracısı ile güne göre dönüştürülen özet anahtar kullanır; basit bot/crawl/spider/headless filtresi her otomasyonu ayırmaz. 30 Aralık 1.581 ve 31 Aralık 3.241 tekil ziyaret-gün kaydı; gerçek kişi veya SEO atfı değildir. `/ozet` yalnız en çok tekil kaydı olan 200 sayfayı verir; ekrandaki gösterim toplamı bunlarla sınırlıdır. Bu nedenle kurum toplamı/sayfa gösterimleri bütün site trafiği olarak yorumlanmamalı.

### Talep ile video kapsamını eşleştirme

30 günlük 200 lider sayfa üzerinden Anadolu Görsel İletişim Tasarımı bölüm sayfası 383, ATA Grafik Sanatlar 285 gösterim; Tasarım Uygulaması I ders+materyal+çalışma 161, Anne Baba Eğitimi 130 ve Anadolu İlahiyat Arapça I 96. Bunlar sayfa gösterimi toplamıdır, benzersiz öğrenci sayısı değildir. 31 Aralık AUZEF Yabancı Dil I çalışma odası 120, ATA Temel Bilgi Teknolojileri I çalışma odası 66, ATA Hukukun Temel Kavramları çalışma odası 33 gösterim.

Kanalın 427 yüklemesi ve portal medya kaydı karşılaştırıldı. Tasarım Uygulaması I (GİT411U) vize OGpkD5Ds57A Ü1–5 (289 görüntüleme), final IOOaEF9y8ng Ü5–6 (23 görüntüleme) mevcut; kaynak Ü7, 65 soruluk banka Ü1–6. Resmî sınav kapsamı doğrulanırsa yalnız eksik Ü7 içeriği, mevcut yayınlar korunarak değerlendirilmeli. Anadolu Almanca I 1.271 ve Fransızca I 787 soruyla yeni içerik adayı (resmî 14 haftalık izlence mevcut; soru üniteleri eşleştirilmeli). Arapça I 472 soru, 94 ünite 0 kayıt; resmî kapsam önce. Ortak derslerde bir gün içindeki yakın, hemen hiç tekrarsız hitler otomatik trafik olabilir. Hazır yayınları başlık eşleşmesiyle değil video kimliği/ünite aralığıyla kontrol et; yeni üretim ve yayın ayrı kapılardır.

Zeki 03:44 TSİ: dil derslerinde üretime öncelik verilmesin. Dil dışı adaylar: ATA İşletme Bilimlerine Giriş vize (395 soru, 75/30 günlük 30/7 gösterim, final XmZkgLJugos var), Anadolu HUK101U (717 soru, 40/30, Anadolu kurumuna özel video yok), Temel Anatomi (370 soru, materyaller 89), Bahçe Tarımı (369 soru, 73), Sağlık Kurumları Yönetimi I (560 soru, 56). Son üçü 7 günlük lider 200 listesinde görünmedi; sıfır trafik değildir.

Dar Astro çıktısında eski üç SEO regresyonu yakalandı: standalone GİT411U teslim provası kanonik/OG alt metni eksik (sayfanın işlevi ve CSP korunarak paylaşım ve noindex meta eklendi); indekslenebilir takvim ve dört kurum takvimi OG kart haritasında yoktu (5 açık karta eklendi). Yeni test `STATIK_SAYFALAR` ile `STATIK_KARTLAR` kapsam eşitliğini denetler. Mevcut sitemap index ve robots yolu korunur.

### Sayfa bazlı veri dizini

Kök `/llms.txt`, üniversite ve program altındaki `llms.txt` dosyalarına yönlendirir. Kanonik dersin kendi `llms.txt` dosyası, tam içerik dizini olan `/ders/<üniversite>/<ders>/index.json` adresini gösterir; dizin ünite, açıklama ve medya dosyalarının adreslerini içerir. Çalışma odasının ayrı metin dizini, mevcut manifest ve ünite dosyaları işaretçisini bağlar. Üniversite/programların küçük JSON navigasyon kayıtları `/ajan/index.json` hiyerarşisinde üretilir. Her içerik dosyası yalnız mevcut kaynağa işaret eder; soru metinleri, konu anlatımları veya öğrenci kayıtları başka bir dosyada yeniden üretilmez. Sayfa altındaki **Ajanlar için veri** bağlantıları ve sayfaya özgü metin alternatifi aynı dizinleri gösterir. Kişisel araç/ayar sayfaları dışarı aktarım dizini taşımaz.

`/veri/dersler.json` isteğe bağlı arama kataloğudur; program-ders eşleşmelerini içerir, tekil ders sayısı veya soru bankası değildir. Robots kuralı yalnız bu katalog için açık istisna tanır; geri kalan `/veri/` soru bankaları taramaya kapalı kalır. Önceki `ozet.md` bağlantıları uyumluluk amacıyla korunur, tam ders verisinin yerine geçmez.
