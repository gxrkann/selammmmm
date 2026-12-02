// utils/gorsel.js
// Merkezi görsel (thumbnail/banner) yönetim yardımcıları.
// Tüm görsel ayarları data/gorsel-ayarlari.json içinde saklanır ve bot yeniden başlarsa kalıcıdır.
//
// Kullanılan alanlar:
//   basvuru_logo, basvuru_banner   (Ekip Başvuru mesajı)
//   redzone_logo,  redzone_banner  (Redzone / Yoklama mesajı)
//   aktiflik_logo, aktiflik_banner (Aktiflik / İptal mesajı)
//   topludm_logo, topludm_banner   (Toplu DM duyuru mesajı)
//   uyari_logo, uyari_banner       (Uyarı kartı mesajı)
//
// Her alan değeri: null (varsayılan) | "https://..." (URL) | "data/dosya.png" (yerel dosya)

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');
const AYAR_FILE = path.join(DATA_DIR, 'gorsel-ayarlari.json');

// Tüm yönetilen görsel alanları ve varsayılan kaynakları
// field: { kategori, tur ('logo'|'banner'), defaultResolve: () => {url,file} }
const ALANLAR = {
    basvuru_logo: { kategori: 'basvuru', tur: 'logo', label: 'Başvuru Küçük Logo (Thumbnail)' },
    basvuru_banner: { kategori: 'basvuru', tur: 'banner', label: 'Başvuru Büyük Banner (Image)' },
    redzone_logo: { kategori: 'redzone', tur: 'logo', label: 'Redzone Küçük Logo (Thumbnail)' },
    redzone_banner: { kategori: 'redzone', tur: 'banner', label: 'Redzone Büyük Banner' },
    aktiflik_logo: { kategori: 'aktiflik', tur: 'logo', label: 'Aktiflik Küçük Logo (Thumbnail)' },
    aktiflik_banner: { kategori: 'aktiflik', tur: 'banner', label: 'Aktiflik Büyük Banner' },
    topludm_logo: { kategori: 'topludm', tur: 'logo', label: 'Toplu DM Küçük Logo (Thumbnail)' },
    topludm_banner: { kategori: 'topludm', tur: 'banner', label: 'Toplu DM Büyük Banner' },
    uyari_logo: { kategori: 'uyari', tur: 'logo', label: 'Uyarı Küçük Logo (Thumbnail)' },
    uyari_banner: { kategori: 'uyari', tur: 'banner', label: 'Uyarı Büyük Banner (Kart)' },
};

const LOGO_ALANLARI = Object.keys(ALANLAR).filter(k => ALANLAR[k].tur === 'logo');
const BANNER_ALANLARI = Object.keys(ALANLAR).filter(k => ALANLAR[k].tur === 'banner');
const TUM_ALANLARI = Object.keys(ALANLAR);

/* ---------------- Kalıcı ayar okuma/yazma ---------------- */
function loadAyarlar() {
    try {
        if (!fs.existsSync(AYAR_FILE)) return {};
        const parsed = JSON.parse(fs.readFileSync(AYAR_FILE, 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function saveAyarlar(ayarlar) {
    try {
        fs.writeFileSync(AYAR_FILE, JSON.stringify(ayarlar, null, 2), 'utf8');
        return true;
    } catch (e) {
        console.error('[GÖRSEL] Ayarlar kaydedilemedi:', e.message);
        return false;
    }
}

function getDeger(kategori, tur) {
    const ayarlar = loadAyarlar();
    const blok = ayarlar[kategori];
    if (!blok || typeof blok !== 'object') return null;
    return blok[tur] || null;
}

function setDeger(kategori, tur, deger) {
    const ayarlar = loadAyarlar();
    if (!ayarlar[kategori]) ayarlar[kategori] = {};
    ayarlar[kategori][tur] = deger;
    return saveAyarlar(ayarlar);
}

/* ---------------- Değeri çözümle (attachment:// url + dosya yolu) ---------------- */
// Döndürür: { url: 'attachment://dosya.png' | 'https://...' | null, file: '/absolute/path' | null, isim: 'dosya.png' | null }
function cozumele(kategori, tur, guild = null) {
    const ayarDeger = getDeger(kategori, tur);

    // 1) Kullanıcı tarafından ayarlanmış bir değer varsa onu kullan
    if (ayarDeger) {
        if (/^https?:\/\//i.test(ayarDeger)) {
            return { url: ayarDeger, file: null, isim: null };
        }
        // Yerel dosya yolu (mutlak veya data/ göreceli)
        const dosyaYolu = path.isAbsolute(ayarDeger)
            ? ayarDeger
            : path.join(__dirname, '..', ayarDeger);
        if (fs.existsSync(dosyaYolu)) {
            return { url: `attachment://${path.basename(dosyaYolu)}`, file: dosyaYolu, isim: path.basename(dosyaYolu) };
        }
        // Dosya yoksa null dön (çağıran varsayılanı kullanır)
        return { url: null, file: null, isim: null };
    }

    // 2) Varsayılan kaynaklara düş (her komut kendi mantığını korur, burada sadece kılavuz)
    return { url: null, file: null, isim: null };
}

/* ---------------- Yardımcılar ---------------- */
function alanLabel(field) {
    const a = ALANLAR[field];
    return a ? a.label : field;
}

function gecerliUrl(deger) {
    if (!deger) return false;
    if (/^https?:\/\/\S+$/i.test(deger)) return true;
    // Yerel dosya yolu
    const dosyaYolu = path.isAbsolute(deger)
        ? deger
        : path.join(__dirname, '..', deger);
    return fs.existsSync(dosyaYolu);
}

module.exports = {
    AYAR_FILE,
    ALANLAR,
    LOGO_ALANLARI,
    BANNER_ALANLARI,
    TUM_ALANLARI,
    loadAyarlar,
    saveAyarlar,
    getDeger,
    setDeger,
    cozumele,
    alanLabel,
    gecerliUrl,
};
