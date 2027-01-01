# Çevrimdışı kullanım

Site bir kez açıldıktan sonra internet olmadan da gezilir; indirilen dersler soruları, görselleri ve sohbet verisiyle birlikte cihazda durur. Bu belge yöntemi, önbellek adlarını, sürüm akışını ve tarayıcı sınırlarını anlatır.

## Eski düzen neden çalışmadı

**Yalnız gezilen sayfa saklanıyordu**: elle yazılmış `public/sw.js` kurulumda dört adres alıyordu (`/`, `/manifest.json`, `/favicon.svg`, `/offline`). Üniversite ve bölüm sayfaları ancak çevrimiçi açıldıysa önbelleğe giriyordu; hiç açılmamış bölüm internetsizken açılmıyordu.

**Yedek sayfası da bozuktu**: GitHub Pages `/offline` adresini `/offline/` adresine yönlendirir. Önbelleğe yönlendirilmiş yanıt girdi ve Chrome bir gezinmeye yönlendirilmiş yanıt verilmesini reddeder; çevrimdışı sayfası da açılmıyordu. Anahtarlar da normalleştirilmediği için `/auzef` ile `/auzef/` ayrı kayıtlardı.

**Zayıf bağlantıda sayfa asılı kalıyordu**: strateji "önce ağ, zaman aşımı yok" idi. Bağlantı var ama veri akmıyorsa tarayıcı önbelleğe hiç dönmüyordu.

**Betikler önceden alınmıyordu, sürüm yoktu**: karma adlı JS ve CSS dosyaları yalnız sayfa açılınca saklanıyordu. Önbellek adı sabitti (`acik-ogretim-cache-v1`), sınırsız büyüyordu, `skipWaiting` her güncellemeyi sessizce devreye alıyordu.

## Seçilen yöntem

**Kendi TypeScript service worker'ımız, derlemede üretilen listelerle**: `src/sw/sw.ts` Astro derlemesinin sonunda (`src/integrations/cevrimdisi.ts`, `astro:build:done`) esbuild ile `dist/sw.js` olarak paketlenir. Ön önbellek listesi, bölüm sayfaları listesi ve sürüm kimliği `dist/` içindeki gerçek dosyalardan, içerik karmasıyla üretilip pakete gömülür.

Workbox (`@vite-pwa/astro` ya da `workbox-build injectManifest`) da değerlendirildi. Şu nedenlerle kendi çalışanımız seçildi:

- **Derleme boyutu**: tam derleme yaklaşık 2 GB ve binlerce ders sayfası içerir. Workbox `globPatterns` ile `dist/` altını tarar; ders sayfalarını dışarıda bırakan desenler yazmak, kendi listemizi yazmaktan daha kırılgandır. Kendi listemiz sayfayı adıyla seçer.
- **Ders indirme modeli**: bir dersin sayfası, `/veri` dosyası, ders paketi (soru ünite dosyaları), materyal sayfası, görselleri ve betiklerinin geçişli bağımlılıkları tek bir "paket" olarak indirilir, silinir ve sürümlenir. Workbox'ın yönlendirme stratejileri bunu taşımaz; paket mantığını yine kendimiz yazmamız gerekirdi.
- **Bağımlılık ve disk**: Workbox derleme araçları onlarca megabayt bağımlılık getirir. esbuild zaten Astro ile kurulu.
- **Tip güvenliği**: çalışan, sayfa ve derleme aynı saf modülü (`src/lib/cevrimdisi/anahtar.ts`) ve aynı Zod şemalarını (`sema.ts`) kullanır. Anahtar biçimi, önbellek adı ve manifest yapısı tek yerde tanımlıdır. Çalışan kendi `tsconfig` dosyasıyla WebWorker tipleriyle denetlenir: `npx tsc -p src/sw`.

Workbox belgelerinden alınan ders: `injectManifest` desenleri bütün varlık türlerini kapsamazsa çalışan eksik dosya hatası verir. Bizim listemiz sayfaları adıyla, `/_astro/` altını bütünüyle alır.

## Dosyalar

- `src/lib/cevrimdisi/anahtar.ts`: önbellek adları, URL normalleştirme (`/x`, `/x/`, `/x/index.html` tek anahtar), ders yolu ayrıştırma, sayfadaki varlıkları bulma. Saf, birim testli.
- `src/lib/cevrimdisi/sema.ts`: sürüm manifestleri ve ders kaydı için Zod şemaları.
- `src/lib/cevrimdisi/paket.ts`: bir dersi indirir, sürdürür, siler. Sayfada ve çalışanda (Background Fetch sonrası) aynı kod çalışır.
- `src/lib/cevrimdisi/istemci.ts`: sayfa tarafı; manifest okuma, indirme seçimi (Background Fetch ya da sayfa içi), durum, bakım, yıldızlı dersler, alan bilgisi, kalıcı depolama.
- `src/lib/cevrimdisi/kayit.ts`: her sayfada `Layout.astro` başlatır; çalışanı kaydeder, "Yeni sürüm hazır" bandını gösterir, çevrimdışı işaretini ve bağlantı soluklaştırmayı yönetir, bölüm sayfalarını arka planda ister, bakımı çalıştırır.
- `src/lib/cevrimdisi/ders-dugmesi.ts`: ders kartındaki "Çevrimdışı için indir" çipi ve ilerleme şeridi. Menüdeki `cevrimdisi` eylemi (`eylemler.ts`) aynı çipe tıklar.
- `src/lib/cevrimdisi/liste.ts`: indirilen dersler listesi (`/cevrimdisi/` ve `/offline/`).
- `src/sw/sw.ts`: service worker. `src/integrations/cevrimdisi.ts`: derleme adımı. `scripts/cevrimdisi-uret.mjs`: var olan bir `dist/` için aynı adımı yeniden çalıştırır.
- Sayfalar: `src/pages/cevrimdisi.astro` (yönetim), `src/pages/offline.astro` (kayıtlı olmayan sayfanın yerine gelen sayfa), `derslerim.astro` ("Yıldızlı dersleri çevrimdışı tut").
- Stil: `src/styles/cevrimdisi.css`.

## Önbellekler

| Ad | İçerik | Sürüm |
|---|---|---|
| `ao-kabuk-<sürüm>` | Ana sayfa, üniversite sayfaları, Derslerim (eski /ilerleme/ bağlantısı bu sayfaya yönlenir), Ara, Ayarlar, Kayıtları taşı, rehber, gizlilik, kullanım koşulları, telif, hakkımızda, iletişim, offline, çevrimdışı; `manifest.json`, simgeler, üniversite logoları, `/veri/dersler.json` | Her çalışan sürümünde yeni ad; eskisi `activate` sırasında silinir. Revizyonu aynı olan dosya eski kabuktan kopyalanır, yeniden indirilmez. |
| `ao-varlik` | `/_astro/*` (JS, CSS) | Ad içerik karması olduğu için tek önbellek. `activate` ve her indirme sonrası budanır: yeni kabukta ya da bir indirilmiş dersin kaydında geçmeyen dosya silinir. |
| `ao-bolum-v1` | Bölüm sayfaları | Arka planda, düşük öncelikle (`priority: "low"`), öğrencinin üniversitesi önce, mesaj başına 25 sayfa. Revizyonu değişen ya da sitede kalmayan sayfa `activate` sırasında silinir. Ayarı: `cevrimdisi-bolumler` (`/cevrimdisi/`). Tasarruf modunda (`saveData`) çalışmaz. |
| `ao-ders-v1` | İndirilen dersler: sayfa, materyal sayfası, `/veri/<uni>/<ders>.json`, ders paketi (`/ders/<uni>/<ders>/index.json` ve dizinin `dosyalar` listesindeki `unite/<n>.json` dosyaları; sorular sayfaya bunlardan çizilir), `/_img/*` (sayfanın ve ünite dosyalarının adını verdiği görseller) ve ders başına bir kayıt (`/__cevrimdisi__/<uni>/<ders>.json`) | Kayıt sürümü `v: 1`. |
| `ao-sayfa-v1` | Gezilen sayfaların kopyası | Son 3 ders sayfası, diğer sayfalardan son 60. İndirilen ders buraya yazılmaz; silinen dersin ziyaret kopyası da silinir. |
| `ao-dis-v1` | Google Fonts, KaTeX, çalışma anında görülen görseller | Bayat ama hızlı (stale while revalidate); görseller 300 kayıtla sınırlı. |

Kullanıcı verisi (cevaplar, kaldığın yer, favoriler, ayarlar) `localStorage` içindedir; hiçbir önbellek işlemi ona dokunmaz.

## Yönlendirme

- **Gezinme**: önce ağ, 3 saniye beklenir. Ağ cevap vermezse sırasıyla kabuk, indirilmiş ders (`/uni/<herhangi bölüm>/ders/` aynı indirmeyi açar, çünkü ortak ders tek kanonik sayfadadır), bölüm sayfası ve gezilen sayfa denenir. Hiçbiri yoksa ağ 15 saniyeye kadar beklenir, sonra `/offline/` aynı adreste gösterilir.
- **`/_astro/*`**: önce önbellek.
- **Diğer aynı kaynaklı dosyalar**: kabuk, indirilen ders, sonra ağ, en son çalışma anı kopyası.
- **Sürüm dosyaları ve `sw.js`**: her zaman ağdan, önbelleğe girmez.

## Ders indirme

1. Sayfa `/cevrimdisi-surum.json` (kabuk sürümü, üniversite başına karma) ve `/cevrimdisi-surum/<uni>.json` (ders başına `[kanonik yol, içerik karması, bayt]`) dosyalarını okur. Her üniversitenin manifesti ayrıdır; öğrenci yalnız indirdiği derslerin üniversitesini indirir.
2. Background Fetch varsa (Chromium) sayfa, materyal, veri dosyası ve paket dizini (`index.json`) tarayıcının arka plan indirmesine verilir; sayfa kapansa da sürer; bitince çalışan ünite dosyalarını, görselleri ve betikleri tamamlar. Yoksa ya da başarısız olursa indirme sayfada yürür. `cevrimdisi-on-plan=1` sayfa içi indirmeyi zorlar (testler bunu kullanır).
3. Kayıt önce "yarım" olarak yazılır ve her dosyadan sonra güncellenir. Kesilen indirme bir sonraki dokunuşta ya da bakımda kaldığı yerden sürer: aynı karmada saklı dosyalar yeniden indirilmez.
4. İlerleme, çözülmüş gövde baytının manifestteki toplam boyuta oranıdır. Background Fetch yalnız sıkıştırılmış baytı bildirdiği için o yolda yüzde yerine inen miktar yazılır.
5. Görseller içerik karmasıyla adlandırıldığı için dersler arasında paylaşılır; bir ders silinince başka dersin kullandığı görsel kalır.

## Sürüm ve güncelleme

**Ders içeriği**: karma, ders sayfasının `/_astro/` adları ve Astro'nun `data-astro-cid` öznitelikleri çıkarılmış hâlinden, veri ve materyal dosyasından ve görsel adlarından hesaplanır (ders paketinin bütün dosyaları ve adlarını verdiği görseller dahil). Yalnız betik değişen bir derleme dersleri "güncel değil" göstermez. Karma farklıysa ders kartında ve `/cevrimdisi/` satırında "Güncelleme var" yazar; "Güncelle" dersi yeniden indirir. Karma aynı ama kabuk sürümü farklıysa (betik adları değişti) bakım dersi sessizce yeniler.

**Uygulama**: çalışan `updateViaCache: "none"` ile kaydedilir, uzun açık sekmeler 20 dakikadan sonra öne gelince güncelleme arar. Yeni çalışan kurulup bekleyince üstte "Yeni sürüm hazır" bandı çıkar. `skipWaiting` yalnız "Yenile" dokunuşuyla gelen `atla` mesajıyla çalışır; sayfa ancak o zaman yenilenir. İlk kurulum sayfayı sessizce denetimine alır (`clients.claim`).

**Bakım** (`istemci.ts` `bakim`): çevrimiçiyken en çok yarım saatte bir yarım indirmeleri sürdürür, betikleri eskiyen dersleri yeniler, "Yıldızlı dersleri çevrimdışı tut" açıksa eksik ya da değişen yıldızlı dersleri indirir.

## Ölçüm (21 Kasım 2026, AUZEF Çocuk Gelişimi önizlemesi)

- Kabuk: 184 dosya, 4,5 MB (çözülmüş). Bunun 3,3 MB'ı `/_astro/` (gzip ile yaklaşık 0,9 MB aktarım). Tam sitede `/veri/dersler.json` yaklaşık 11.000 satırla 3 MB civarına çıkar; kabuk böylece 8 MB dolayına varır.
- Bölüm sayfası ortalama 167 KB (gzip 21 KB). Tam sitedeki 223 bölüm sayfası çözülmüş hâliyle yaklaşık 37 MB, aktarımda 4,7 MB tutar; bu yüzden kabuğa girmez, arka planda kademeli iner.
- Ders başına indirme (sayfa, veri, materyal): en küçük 0,9 MB (Yabancı Dil II), ortanca 1,75 MB, en büyük 4,2 MB (Bilimsel Araştırma Teknikleri).

## Tarayıcı sınırları

**Kota (Safari 17 ve sonrası)**: tarayıcı uygulamalarında ve bağımsız açılan ana ekran uygulamalarında köken başına diskin yüzde 60'ı, toplamda yüzde 80'i. Silme köken bütünüyle ve son kullanıma göre yapılır; kalıcı moddaki kökenler dışarıda kalabilir. `persist()` sezgisel olarak verilir; ana ekrana eklenmiş olmak bunlardan biridir. `estimate()` desteklenir. Kaynak: [WebKit, Updates to Storage Policy (10 Ağustos 2023)](https://webkit.org/blog/14403/updates-to-storage-policy/).

**Yedi gün kuralı (Safari 13.1, iOS 13.4 ve sonrası)**: Safari, yedi gün boyunca kullanıcı etkileşimi olmayan sitenin betikle yazılabilen bütün depolamasını siler; service worker kayıtları ve önbellekleri de buna dahildir. Ana ekrana eklenen web uygulamaları Safari'nin parçası sayılmaz, kendi gün sayacını tutar; WebKit bunların birinci taraf verisinin silinmesini beklemediğini yazar. Kaynak: [WebKit, Full Third-Party Cookie Blocking and More (24 Mart 2020)](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). Bu yüzden `/cevrimdisi/` iPhone ve iPad'de, site ana ekrandan açılmıyorsa "Ana ekrana ekle" adımlarını gösterir.

**Kalıcı depolama**: `navigator.storage.persist()` sonucu tarayıcıya göre değişir; `/cevrimdisi/` isteğin sonucunu ve `persisted()` durumunu gösterir, izin gelmezse siteyi sık açmayı ya da ana ekrana eklemeyi önerir.

**Background Fetch**: yalnız Chromium tabanlı tarayıcılarda (Chrome 74, Edge 79, Samsung Internet 11.1 ve sonrası); Safari ve Firefox desteklemez. Kaynak: [caniuse, Background fetch](https://caniuse.com/wf-background-fetch). Desteklemeyen tarayıcıda indirme sayfa açıkken sürer, kesilirse kaldığı yerden devam eder.

**`setOffline` ve testler**: Playwright'ın `context.setOffline(true)` ayarı çalışanın isteklerini de keser; senaryolar gerçekten önbellekten açılmayı sınar.

## Sınama

```bash
npx vitest run src/lib/cevrimdisi          # anahtar, paket (bellek içi Cache Storage ile)
npx tsc -p src/sw                          # çalışan tipleri
ONIZLEME_BOLUMLERI="auzef/cocuk-gelisimi" NODE_OPTIONS=--max-old-space-size=1800 npx astro build --outDir /tmp/dist-cd
CEVRIMDISI_DIST=/tmp/dist-cd PW_CHROMIUM_PATH=/opt/pw-browsers/chromium_headless_shell npm run test:e2e:cevrimdisi
rm -rf /tmp/dist-cd                        # önizleme yaklaşık 100 MB
```

E2E senaryoları (`tests/e2e/cevrimdisi.spec.ts`, 390x844 telefon ve 1280x800 masaüstü) derlenmiş siteyi GitHub Pages gibi sunan `tests/e2e/cevrimdisi-sunucu.mjs` üzerinde çalışır. Sunucunun `/__test/` kancaları yavaş ağ, ders içeriği değişikliği ve yeni çalışan sürümü benzetir. Senaryolar: kabukla gezinme, indir, çevrimdışı çöz ve yenile, indirilmemiş ders ve çevrimdışı sayfası, silme, "Güncelleme var", "Yeni sürüm hazır" ve yavaş ağda 3 saniyelik geçiş. Ekran görüntüleri `E2E_EKRAN` klasörüne yazılır; açıp bakılır.

### 31 Aralık 2026 — İçeriğe bağlı sürüm ve çalışma odası
- Ders paketinin `index.json` içindeki üretim saati, aynı içeriği her derlemede değiştiriyordu. Artık gerçek dizin alanları ve dosya içeriklerinin SHA-256 değerleri sürümü belirler. Eski `uretim` alanı okunabilir, yeni üretimde tahmini tarih basılmaz.
- Bir dersin tamamı güncel görünse bile tek bir ünite değişebilir. Yeni indeks her ünitenin gerçek bayt özetini taşır; Cache API içindeki aynı baytlar yeniden indirilmez. Uyuşmayan veya eksik dosya yeniden alınır. Eski hash'siz paketlerde önceki davranış korunur. Ağdan gelen dosya beklenen hash ile uyuşmazsa yarım durum korunur ve yeniden deneme istenir.
- Çalışma odası zaten ders indirme kapsamındadır. Derleme artık yalnız ilgili dersin gerçek oda sayfası, manifesti, üniteleri ve işaretli kendi HTML eklerini boyut/sürüm hesabına katar; eski manifestler yalnız dağıtım klasöründe gerçek ünite hash'leriyle zenginleştirilir. Burada tüm oda dosyalarını yeniden üretme veya derslerin soru/ilerleme verilerini değiştirme yoktur.
- Gerçek ölçüm: ATA AÖF İnkılap I canlı HTML 137.444 bayt (gzip tahmini 27.666), soru indeksi 1.524 bayt, 15 ünite toplamı 532.144 bayt. ATA Tipografi manifesti 18.752 → 19.816 bayt (+1.064); 14 ünitenin 2.040.790 baytı, değişmediklerinde tekrar indirilmemiş olur. Bunlar paket dosyası boyutları, gerçek cihazdaki toplam trafik değil.
- SW yeni etkinleşmede eski uygulama kabuğunu/eskimiş önbellek adlarını kaldırır; ders cache adı ve öğrenci ilerleme localStorage kayıtları korunur. Bu değişiklik mevcut oda URL'lerini ve pedagojik içeriği değiştirmez. Ders sayfası ve çalışma odası merkezi, gerçek oda varlığını ortak kanonik `calismaOdalari()` kaynağından kontrol eder.
- Yeni gerçek ATA İnkılap indeksi lokal geliştirme önizlemesinde iki ardışık istekte bayt bayt aynı: 2.680 bayt (gzip tahmini 1.061), 15 soru ünitesinin içerikleri aynı 532.144 bayt, `uretim` yok. Bu küçük indeks artışı bir güncellemede aynı içeriklerin tekrar transferini önler.
- 320/375/1280 genişlikte gerçek ATA İnkılap soru sayfası, çalışma odası ve kanonik geri bağlantısı HTTP 200; yatay taşma ölçülmedi. Hazır olmayan bir oda linki gösterilmez.

### Uzun soru sayfası ve mobil yazdırma
- Gerçek ATA AÖF Gazeteciliğe Giriş 368 soru, çalışma odası yok. 375px Chrome 4× CPU yavaşlatma ve dış istekler engelli geliştirme önizlemesinde, ilk ölçüm 8 uzun görev toplam 1.821ms/en uzun 561ms; ünitelerin paralel indirilip sırayla event-loop arası verilerek çizilmesi ve QuizPlayer'ın mevcut soru kayıtlarını kullanması sonrası 7 görev toplam 1.423ms/en uzun 462ms. Tam 368 soru yine DOM'da, 16.655 düğüm ve yatay taşma yok. Bu tek laboratuvar ölçümünde yaklaşık %22 daha az bloklama; gerçek iOS cihazı ve üretim CWV ölçümü değil. İlk HTML açılış süresi 592→1.036ms (geliştirme önizlemesi), bu nedenle toplam açılış hızlandı iddiası yok.
- Yerel TanStack Virtual mevcut fakat ana soru ekranı henüz sanal liste değil. Tam sanallaştırma; filtre, arama, doğal tarayıcı bulma, soru kimliği/ilerleme ve tüm seçilen soruların yazdırma davranışıyla ayrı doğrulanmalıdır. Şu aşamada bunların DOM kimliği korunur.
- Yazdırma ayrı ikinci soru ağacı üretmiyordu; hazır olmayan içerik için pencereyi kapatıp gecikmeli `window.print()` çağırıyordu. Mobil tarayıcı kullanıcı hareketini yitirebilir. Şimdi pencere açıkken hazırlanma bilgisi ve hazır olunca doğrudan dokunuşta yazdırma var. 320px, gerçek 368 soru, ünite isteklerine 800ms gecikme ile testte düğme önce kapalı, tüm sorular hazırken açık, tek dokunuş tek `window.print` çağrısı; tarayıcı çağrısı simüle edildi, iOS yerel dialogu ölçülmedi. Eksik ünite durumunda tamamlanmış yazdırma engellenir, Paylaş → Yazdır alternatifi gösterilir.

### Uygulama sürüm değişimi: kullanıcı çalışmasını kesmeden
Eski yapı `kayit.ts` içinde her kurulu bekleyen worker için "Yeni sürüm hazır / Yenile" gösteriyor; kapatmak yalnız mevcut belgedeki bandı siliyordu. Worker `skipWaiting` yapmıyordu; öğrenci yeni sayfaya geçse bile bekleyen sürüm yeniden bant gösteriyordu. Ünite indeksindeki değişken üretim zamanı da gereksiz sürüm değişimi yaratıyordu (yukarıdaki içerik hash'iyle düzeltildi).

- Boş ana sayfa veya üniversite/bölüm kataloğunda kullanıcı giriş/etkileşim başlatmamışsa bekleyen worker ile güvenli otomatik geçiş görüşülür. Worker gönderenin gerçek URL'sini ve diğer açık pencereleri kontrol eder; başka pencere varsa kendiliğinden geçmez.
- Otomatik yeniden yükleme yalnız aynı uygun boş gezinmede, sürüm başına oturumda bir kez yapılır. Worker kurulum süresinde kullanıcı bir tuşa/düğmeye dokunursa veya form/dialog açılırsa otomatik yeniden yükleme olmaz.
- Soru/çalışma odası ve diğer iş sayfaları güvenli manuel tercihe bırakılır. "Sonra" seçimi bekleyen sürüm için oturumda hatırlanır; ilk worker kurulumu ve başka pencerede devam eden çalışma zorla yenilenmez.
- Gezinmelerde mevcut ağ öncelikli 3 saniyelik sınır ve geçerli cache/offline dönüş korunur. Değişmeyen hash'li statik varlıklar cache-first, font/KaTeX stale-while-revalidate; içerik dosyaları ayrı hash kurallarıyla güncellenir. Tüm sayfaları cache-first yapıp eski ders içeriğini kalıcı göstermiyoruz.
- İlk üretim önizlemesi sonrası gerçek tarayıcı SW testinde aktif soru yanıtı, boş katalog otomatik sürüm ve diğer pencere, çevrimdışı kayıtların korunması ayrı koşullar olarak denetlenir.
- Koordinatörün A1 gerçek Git geçmişi denetimi: `626aa565` (2 Aralık) çalışma odasına TanStack `transcriptVirtualizer` ve `questionsVirtualizer` eklemiş; `537692d0` (3 Aralık) bozuk liste sanallaştırmasını Base UI Tabs ile değiştirmiş, ünite çekmecesi virtualizer'ını korumuş. Ana soru rotasının eski sanal liste kullandığına dair kanıt yok. Bu sebeple eski bozuk bileşeni geri getirip var olan arama/filtre/yazdırmayı bozmak yerine ortak soru kayıtlarından görünümün ayrılması ve erişilebilirlik/e2e ile ayrı sanallaştırma çalışması gerekiyor.
- Doğrulama: gerçek AUZEF Çocuk Gelişimi filtreli üretim derlemesi 164 HTML sayfası/50 ders indeksi, 3dk44sn, çıkış 0; worker `f3c5dd0c7fcc`, 213 kabuk dosyası 5,3 MB, bölüm kabuğu 0,2 MB. Anne Baba Eğitimi gerçek derleme manifestindeki ünite SHA-256 alanı mevcut. Mobil Chrome gerçek SW E2E 5/5: çevrimdışı kabuk, cevap durumunun bilinçli yenileme sonrası aynı kalması, boş katalog otomatik geçiş/tek yeniden yükleme ve çevrimdışı devam, başka pencereyi koruma, aynı sürümde "Sonra" tekrar görünmeme. Bunlar yerel üretim önizlemesi; canlı dağıtım değildir. Kök manifestteki `olusturma` yalnız oluşturulma zamanı; worker sürüm hash'i bu alanı değil gerçek kabuk ve üniversite içerik hash'lerini kullanır.
- Masaüstü Chrome aynı üretim önizlemesinde 6/6: gerçek indirilen ders çevrimdışı soru cevabı/reload, aktif çalışma manuel sürüm, boş katalog otomatik sürüm, diğer pencereyi koruma, aynı sürümde bildirim bastırma ve 3 saniye gecikmeli ağdan geçerli cache dönüşü. Mobil+masaüstü gerçek tarayıcı SW toplam 11/11; ayrıca offline paket/anahtar 26/26 birim testi. Apple Safari yerel PWA testi yapılmadı; kullanılan geldiği gibi Service Worker/MessageChannel standart, destek yoksa mevcut normal web gezinmesi sürer.

### Güncelleme ile izin kartı ve indirme çakışması (31 Aralık 2026)
Mobilde yeni sürüm bandı Analytics izin kartının üstüne biniyor ve devam eden ders indirmesinde yenileme sunuyordu. İzin kartı açıkken veya yerel indirme sürerken bandı gizle; otomatik/elle yenilemeyi ve çok kısa süreli aktivasyon yarışında yeniden yüklemeyi engelle. İndirme sonlandığında bekleyen sürüm bandı yeniden görünür. Ziyaret analizi onayının içeriği ve ders indirmenin çalışma biçimi değişmez. E2E 6e gerçek servis çalışanı ve ders indirmesi üzerinden bu akışı sınar.
