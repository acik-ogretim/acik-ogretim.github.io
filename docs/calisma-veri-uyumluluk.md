# Çalışma odası veri adresi: sürüm 2

Site ve dış veri istemcileri için çalışma odasının yayınlanmış veri kaynağı, `/calisma/<uni>/<ders>/manifest.json` ile manifestteki `unite-NN.json` dosyalarıdır. Bu dosyalar mevcut paketleme ve korumalı içerik filtresinden geçer. Birimlerdeki konu, soru, açıklama, kavram ve medya verilerinin biçimi değiştirilmedi.

Eski `/calisma-veri/<uni>/<ders>/paket.json` adresi artık **tam çalışma odası gövdesi değil**, sürüm 2 keşif yanıtıdır:

```json
{
  "v": 2,
  "kind": "calisma-manifest-pointer",
  "uni": "ataturk-aof",
  "ders": "programlama-temelleri",
  "manifest": "/calisma/ataturk-aof/programlama-temelleri/manifest.json",
  "uniteler": [
    {"no": 1, "adres": "/calisma/ataturk-aof/programlama-temelleri/unite-01.json"}
  ]
}
```

Eski gövdeyi doğrudan ayrıştıran dış istemciler `v` ve `kind` kontrolünden sonra önce `manifest` bağlantısını, sonra ihtiyaç duyulan birimlerin `adres` alanlarını izlemelidir. Bu **yanıt şeması değişikliğidir**; eski ham gövde bilerek korunmaz. Manifestin mevcut birim karmaları ve sürüm bilgisi geçerlidir. Çevrimdışı indirme, yazdırma, okuma ve çalışma odası istemcileri zaten kanonik manifest ve birim dosyalarını kullanır; önceki tam paket adresini istemeyen mobil test de vardır. `paket.json` yeni proje veya ikinci veri deposu oluşturmaz.

Ham kaynak, düzenleme ve kaynak kanıtları için yerinde tutulur; keşif adresi ona erişmez. Daha önce ham kaynak dosyasını doğrudan veren bu adres, korumalı odaların yayın filtresini atlayabiliyordu. Bu düzeltme ham veriyi yayın çıkışından ayırır, yetkili kaynak arşivlerini silmez.
