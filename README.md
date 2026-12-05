# Gxrkan Ekip Botu

Discord.js v14 ile geliştirilmiş, ekip yönetimi odaklı Discord botu.

## Komutlar

### Ekip Yönetimi
- `/ekip işlem:DURUM` — Ekip rollerini, üye sayılarını ve günün aktif/pasif üyelerini listeler
- `/ekip işlem:RAPOR` — 7 günlük aktivite raporu (en aktif 10 ses, en aktif 10 mesaj, hiç aktivitesi olmayanlar)
- `/yetkili işlem:AL` — Yetkili kaydet (+ isteğe bağlı rol ver)
- `/yetkili işlem:TERFİ` — Yetkiliye terfi kaydı ekle
- `/yetkili işlem:ÇIKAR` — Yetkiliyi ekipten çıkar (kayıt tutulur)
- `/yetkili işlem:PROFİL` — Yetkili profili: aktivite, uyarılar, terfi geçmişi
- `/yetkili işlem:LİSTE` — Tüm kayıtlı yetkililer

### Mevcut Sistemler
- `/aktiflik süre` — Butonlu aktiflik testi; süre bitince basmayan ekip üyelerinden rol otomatik çekilir (bot yeniden başlasa bile test kaldığı yerden devam eder)
- `/ingame ...` — Redzone yoklaması; süre bitince roller geri alınır ve yoklama mesajı otomatik silinir (bot yeniden başlasa bile bitiş zamanı korunur)
- `/başvuru kanal:<#kanal> [alt_metin] [logo] [banner] [yetkili_rol] [kategori] [log_kanal]` — Başvuru panelini gönderir ve sunucuya özel ticket ayarlarını kaydeder. Panel başlığı ve sağ alt buton sunucu adı değişince otomatik güncellenir; ticket açılınca kanala başvuru formu (logo + banner + kabul/red/kapat butonları) gönderilir.
- `/uyarı ...` — Uyarı verme/sorgulama sistemi (JSON kalıcı)
- `/setup durum:AC|KAPA` — Log kanallarını kurar/siler

### Görsel Yönetimi
- `/görsel-ayar listele` — Tüm logo/banner alanlarının mevcut kaynağını gösterir
- `/görsel-ayar ayarla alan:<alan> url:<https://...>` — Tek bir görseli URL ile değiştirir
- `/görsel-ayar ayarla alan:<alan> dosya:<ek>` — Tek bir görseli yüklenen dosya ile değiştirir
- `/görsel-ayar hepsi-logo` / `hepsi-banner` / `hepsi` — Tüm logoları, tüm bannerları veya hepsini tek görselle günceller

Alanlar: `basvuru_logo`, `basvuru_banner`, `redzone_logo`, `redzone_banner`, `aktiflik_logo`, `aktiflik_banner`, `topludm_logo`, `topludm_banner`, `uyari_logo`, `uyari_banner`.

Ayarlar `data/gorsel-ayarlari.json` içinde kalıcı olarak saklanır. Değer `https://...` URL'si veya `data/dosya.png` yolu olabilir; boş bırakılan alanlar varsayılan görseli kullanır.

### Otomatik Sistemler
- **Aktivite takibi:** Ses süresi (dakika) ve mesaj sayısı gün bazında `data/activity.json` dosyasına kaydedilir
- **Guard:** Rol/kanal/ban koruması ve logları
- **Spam & link koruması:** Otomatik timeout
- **Loglar:** Giriş/çıkış, mesaj düzenleme/silme, ses olayları, komut kullanımı

## Kurulum

1. Node.js 18+ yüklü olduğundan emin olun
2. Gerekli paketleri yükleyin:
```bash
npm install
```

3. `config.json` dosyasını doldurun:
   - `token` — Bot token (Developer Portal'dan)
   - `clientId` — Uygulama (bot) ID'si
   - `guildId` — Sunucu ID'si
   - `ownerId` — Bot sahiplerinin Discord ID'leri
   - `ownerRoleId` — "Boss" rolü ID'si
   - `memberRoleId` — Ekip rolü ID'si
   - `ekipRolleri` — `/ekip` istatistiklerinde izlenecek rol ID'leri
   - `welcomeChannelId` — Karşılama mesajı kanalı
   - `ticketCategoryId`, `voiceChannelId` — Ticket kategorisi ve botun bağlanacağı ses kanalı

4. Slash komutlarını Discord'a kaydedin:
```bash
npm run deploy
```

5. Botu başlatın:
```bash
npm start
```

## Güvenlik Notu
- Token'ınızı asla paylaşmayın. Eski token bir .rar arşivinde paylaşılmışsa **mutlaka** [Developer Portal](https://discord.com/developers/applications) üzerinden yenileyin.
- Bot "Server Members Intent" ve "Message Content Intent" yetkilerinin Developer Portal'dan açık olduğundan emin olun.

## Proje Yapısı

- `index.js` — Ana bot dosyası
- `config.json` — Bot konfigürasyonu
- `commands/` — Slash komutları
- `events/` — Bot olayları
- `utils/` — Aktivite takibi ve yardımcı modüller
- `data/` — JSON veri dosyaları (uyarılar, aktivite, yetkililer, log kanalları)

## Geliştirme

Geliştirme modunda çalıştırmak için:
```bash
npm run dev
```
