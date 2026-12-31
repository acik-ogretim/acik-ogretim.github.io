# İçerik durumu

`/durum/` sayfası `public/durum.json` dosyasını okur. TanStack Table React adaptörü arama, sıralama, sütun süzgeçleri ve görünürlüğü, satır açma ve sayfalamayı yürütür. Aynı tablo telefonda kartlara dönüşür. Görünür sütunlar `durum-sutunlar` anahtarında yalnız tarayıcıda saklanır. Süzgeçler ve sıralama adrese yazılır. CSV bütün süzülmüş sonuçları içerir; tablo sayfasıyla sınırlanmaz.

## Veriyi yenileme

```sh
npm run durum:uret
node scripts/medya-bagla.mjs
node scripts/auzef-bagla.mjs --yukle
```

Üretici site `data/` ve `src/data/`, kardeş `ders-kitaplari` ve `auzeff-tui` klonlarını okur. Kitap klasörü `KITAP_DIZINI`, üretim klasörü `URETIM_DIZINI` ile seçilir. `medya-bagla` yayımlanmış YouTube kimliklerini bağlar, video yüklemez. Bölüm başlıklarındaki YouTube oynatma listesi de aynı komutla, üretim deposunun `data/yayin/oynatma-listeleri.json` kaydındaki açık (public) kurum/bölüm ve ortak ders listelerinden `data/universities.json` içindeki `youtubePlaylistId` alanına eşitlenir. Kayıt yoksa bağlantı gösterilmez; yeni liste oluşturulmaz. `auzef-bagla` mevcut ses ve videoları içerik karmalı adlarla medya sunucusuna taşır, yayında bulunan dosyayı yeniden göndermez ve yalnız 200 dönen bağlantıyı kaydeder. Üretilen JSON dosyaları kaynak dosyalar değiştikten sonra yeniden üretilip commit edilir; GitHub derlemesi kardeş özel klonları gerektirmez.

Tablo öncelikle aynı üreticinin kayıpsız `/durum-kompakt.json` v2 projeksiyonunu okur; uyumluluk için eski `/durum.json` v1 dosyası geçiş döneminde üretilmeye devam eder. V2 ayrı veri kaynağı değildir. Her iki dosya aynı üretim adımında yazılır; V2 erişilemezse tablo V1 kullanır. Kullanım ölçüldükten sonra V1 uyumluluğu ayrıca değerlendirilebilir.

`node scripts/durum-uret.mjs --ders <kurum/ders> ...` yalnız seçilen satırların tüm metriklerini yeniler; kaynak kapsamı veya ders kimliği değişmişse tam üretim ister. Çıkmış soru sayısı ve toplam çalışma sorusu ayrı tutulur. Kitap içindekilerindeki resmi ünite kapsamı dışında kalan çalışma odası içeriği ayrıntıda işaretlenir, kitap tamamlanma sayısına dahil edilmez.

Yayın adımı `node scripts/durum-uret.mjs --yalniz-video <kurum/ders> ...` ile yalnız ilgili derslerin video bağlantılarını ve video sayaçlarını günceller. Komut mevcut envanteri, YouTube kataloğunu ve medya sözleşmelerini kullanır. Kitap ve üretim klonları olmadan çalışır. Envanterde bir ders bulunamazsa dosyayı yazmadan hata döner.

Kitap sayısı gerçek MDX ünitelerinden gelir; yalnız içindekiler listesi ayıklanmış kitap sayılmaz. Özet ve çalışma kitabı, etkinlik ve özet dosyalarından; yazılı anlatım oda ve senaryo dosyalarından; ses ve döküm medya sözleşmesinden; çıkmış soru sayıları yalnız `source=cikmis-soru` kayıtlarından gelir. Deneme, soru bankası ve kitap sonu soruları çıkmış sınava katılmaz. Aynı soru birden fazla sınavda geçse de toplamda bir kez sayılır. Vize ve final sayılarında ilgili sınavda görünen benzersiz soru sayısı kullanılır.

Bir üniteye ait dosyanın bulunması içerik kalitesinin onayı değildir. Kaynak yoksa `veri yok`, taranmış kaynakta kayıt yoksa `yok`, bilinen toplamdan az ünite varsa `kısmi` yazılır. Beklenen ünite sayısı bilinmediğinde tamamlanma oranı üretilmez. Soru açıklamaları açıklamalı çıkmış soru / toplam çıkmış soru olarak sayılır. Son güncelleme kaynak dosyasının git tarihidir; envanterin üretim saati ayrıca gösterilir. Son 14 gündeki eklemeler git ekleme kayıtlarından gelir. Önceki bir dosyanın içeriğine eklenen maddeler son güncellemede görülür; yeni dosya gibi sayılmaz.

## Doğrulama

```sh
npx vitest run
npx tsc --noEmit
npx astro check
npm run build
DURUM_DIST=dist npm run test:e2e:durum
```

Yerel Chrome kullanılacaksa `PW_CHROMIUM_PATH` verilir. Ekran görüntüleri `/tmp/durum-ekran/` altındadır. Tam derleme için disk yeterli değilse `ONIZLEME_BOLUMLERI` ile önizleme yapılır; canlı tam derleme GitHub Actions kanıtıyla ayrıca doğrulanır. Şema testi her çalışma odası paketini oynatıcının gerçek şemasıyla denetler.

### Ders sayfasında ayrı ses ve video dökümleri (31 Aralık 2026)
Ders medyası, video ve sesin kendi kimliği ve zaman çizelgesine göre döküm bağlantısı gösterir. Ortak `media-transcript` doğrulayıcısı ve `medya/<kimlik>.json` uç noktası konuşma metnini yalnız açıldığında indirir; çevrimdışı paketle aynı baytları kullanır. Sesin zamanları bir videodan türetilmez. Ses bağlantısındaki `dokumKaniti` alanı gerçek üretim kaynağına, ders/URL/süre ve satır özetine bağlanır; eski ses hash bilgisi olmayanı ayrı kanıt türüyle belirtir. Geçersiz veya farklı ses/video kimliği yayımlanmaz. Ders anlatımı ve konu özeti ayrı içerik alanlarıdır.
