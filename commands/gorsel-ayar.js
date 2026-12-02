// commands/gorsel-ayar.js
// Bot içindeki tüm görselleri (küçük logo/thumbnail ve büyük banner) tek tek veya topluca yöneten komut.
// Ayarlar data/gorsel-ayarlari.json içinde kalıcı olarak saklanır.
const {
    SlashCommandBuilder,
    EmbedBuilder,
    AttachmentBuilder,
    MessageFlags,
    ChannelType,
} = require('discord.js');
const config = require('../config.json');
const {
    ALANLAR,
    LOGO_ALANLARI,
    BANNER_ALANLARI,
    TUM_ALANLARI,
    loadAyarlar,
    setDeger,
    cozumele,
    alanLabel,
} = require('../utils/gorsel');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '../data');

// Ayar yapılmamışsa hangi varsayılan kaynağın kullanıldığını açıklar (listele için)
const VARSAYILANLAR = {
    basvuru_logo: 'Zaira_logo.png',
    basvuru_banner: 'Zaira_logo_kirpilmis.png',
    redzone_logo: 'Redzone banner görseli',
    redzone_banner: 'data/redzone-banner.* → Sanzy_logosu_ve_ylan_detaylar.png',
    aktiflik_logo: 'data/aktiflik-resim.*',
    aktiflik_banner: 'data/aktiflik-resim* (otomatik büyütülür)',
    topludm_logo: 'Sunucu ikonu',
    topludm_banner: 'config.topluDMBanner → data/toplu-dm-banner.*',
    uyari_logo: 'Sunucu ikonu',
    uyari_banner: 'Otomatik üretilen canvas uyarı kartı',
};

function isYetkili(interaction) {
    const owners = Array.isArray(config.ownerId) ? config.ownerId : [config.ownerId];
    if (owners.includes(interaction.user.id)) return true;
    if (config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId)) return true;
    const admin = interaction.memberPermissions?.has('Administrator')
        || interaction.member?.permissions?.has('Administrator');
    return Boolean(admin);
}

const RESIM_UZANTI = /\.(png|jpe?g|gif|webp|bmp)$/i;

function resimMi(attachment) {
    if (!attachment) return false;
    if (attachment.contentType && attachment.contentType.startsWith('image/')) return true;
    return RESIM_UZANTI.test(attachment.name || '');
}

// Bir dosya ekini (Attachment) data/ klasörüne kaydeder ve göreceli yolu döner
async function kaydetDosyaEk(attachment, onEk) {
    if (!resimMi(attachment)) return null;
    const uzanti = (attachment.name ? path.extname(attachment.name) : '').toLowerCase();
    const ext = RESIM_UZANTI.test(uzanti) ? uzanti : '.png';
    const dosyaAdi = `${onEk}_${Date.now()}${ext}`;
    const dosyaYolu = path.join(DATA_DIR, dosyaAdi);
    try {
        const buf = await attachedBytes(attachment);
        if (!buf || buf.length === 0) throw new Error('Boş dosya');
        fs.writeFileSync(dosyaYolu, buf);
        return `data/${dosyaAdi}`;
    } catch (e) {
        console.error('[GÖRSEL_AYAR] Dosya kaydedilemedi:', e.message);
        return null;
    }
}

// Gönderilen dosya ekinin baytlarını alır (fetch ile URL'den indir)
async function attachedBytes(attachment) {
    const res = await fetch(attachment.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

// URL veya dosya ekini doğrula ve data/ yoluna indir (yerel yansa zaten orada)
async function yeniDegerDegerlendir(url, dosyaEk) {
    if (dosyaEk) {
        return kaydetDosyaEk(dosyaEk, 'gorsel');
    }
    if (!url || !/^https?:\/\/\S+$/i.test(url)) return null;
    // Uzak URL'yi doğrula (indirilebilir mi?)
    try {
        const res = await fetch(url, { method: 'HEAD' });
        if (!res.ok) return null;
        const tip = res.headers.get('content-type') || '';
        if (tip && !tip.startsWith('image/') && !/octet-stream/i.test(tip)) return null;
        return url;
    } catch {
        return null;
    }
}

function fieldSecenekleri() {
    return TUM_ALANLARI.map(f => ({ name: alanLabel(f), value: f }));
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('görsel-ayar')
        .setDescription('Bot içindeki tüm logo ve banner görsellerini yönetir (tek tek veya toplu)')
        .addSubcommand(sub =>
            sub.setName('listele')
                .setDescription('Tüm görsel alanların şu anki URL\'lerini listeler')
        )
        .addSubcommand(sub =>
            sub.setName('ayarla')
                .setDescription('Tek bir görsel alanını değiştirir')
                .addStringOption(o =>
                    o.setName('alan')
                        .setDescription('Hangi görsel alanı?')
                        .setRequired(true)
                        .addChoices(...fieldSecenekleri())
                )
                .addStringOption(o =>
                    o.setName('url')
                        .setDescription('Yeni görsel URL\'si (https://...)')
                        .setRequired(false)
                        .setMaxLength(512)
                )
                .addAttachmentOption(o =>
                    o.setName('dosya')
                        .setDescription('Yeni görsel dosyası (png/jpg/gif/webp)')
                        .setRequired(false)
                )
        )
        .addSubcommand(sub =>
            sub.setName('hepsi-logo')
                .setDescription('Tüm küçük logo (thumbnail) alanlarını aynı anda değiştirir')
                .addStringOption(o =>
                    o.setName('url')
                        .setDescription('Ortak logo URL\'si (https://...)')
                        .setRequired(false)
                        .setMaxLength(512)
                )
                .addAttachmentOption(o =>
                    o.setName('dosya')
                        .setDescription('Ortak logo dosyası (png/jpg/gif/webp)')
                        .setRequired(false)
                )
        )
        .addSubcommand(sub =>
            sub.setName('hepsi-banner')
                .setDescription('Tüm büyük banner alanlarını aynı anda değiştirir')
                .addStringOption(o =>
                    o.setName('url')
                        .setDescription('Ortak banner URL\'si (https://...)')
                        .setRequired(false)
                        .setMaxLength(512)
                )
                .addAttachmentOption(o =>
                    o.setName('dosya')
                        .setDescription('Ortak banner dosyası (png/jpg/gif/webp)')
                        .setRequired(false)
                )
        )
        .addSubcommand(sub =>
            sub.setName('hepsi')
                .setDescription('Tüm görsel alanlarını (logo + banner) aynı anda değiştirir')
                .addStringOption(o =>
                    o.setName('url')
                        .setDescription('Ortak görsel URL\'si (https://...)')
                        .setRequired(false)
                        .setMaxLength(512)
                )
                .addAttachmentOption(o =>
                    o.setName('dosya')
                        .setDescription('Ortak görsel dosyası (png/jpg/gif/webp)')
                        .setRequired(false)
                )
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        if (!isYetkili(interaction)) {
            return interaction.editReply({
                content: '❌ Bu komutu sadece bot sahibi, Boss rolü veya Administrator yetkisine sahip kullanıcılar kullanabilir!',
            });
        }

        const sub = interaction.options.getSubcommand();

        /* ---------------- LİSTELE ---------------- */
        if (sub === 'listele') {
            const ayarlar = loadAyarlar();
            const embed = new EmbedBuilder()
                .setColor('#5865f2')
                .setTitle('🖼️ Görsel Ayarları — Mevcut Durum')
                .setDescription('Aşağıdaki tabloda her görsel alanının şu anki kaynağı gösterilmektedir. `null` = varsayılan dosya/kanal ikonu kullanılıyor.')
                .setFooter({ text: config.footer?.text || 'Gxrkan' })
                .setTimestamp();

            for (const field of TUM_ALANLARI) {
                const info = ALANLAR[field];
                const ayarDeger = ayarlar[info.kategori]?.[info.tur] || null;
                let cozum = { url: null, file: null, isim: null };
                let degerYazi;
                let not = '';

                if (ayarDeger) {
                    cozum = cozumele(info.kategori, info.tur);
                    if (!cozum.url) not = ' ⚠️ (dosya bulunamadı, varsayılan kullanılıyor)';
                    degerYazi = cozum.url || ayarDeger;
                } else {
                    degerYazi = '— (varsayılan)';
                    not = `\n↳ ${VARSAYILANLAR[field] || 'proje varsayılanı'}`;
                }

                embed.addFields({
                    name: `${info.label}`,
                    value: `\`${degerYazi}\`${not}`,
                    inline: false,
                });
            }

            return interaction.editReply({ embeds: [embed] });
        }

        /* ---------------- AYARLA (tek tek) ---------------- */
        if (sub === 'ayarla') {
            const alan = interaction.options.getString('alan');
            const url = interaction.options.getString('url');
            const dosya = interaction.options.getAttachment('dosya');

            if (!url && !dosya) {
                return interaction.editReply({
                    content: '❌ Lütfen `url` veya `dosya` ikilisinden en az birini girin.',
                });
            }

            const yeniDeger = await yeniDegerDegerlendir(url, dosya);
            if (!yeniDeger) {
                return interaction.editReply({
                    content: '❌ Geçersiz görsel! URL bir `https://...` linki olmalı veya dosya bir resim (png/jpg/gif/webp) olmalı.',
                });
            }

            const [kategori, tur] = alan.split('_');
            const basarili = setDeger(kategori, tur, yeniDeger);

            if (!basarili) {
                return interaction.editReply({
                    content: '❌ Ayarlar kaydedilirken bir hata oluştu.',
                });
            }

            const embed = new EmbedBuilder()
                .setColor('#2ecc71')
                .setTitle('✅ Görsel Güncellendi')
                .addFields(
                    { name: '📌 Alan', value: alanLabel(alan), inline: true },
                    { name: '🔗 Yeni Kaynak', value: `\`${yeniDeger}\``, inline: false },
                )
                .setFooter({ text: config.footer?.text || 'Gxrkan' })
                .setTimestamp();

            return interaction.editReply({ embeds: [embed] });
        }

        /* ---------------- HEPSİ-LOGO / HEPSİ-BANNER / HEPSİ ---------------- */
        const hepsiTurler = {
            'hepsi-logo': LOGO_ALANLARI,
            'hepsi-banner': BANNER_ALANLARI,
            hepsi: TUM_ALANLARI,
        };
        const hedefAlanlar = hepsiTurler[sub];
        if (!hedefAlanlar) {
            return interaction.editReply({ content: '❌ Bilinmeyen alt komut.' });
        }

        const url = interaction.options.getString('url');
        const dosya = interaction.options.getAttachment('dosya');
        if (!url && !dosya) {
            return interaction.editReply({
                content: '❌ Lütfen `url` veya `dosya` ikilisinden en az birini girin.',
            });
        }

        const yeniDeger = await yeniDegerDegerlendir(url, dosya);
        if (!yeniDeger) {
            return interaction.editReply({
                content: '❌ Geçersiz görsel! URL bir `https://...` linki olmalı veya dosya bir resim (png/jpg/gif/webp) olmalı.',
            });
        }

        const basarili = [];
        const basarisiz = [];
        for (const alan of hedefAlanlar) {
            const [kategori, tur] = alan.split('_');
            if (setDeger(kategori, tur, yeniDeger)) basarili.push(alanLabel(alan));
            else basarisiz.push(alanLabel(alan));
        }

        const embed = new EmbedBuilder()
            .setColor(basarisiz.length ? '#e67e22' : '#2ecc71')
            .setTitle(`✅ ${sub === 'hepsi-logo' ? 'Tüm Logolar' : sub === 'hepsi-banner' ? 'Tüm Bannerlar' : 'Tüm Görseller'} Güncellendi`)
            .addFields(
                { name: '📌 Alanlar', value: basarili.length ? basarili.join('\n') : '—', inline: true },
                { name: '🔗 Kaynak', value: `\`${yeniDeger}\``, inline: false },
            );
        if (basarisiz.length) {
            embed.addFields({ name: '⚠️ Başarısız', value: basarisiz.join('\n'), inline: true });
        }
        embed.setFooter({ text: config.footer?.text || 'Gxrkan' }).setTimestamp();

        return interaction.editReply({ embeds: [embed] });
    },
};
