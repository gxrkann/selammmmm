const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    AttachmentBuilder,
    PermissionFlagsBits,
    MessageFlags,
    ContainerBuilder,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    MediaGalleryBuilder,
} = require('discord.js');
const { Image, createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');
const config = require('../config.json');
const { cozumele } = require('../utils/gorsel');

// Aktiflik testlerini saklamak için Map (birden fazla test aynı anda çalışabilir)
const activeTests = new Map();

// Kalıcı kayıt (bot yeniden başlarsa testler kaldığı yerden devam eder)
const AKTIFLIK_FILE = path.join(__dirname, '../data/aktiflik.json');
const DATA_DIR = path.join(__dirname, '../data');
const IMAGE_PREFIX = 'aktiflik-resim'; // data/aktiflik-resim.png gibi saklanır
const WIDE_SUFFIX = '-genis'; // kırpılmış geniş versiyon: aktiflik-resim-genis.png
const BANNER_SUFFIX = '-banner'; // büyütülmüş banner: aktiflik-resim-banner.png
// Banner'ı mevcut haline göre bu oranda büyütür (yükseklik + içerik zoom).
// Değeri artırırsan banner daha da büyür; 1.0 = mevcut boyut.
const BANNER_ZOOM = 1.18;

const FOOTER = config.footer?.text || 'Gxrkan';

/* ---------------- Başlık emojisi (tek yerden özelleştirilebilir) ---------------- */
// Sunucuda/botun erişebildiği emojilerde bu isim aranır; bulunursa <:ad:id> /
// <a:ad:id> olarak kullanılır. Bulunamazsa aşağıdaki fallback emoji gösterilir.
const STATUS_EMOJI_NAME = 'kechi_status';
const FALLBACK_STATUS_EMOJI = '🎯';

function statusEmoji(guild) {
    const bul = (cache) => {
        if (!cache) return null;
        if (typeof cache.find === 'function') return cache.find(e => e.name === STATUS_EMOJI_NAME) || null;
        return [...cache.values()].find(e => e.name === STATUS_EMOJI_NAME) || null;
    };
    const emoji = bul(guild?.emojis?.cache)
        || bul(guild?.client?.emojis?.cache)
        || bul(guild?.client?.application?.emojis?.cache);
    if (!emoji) return FALLBACK_STATUS_EMOJI;
    return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
}

// Bilgi satırları (küçük font etiketler) — başlıkla aynı TextDisplay içinde
// kullanılır ki arada gereksiz bileşen boşluğu oluşmasın.
function bilgiMetni(test, mention) {
    return [
        mention,
        `🌐 **ʜᴇᴅᴇꜰ ʀᴏʟ:** ${mention}`,
        `🕐 **ʙɪᴛᴛɪ:** <t:${Math.floor(test.endTime / 1000)}:F>`,
        `👤 **ᴋᴀᴛɪʟɪᴍᴄɪ:** ${test.participants.size} ᴋɪşɪ`,
    ].join('\n');
}

// 3 kompakt buton (container'ın içinde alt kısımda gösterilir)
function aksiyonButonlari(disabled = false) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('aktiflik_confirm')
            .setLabel('ᴀᴋᴛɪғʟɪɢ̆ᴇ ᴋᴀᴛıʟ')
            .setStyle(ButtonStyle.Success)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId('aktiflik_leave')
            .setLabel('ᴀᴋᴛɪғʟɪᴋᴛᴇɴ ᴀʏʀıʟ')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(disabled),
        new ButtonBuilder()
            .setCustomId('aktiflik_cancel')
            .setLabel('ᴀᴋᴛɪғʟɪɢ̆ɪ ɪ̇ᴘᴛᴀʟ ᴇᴛ')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(disabled),
    );
}

/* ---------------- Test resmi (bot dosyalarına kayıt) ---------------- */
const croppedFiles = new Set(); // hangi orijinal için geniş versiyon hesaplandı

// Resmin siyah/boş padding'ini kırp — logo tam çerçeve dolu görünsün (başvuru paneli gibi)
function cropPadding(buf) {
    try {
        const img = new Image();
        img.src = buf;
        const w = img.width;
        const h = img.height;
        if (!w || !h || w * h > 8000000) return null;

        const canvas = createCanvas(w, h);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, w, h);

        let minX = w, maxX = 0, minY = h, maxY = 0;
        const step = 4;
        for (let y = 0; y < h; y += step) {
            for (let x = 0; x < w; x += step) {
                const i = (y * w + x) * 4;
                if (data[i] + data[i + 1] + data[i + 2] > 60) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX <= minX || maxY <= minY) return null;

        const pad = 40;
        const rx = Math.max(0, minX - pad);
        const ry = Math.max(0, minY - pad);
        const rw = Math.min(w - rx, (maxX - minX) + pad * 2);
        const rh = Math.min(h - ry, (maxY - minY) + pad * 2);
        if (rw < 1 || rh < 1) return null;
        if (rw >= w * 0.95 && rh >= h * 0.95) return null; // zaten dolu, kırpmaya gerek yok

        const out = createCanvas(rw, rh);
        out.getContext('2d').drawImage(img, rx, ry, rw, rh, 0, 0, rw, rh);
        return out.toBuffer('image/png');
    } catch {
        return null;
    }
}

// Banner'ı daha büyük göstermek için: genişliği bir miktar kırpıp yüksekliği
// koruyarak en/boy oranını değiştirir. Discord görseli container genişliğine
// oturttuğu için bu işlem banner'ın ekranda daha yüksek ve içeriğin daha
// belirgin görünmesini sağlar (thumbnail etkilenmez).
function enlargeBanner(buf) {
    try {
        const img = new Image();
        img.src = buf;
        const w = img.width;
        const h = img.height;
        if (!w || !h || w * h > 8000000) return null;

        const outW = Math.max(1, Math.round(w / BANNER_ZOOM));
        const outH = h;

        const canvas = createCanvas(outW, outH);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        // Görseli outW genişliğine sığdırıp ortadan kırp (yanlardan ~%8)
        ctx.drawImage(img, Math.round((outW - w) / 2), 0, w, h);
        return canvas.toBuffer('image/png');
    } catch {
        return null;
    }
}

// Orijinal resmi bulur (küçük köşe logosu bunu kullanır)
function findImageFile() {
    try {
        const name = fs.readdirSync(DATA_DIR).find(n => n.startsWith(`${IMAGE_PREFIX}.`));
        return name ? path.join(DATA_DIR, name) : null;
    } catch { return null; }
}

// Kırpılmış geniş versiyonu üretir (büyük resim bunu kullanır); kırpılamazsa null
function getWideImageFile() {
    const original = findImageFile();
    if (!original) return null;

    if (croppedFiles.has(original)) {
        const wide = path.join(DATA_DIR, `${IMAGE_PREFIX}${WIDE_SUFFIX}.png`);
        return fs.existsSync(wide) ? wide : null;
    }

    const ext = original.slice(original.lastIndexOf('.') + 1).toLowerCase();
    if (ext !== 'gif') { // gif kırpılırsa animasyon bozulur
        try {
            const cropped = cropPadding(fs.readFileSync(original));
            if (cropped) {
                const wide = path.join(DATA_DIR, `${IMAGE_PREFIX}${WIDE_SUFFIX}.png`);
                fs.writeFileSync(wide, cropped);
                croppedFiles.add(original);
                return wide;
            }
        } catch { /* kırpılamazsa orijinali kullan */ }
    }
    croppedFiles.add(original);
    return null;
}

// Büyütülmüş banner dosyasını üretir/döndürür. Kaynak değişmediyse cache'lenmiş
// dosyayı kullanır; GIF'lerde animasyon bozulmasın diye işlem yapmaz.
function getBannerFile() {
    const base = getWideImageFile() || findImageFile();
    if (!base) return null;

    const ext = base.slice(base.lastIndexOf('.') + 1).toLowerCase();
    if (ext === 'gif') return base; // animasyonu koru

    const dest = path.join(DATA_DIR, `${IMAGE_PREFIX}${BANNER_SUFFIX}.png`);
    try {
        const kaynakTarih = fs.statSync(base).mtimeMs;
        if (fs.existsSync(dest) && fs.statSync(dest).mtimeMs >= kaynakTarih) return dest;

        const output = enlargeBanner(fs.readFileSync(base));
        if (!output) return base;
        fs.writeFileSync(dest, output);
        return dest;
    } catch {
        return base;
    }
}

// Thumbnail (küçük köşe logosu) + büyütülmüş banner + gönderilecek dosyalar
// Merkezi gorsel-ayarlari.json'dan aktiflik_logo / aktiflik_banner değeri varsa
// onun üzerine yazılır; yoksa mevcut dosya-keşif mantığı çalışır.
function imageParts() {
    const original = findImageFile();

    // Logo (thumbnail): config override > mevcut dosya
    const logo = cozumele('aktiflik', 'logo');
    const thumbFile = logo.file || (logo.url ? null : original);
    const thumbUrl = logo.url || (thumbFile ? `attachment://${path.basename(thumbFile)}` : null);

    // Banner: config override > büyütülmüş banner > geniş versiyon > orijinal
    const bannerAyar = cozumele('aktiflik', 'banner');
    const banner = bannerAyar.file
        || getBannerFile()
        || getWideImageFile()
        || original;
    const bannerUrl = bannerAyar.url || (banner ? `attachment://${path.basename(banner)}` : null);

    const files = [];
    if (thumbFile && thumbFile !== banner) files.push(new AttachmentBuilder(thumbFile, { name: path.basename(thumbFile) }));
    if (banner && banner !== thumbFile) files.push(new AttachmentBuilder(banner, { name: path.basename(banner) }));

    return {
        thumbUrl,
        bannerUrl,
        files,
    };
}

function clearImages() {
    croppedFiles.clear();
    try {
        for (const n of fs.readdirSync(DATA_DIR)) {
            if (n.startsWith(`${IMAGE_PREFIX}.`) || n.startsWith(`${IMAGE_PREFIX}${WIDE_SUFFIX}`) || n.startsWith(`${IMAGE_PREFIX}${BANNER_SUFFIX}`)) {
                fs.unlinkSync(path.join(DATA_DIR, n));
            }
        }
    } catch { /* yoksay */ }
}

async function saveImage(attachment) {
    const res = await fetch(attachment.url);
    if (!res.ok) throw new Error(`resim indirilemedi (HTTP ${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error('boş dosya');

    const mime = (attachment.contentType || '').toLowerCase();
    let ext = 'png';
    if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
    else if (mime.includes('gif')) ext = 'gif';
    else if (mime.includes('webp')) ext = 'webp';
    else if (mime.includes('png')) ext = 'png';

    clearImages(); // eski resmi kaldır
    const filePath = path.join(DATA_DIR, `${IMAGE_PREFIX}.${ext}`);
    fs.writeFileSync(filePath, buf);
    return filePath;
}

/* ---------------- Yetki ---------------- */
function isYetkili(interaction) {
    const isOwnerUser = Array.isArray(config.ownerId)
        ? config.ownerId.includes(interaction.user.id)
        : config.ownerId === interaction.user.id;
    const isOwnerRole = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
    return Boolean(isOwnerUser || isOwnerRole);
}

/* ---------------- Rol etiketi (bozuk @. / @! çıktısını engeller) ---------------- */
// Kayıtlı değer; "123456789..." string, Role objesi, "<@&123...>" mention'ı
// veya eski kayıtlardan kalan bozuk bir değer olabilir. Her durumda geçerli
// bir snowflake döndürür (yoksa null).
function gecerliRolId(deger) {
    if (!deger) return null;
    if (typeof deger === 'object' && deger.id) deger = deger.id;
    const s = String(deger).trim();
    if (/^\d{15,25}$/.test(s)) return s;
    const m = s.match(/^<@&(\d{15,25})>$/); // kaydedilmiş rol mention'ı
    return m ? m[1] : null;
}

// ID veya (eski kayıtlarda kalmış) rol adıyla rolü bulur
function rolBul(guild, deger) {
    const cache = guild?.roles?.cache;
    if (!cache) return null;
    const id = gecerliRolId(deger);
    if (id) {
        return cache.get(id) || cache.find(r => r.id === id) || null;
    }
    const s = String(deger ?? '').trim();
    if (!s) return null;
    return cache.find(r => r.name.toLowerCase() === s.toLowerCase()) || null;
}

// Her zaman <@&ROLE_ID> biçiminde doğru etiket üretir.
// Önce geçerli ID, yoksa guild içinde rol adıyla çözümleme yapılır.
function rolEtiketi(roleId, guild) {
    let id = gecerliRolId(roleId);
    if (!id) id = rolBul(guild, roleId)?.id || null;
    if (!id) return '@everyone';
    // Rol cache'te olmasa bile doğru mention formatını koru
    return `<@&${id}>`;
}

/* ---------------- Kalıcı kayıt (çoklu test destekli) ---------------- */
function snapshot(test) {
    return {
        messageId: test.message?.id,
        channelId: test.message?.channel?.id ?? test.channelId,
        guildId: test.guild?.id ?? test.guildId,
        endTime: test.endTime,
        roleId: gecerliRolId(test.roleId),
        starterId: test.starterId ?? null,
        participants: [...test.participants],
        testMode: Boolean(test.testMode),
    };
}

function loadTests() {
    try {
        if (!fs.existsSync(AKTIFLIK_FILE)) return [];
        const parsed = JSON.parse(fs.readFileSync(AKTIFLIK_FILE, 'utf8'));
        if (Array.isArray(parsed?.tests)) return parsed.tests.filter(t => t && t.messageId);
        if (parsed?.messageId) return [parsed]; // eski tek-test formatı
        return [];
    } catch {
        return [];
    }
}

function writeTests(tests) {
    try {
        if (!tests.length) {
            if (fs.existsSync(AKTIFLIK_FILE)) fs.unlinkSync(AKTIFLIK_FILE);
            return;
        }
        fs.writeFileSync(AKTIFLIK_FILE, JSON.stringify({ tests }, null, 2), 'utf8');
    } catch (error) {
        console.error('Aktiflik testi kaydedilemedi:', error.message);
    }
}

function saveTest(test) {
    if (!test?.message?.id) return;
    const tests = loadTests().filter(t => t.messageId !== test.message.id);
    tests.push(snapshot(test));
    writeTests(tests);
}

function removeSavedTest(messageId) {
    writeTests(loadTests().filter(t => t.messageId !== messageId));
}

/* ---------------- Görünüm: başlangıç (2. görsel) ---------------- */
function buildStartView(test) {
    const mention = rolEtiketi(test.roleId, test.guild);
    const img = imageParts();

    const container = new ContainerBuilder().setAccentColor(0xed4245);

    // Başlık + bilgi satırları tek TextDisplay içinde: arada boşluk kalmaz
    // (başlıkta heading işareti yok; küçük font + sıkı yerleşim)
    const icerik = new TextDisplayBuilder().setContent(
        `**${statusEmoji(test.guild)} ᴀᴋᴛɪғʟɪᴋ ᴛᴇsᴛɪ̇**\n` + bilgiMetni(test, mention),
    );
    if (img.thumbUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(icerik)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(img.thumbUrl)),
        );
    } else {
        container.addTextDisplayComponents(icerik);
    }

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            'Aşağıdaki butona basarak katılımınızı onaylayınız.\n' +
            'Katılmayanların bu rolü çekilecektir.',
        ),
    );

    if (img.bannerUrl) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: img.bannerUrl } }),
        );
    }

    // 3 buton container'ın içinde, alt kısımda
    container.addActionRowComponents(aksiyonButonlari(false));

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${FOOTER}`));

    return { components: [container], files: img.files };
}

/* ---------------- Görünüm: bitiş (1. görsel) ---------------- */
function buildEndView(test) {
    const mention = rolEtiketi(test.roleId, test.guild);
    const img = imageParts();

    const container = new ContainerBuilder().setAccentColor(0xed4245);

    const icerik = new TextDisplayBuilder().setContent(
        `### ✅ AKTİFLİK BİTTİ\n` + bilgiMetni(test, mention),
    );
    if (img.thumbUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(icerik)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(img.thumbUrl)),
        );
    } else {
        container.addTextDisplayComponents(icerik);
    }

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            test.cancelled
                ? 'TEST İPTAL EDİLDİ — ROL ÇEKME YAPILMADI.'
                : 'AKTIFLIK TESTI TAMAMLANDI. SONUC LOGU ASAGIDADIR.',
        ),
    );

    if (img.bannerUrl) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: img.bannerUrl } }),
        );
    }

    if (!test.cancelled) {
        // Tek, devre dışı kırmızı buton — container'ın içinde, alt kısımda
        container.addActionRowComponents(
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('aktiflik_finished')
                    .setLabel('AKTİFLİK BİTTİ')
                    .setStyle(ButtonStyle.Danger)
                    .setDisabled(true),
            ),
        );
    }

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${FOOTER}`));

    return { components: [container], files: img.files };
}

/* ---------------- Görünüm: iptal edildi ---------------- */
function buildCancelView(test) {
    const mention = rolEtiketi(test.roleId, test.guild);
    const img = imageParts();

    const container = new ContainerBuilder().setAccentColor(0x95a5a6);

    const icerik = new TextDisplayBuilder().setContent(
        `### ⛔ AKTİFLİK İPTAL EDİLDİ\n` + bilgiMetni(test, mention),
    );
    if (img.thumbUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(icerik)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(img.thumbUrl)),
        );
    } else {
        container.addTextDisplayComponents(icerik);
    }

    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            '**AKTİFLİK İPTAL EDİLDİ.** Rol çekilmedi, sonuç logu gönderilmedi.',
        ),
    );

    if (img.bannerUrl) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: img.bannerUrl } }),
        );
    }

    // İptalde 3 buton da container içinde, devre dışı
    container.addActionRowComponents(aksiyonButonlari(true));

    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${FOOTER}`));

    return { components: [container], files: img.files };
}

async function refreshStartMessage(test) {
    try {
        await test.message.edit({ ...buildStartView(test), allowedMentions: { parse: [] } });
    } catch (error) {
        console.error('[aktiflik] mesaj güncellenemedi:', error.message);
    }
}

/* ---------------- Başlatma yardımcıları ---------------- */
function sureCoz(input) {
    const m = String(input ?? '').trim().match(/^(\d+)\s*([hdms])$/i);
    if (!m) return null;
    const amount = parseInt(m[1], 10);
    if (!Number.isFinite(amount) || amount <= 0) return null;

    switch (m[2].toLowerCase()) {
        case 'h': return amount * 60 * 60 * 1000;
        case 'd': return amount * 24 * 60 * 60 * 1000;
        case 'm': return amount * 60 * 1000;
        case 's': return amount * 1000;
        default: return null;
    }
}

async function testiBaslat(interaction, { testMode, durationMs, roleId, hedefKanal }) {
    const test = {
        endTime: Date.now() + durationMs,
        participants: new Set(),
        roleId: gecerliRolId(roleId),
        starterId: interaction.user.id,
        message: null,
        guild: interaction.guild,
        testMode: Boolean(testMode),
        timer: null,
    };

    const view = buildStartView(test);

    // Rol mention'ı dışında ping yok; rolsüz testte @everyone pingi de engellenir
    const allowedMentions = test.roleId && !test.testMode
        ? { roles: [test.roleId] }
        : { parse: [] };

    let message;
    if (!hedefKanal || hedefKanal.id === interaction.channelId) {
        message = await interaction.reply({
            ...view,
            fetchReply: true,
            flags: MessageFlags.IsComponentsV2,
            allowedMentions,
        });
    } else {
        message = await hedefKanal.send({
            ...view,
            flags: MessageFlags.IsComponentsV2,
            allowedMentions,
        });
        await interaction.reply({
            content: `✅ Aktiflik testi ${hedefKanal} kanalında başlatıldı.`,
            flags: MessageFlags.Ephemeral,
        });
    }

    test.message = message;
    activeTests.set(message.id, test);
    saveTest(test);

    // Süre bitince otomatik bitiş (iptal edilirse zamanlayıcı temizlenir)
    test.timer = setTimeout(() => {
        endActivityTest(message.id).catch(error => {
            console.error('[aktiflik] otomatik bitiş hatası:', error);
        });
    }, durationMs);

    return message;
}

/* ---------------- Log yardımcıları ---------------- */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function chunkLines(lines, maxLen = 3500) {
    if (!lines.length) return ['—'];
    const pages = [];
    let cur = '';
    for (const line of lines) {
        const ek = (cur ? '\n' : '') + line;
        if (cur && (cur.length + ek.length) > maxLen) {
            pages.push(cur);
            cur = line;
        } else {
            cur += ek;
        }
    }
    if (cur) pages.push(cur);
    return pages;
}

function embedPages(baslik, lines, color) {
    const pages = chunkLines(lines);
    return pages.map((content, i) => {
        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(pages.length > 1 ? `${baslik} (${i + 1}/${pages.length})` : baslik)
            .setDescription(content || '—')
            .setFooter({ text: FOOTER });
        return embed;
    });
}

// Discord mesaj başına toplam 6000 karakter sınırı: güvenli gruplama
async function sendEmbedsSafe(channel, embeds) {
    let batch = [];
    let size = 0;
    for (const embed of embeds) {
        const data = embed.data;
        const len = (data.title?.length || 0) + (data.description?.length || 0) + 80;
        if (batch.length && (size + len > 5500 || batch.length >= 10)) {
            await channel.send({ embeds: batch, allowedMentions: { parse: [] } });
            batch = [];
            size = 0;
        }
        batch.push(embed);
        size += len;
    }
    if (batch.length) await channel.send({ embeds: batch, allowedMentions: { parse: [] } });
}

function rolHataMetni(error) {
    if (error?.code === 50013) return 'Yetki yetersiz / rol hiyerarşisi';
    if (error?.code === 50001) return 'Erişim yok';
    if (error?.code === 10007) return 'Üye bulunamadı';
    return (error?.message || 'Bilinmeyen hata').slice(0, 80);
}

// Katılmayanlardan rolü çeker; hata olsa bile durmaz, listeye yazar
async function rolleriCek(guild, role, uyeler) {
    const alinanlar = [];
    const basarisizlar = [];
    const CONCURRENCY = 5;

    for (let i = 0; i < uyeler.length; i += CONCURRENCY) {
        const parca = uyeler.slice(i, i + CONCURRENCY);
        await Promise.all(parca.map(async (member) => {
            try {
                await member.roles.remove(role, 'Aktiflik testine katilmadi');
                alinanlar.push(member.id);
            } catch (error) {
                basarisizlar.push({ id: member.id, reason: rolHataMetni(error) });
            }
        }));
        if (i + CONCURRENCY < uyeler.length) await sleep(250);
    }

    return { alinanlar, basarisizlar };
}

async function sendResultLog(test, data) {
    try {
        let kanal = null;
        let baslik = '📋 AKTİFLİK TESTİ SONUCU';
        let aciklama = 'AKTIFLIK TESTI TAMAMLANDI. SONUC LOGU ASAGIDADIR.';

        if (test.testMode) {
            // Test modunda log, testin yapıldığı kanala gider; gerçek log kanalı kirlenmez
            kanal = test.message?.channel || null;
            baslik = '🧪 AKTİFLİK TESTİ SONUCU (TEST MODU)';
            aciklama = 'TEST MODU — ROL ÇEKİLMEDİ. BU MESAJ SADECE ÖNİZLEMEDİR.';
        } else {
            const logData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log.json'), 'utf8'));
            const kanalId = logData['zraktiflik-log'] || logData['zrmember-log'] || logData['zrgiris-log'];
            if (!kanalId) {
                console.log('[aktiflik] log kanalı tanımlı değil (zraktiflik-log / zrmember-log)');
                return;
            }

            kanal = test.guild.channels.cache.get(kanalId)
                || await test.guild.channels.fetch(kanalId).catch(() => null);
            if (!kanal?.isTextBased()) {
                console.log('[aktiflik] log kanalı bulunamadı:', kanalId);
                return;
            }
        }

        if (!kanal?.isTextBased()) {
            console.log('[aktiflik] log gönderilecek kanal bulunamadı');
            return;
        }

        const mention = rolEtiketi(data.role?.id ?? test.roleId, test.guild);
        const ozet = new EmbedBuilder()
            .setColor(test.testMode ? '#5865F2' : '#2ecc71')
            .setTitle(baslik)
            .setDescription(aciklama)
            .addFields(
                { name: '🎯 Hedef Rol', value: mention, inline: true },
                { name: '🕐 Bitiş', value: `<t:${Math.floor(test.endTime / 1000)}:F>`, inline: true },
                { name: '👥 Katılımcı', value: `${test.participants.size} kişi`, inline: true },
                { name: '✅ Katılanlar', value: `${data.katilanlar.length} kişi`, inline: true },
                { name: '❌ Katılmayanlar', value: `${data.katilmayanlar.length} kişi`, inline: true },
                { name: '🛠️ Rolü Alınan', value: `${data.alinanlar.length} kişi`, inline: true },
            )
            .setFooter({ text: FOOTER })
            .setTimestamp();

        if (test.testMode) {
            ozet.addFields({ name: '🧪 Mod', value: 'Test — rol çekilmedi, gerçek log kanalına gönderilmedi.' });
        }

        if (data.basarisizlar.length) {
            ozet.addFields({ name: '⚠️ Rolü Alınamayan', value: `${data.basarisizlar.length} kişi (detay aşağıda)` });
        }

        await kanal.send({ embeds: [ozet], allowedMentions: { parse: [] } });

        const embeds = [
            ...embedPages('✅ KATILANLAR', data.katilanlar.map(id => `<@${id}>`), '#2ecc71'),
            ...embedPages('❌ KATILMAYANLAR', data.katilmayanlar.map(id => `<@${id}>`), '#ed4245'),
        ];

        if (data.basarisizlar.length) {
            embeds.push(...embedPages(
                '⚠️ ROLÜ ALINAMAYANLAR',
                data.basarisizlar.map(x => `<@${x.id}> — \`${x.reason}\``),
                '#f1c40f',
            ));
        }

        await sendEmbedsSafe(kanal, embeds);
    } catch (error) {
        console.error('[aktiflik] sonuç logu gönderilemedi:', error.message);
    }
}

/* ---------------- Komut ---------------- */
module.exports = {
    data: new SlashCommandBuilder()
        .setName('aktiflik')
        .setDescription('Aktiflik testi başlatır')
        .addStringOption(option =>
            option.setName('süre')
                .setDescription('Test süresi (örn: 1h, 2d, 30m)')
                .setRequired(true)
        )
        .addRoleOption(option =>
            option.setName('rol')
                .setDescription('Hedef rol: katılmayanın bu rolü çekilir (boş: ekip rolü)')
                .setRequired(false)
        )
        .addAttachmentOption(option =>
            option.setName('resim')
                .setDescription('Test embedinde gösterilecek resim (bot dosyalarına kaydedilir)')
                .setRequired(false)
        )
        .addBooleanOption(option =>
            option.setName('resmi_kaldir')
                .setDescription('Kayıtlı resmi kaldır')
                .setRequired(false)
        ),

    async execute(interaction) {
        try {
            // Owner / Boss rol kontrolü
            if (!isYetkili(interaction)) {
                return interaction.reply({
                    content: '❌ Bu komutu sadece **Boss** rolüne sahip kullanıcılar kullanabilir!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            const timeInput = interaction.options.getString('süre');
            const durationMs = sureCoz(timeInput);
            if (!durationMs) {
                return interaction.reply({
                    content: '❌ Geçersiz süre formatı! Örnek: `1h`, `2d`, `30m`, `10s`',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // Minimum 1 dakika, max 2 gün kontrolü
            const minDuration = 60 * 1000; // 1 dakika
            const maxDuration = 2 * 24 * 60 * 60 * 1000; // 2 gün

            if (durationMs < minDuration || durationMs > maxDuration) {
                return interaction.reply({
                    content: '❌ Süre en az 1 dakika, en fazla 2 gün olmalıdır!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            // --- Resim: yeni yükleme veya kaldırma ---
            const resim = interaction.options.getAttachment('resim');
            const resmiKaldir = interaction.options.getBoolean('resmi_kaldir');

            if (resim) {
                if (resim.contentType && !resim.contentType.startsWith('image/')) {
                    return interaction.reply({ content: '❌ Bu dosya bir resim değil! (png/jpg/gif/webp)', flags: MessageFlags.Ephemeral });
                }
                try {
                    await saveImage(resim);
                } catch (error) {
                    console.error('Aktiflik resmi kaydedilemedi:', error.message);
                    return interaction.reply({ content: `❌ Resim kaydedilemedi: \`${error.message}\``, flags: MessageFlags.Ephemeral });
                }
            } else if (resmiKaldir) {
                clearImages();
            }

            // Hedef rol: komutta seçildiyse o, yoksa ekip rolü (ID her zaman normalize edilir)
            const hedefRol = interaction.options.getRole('rol');
            const roleId = (hedefRol && hedefRol.id !== interaction.guild.id ? gecerliRolId(hedefRol.id) : null)
                || rolBul(interaction.guild, config.memberRoleId)?.id
                || gecerliRolId(config.memberRoleId);

            return testiBaslat(interaction, { testMode: false, durationMs, roleId });

        } catch (error) {
            console.error('Aktiflik komutu hatası:', error);
            if (!interaction.replied) {
                interaction.reply({
                    content: '❌ Bir hata oluştu!',
                    flags: MessageFlags.Ephemeral,
                });
            }
        }
    },
};

/* ---------------- Test modu komutu ---------------- */
module.exports.executeTest = async (interaction) => {
    try {
        if (!isYetkili(interaction)) {
            return interaction.reply({
                content: '❌ Bu komutu sadece **Boss** rolüne sahip kullanıcılar kullanabilir!',
                flags: MessageFlags.Ephemeral,
            });
        }

        const sureInput = interaction.options.getString('süre') || '30s';
        const durationMs = sureCoz(sureInput);
        if (!durationMs) {
            return interaction.reply({
                content: '❌ Geçersiz süre formatı! Örnek: `30s`, `1m`, `5m`',
                flags: MessageFlags.Ephemeral,
            });
        }

        // Test modu: 10 saniye - 1 saat
        if (durationMs < 10 * 1000 || durationMs > 60 * 60 * 1000) {
            return interaction.reply({
                content: '❌ Test süresi 10 saniye ile 1 saat arasında olmalıdır!',
                flags: MessageFlags.Ephemeral,
            });
        }

        const hedefKanal = interaction.options.getChannel('kanal') || interaction.channel;
        if (!hedefKanal || !hedefKanal.isTextBased?.()) {
            return interaction.reply({
                content: '❌ Test sadece metin kanallarında başlatılabilir!',
                flags: MessageFlags.Ephemeral,
            });
        }

        const izinler = hedefKanal.permissionsFor?.(interaction.guild.members.me);
        if (izinler && !izinler.has('SendMessages')) {
            return interaction.reply({
                content: `❌ Botun ${hedefKanal} kanalında **Mesaj Gönder** yetkisi yok!`,
                flags: MessageFlags.Ephemeral,
            });
        }

        // Rol sadece görüntüleme amaçlı; test bitince rol çekilmez
        const hedefRol = interaction.options.getRole('rol');
        const roleId = (hedefRol && hedefRol.id !== interaction.guild.id ? gecerliRolId(hedefRol.id) : null)
            || rolBul(interaction.guild, config.memberRoleId)?.id
            || gecerliRolId(config.memberRoleId);

        await testiBaslat(interaction, { testMode: true, durationMs, roleId, hedefKanal });
    } catch (error) {
        console.error('Aktiflik test modu hatası:', error);
        if (!interaction.replied) {
            interaction.reply({
                content: '❌ Test başlatılamadı!',
                flags: MessageFlags.Ephemeral,
            }).catch(() => { });
        }
    }
};

/* ---------------- Testi bitir ---------------- */
async function endActivityTest(messageId, cancelled = false) {
    const test = activeTests.get(messageId);
    if (!test || test.ending) return;
    test.ending = true;

    if (test.timer) {
        clearTimeout(test.timer);
        test.timer = null;
    }

    try {
        // 1) Ana mesajı bitiş tasarımına çevir
        if (test.message) {
            try {
                await test.message.edit({ ...buildEndView({ ...test, cancelled }), allowedMentions: { parse: [] } });
            } catch (error) {
                console.error('[aktiflik] bitiş mesajı düzenlenemedi:', error.message);
            }
        }

        if (!cancelled) {
            // 2) Hedef role sahip üyeleri topla (başlangıçtaki roleId ile birebir aynı)
            const targetRoleId = gecerliRolId(test.roleId) || gecerliRolId(config.memberRoleId);
            const role = targetRoleId
                ? (test.guild.roles.cache.get(targetRoleId) || await test.guild.roles.fetch(targetRoleId).catch(() => null))
                : null;

            const katilanlar = [];
            const katilmayanlar = [];
            let alinanlar = [];
            let basarisizlar = [];

            if (role) {
                const members = await test.guild.members.fetch();

                for (const member of members.values()) {
                    if (member.user?.bot) continue;
                    if (!member.roles.cache.has(role.id)) continue;

                    if (test.participants.has(member.id)) katilanlar.push(member.id);
                    else katilmayanlar.push(member.id);
                }

                // 3) Katılmayanlardan rolü çek (test modunda çekilmez, hatalarda durmadan devam et)
                if (!test.testMode) {
                    const hedefUyeler = katilmayanlar
                        .map(id => members.get(id))
                        .filter(Boolean);

                    const sonuc = await rolleriCek(test.guild, role, hedefUyeler);
                    alinanlar = sonuc.alinanlar;
                    basarisizlar = sonuc.basarisizlar;
                }
            }

            // 4) Log kanalına iki listeli sonuç raporu gönder
            await sendResultLog(test, { role, katilanlar, katilmayanlar, alinanlar, basarisizlar });
        }
    } catch (error) {
        console.error('[aktiflik] test bitirme hatası:', error);
    } finally {
        activeTests.delete(messageId);
        removeSavedTest(messageId);
    }
}

/* ---------------- Bot yeniden başladıktan sonra devam ---------------- */
module.exports.resumeTests = async (client) => {
    const saved = loadTests();
    if (!saved.length) return;

    for (const s of saved) {
        try {
            const guild = client.guilds.cache.get(s.guildId) || client.guilds.cache.first();
            if (!guild) { removeSavedTest(s.messageId); continue; }

            const channel = await client.channels.fetch(s.channelId).catch(() => null);
            const message = channel?.isTextBased?.()
                ? await channel.messages.fetch(s.messageId).catch(() => null)
                : null;

            if (!message) { removeSavedTest(s.messageId); continue; }

            const test = {
                endTime: s.endTime,
                participants: new Set(s.participants || []),
                roleId: rolBul(guild, s.roleId)?.id
                    || gecerliRolId(s.roleId)
                    || rolBul(guild, config.memberRoleId)?.id
                    || gecerliRolId(config.memberRoleId),
                starterId: s.starterId ?? null,
                message,
                guild,
                testMode: Boolean(s.testMode),
                timer: null,
            };

            activeTests.set(s.messageId, test);
            saveTest(test); // roleId/starterId normalize edilmiş haliyle kaydet

            const remaining = s.endTime - Date.now();
            if (remaining <= 0) {
                console.log(`[INFO] Aktiflik testi süresi geçmiş, bitiriliyor: ${s.messageId}`);
                await endActivityTest(s.messageId);
                continue;
            }

            test.timer = setTimeout(() => {
                endActivityTest(s.messageId).catch(error => {
                    console.error('[aktiflik] devam eden test bitirilemedi:', error);
                });
            }, remaining);

            console.log(`[INFO] Aktiflik testi devam ettirildi (${Math.round(remaining / 60000)} dk kaldı).`);
        } catch (error) {
            console.error('[aktiflik] test devam ettirme hatası:', error);
            removeSavedTest(s.messageId);
        }
    }
};

/* ---------------- İptal et ---------------- */
async function iptalEt(test) {
    test.ending = true;

    if (test.timer) {
        clearTimeout(test.timer);
        test.timer = null;
    }

    try {
        await test.message.edit({ ...buildCancelView(test), allowedMentions: { parse: [] } });
    } catch (error) {
        console.error('[aktiflik] iptal mesajı düzenlenemedi:', error.message);
    }

    activeTests.delete(test.message.id);
    removeSavedTest(test.message.id);
}

/* ---------------- Butonlar ---------------- */
module.exports.handleButton = async (interaction) => {
    const id = interaction.customId;
    if (!['aktiflik_confirm', 'aktiflik_leave', 'aktiflik_cancel'].includes(id)) return;

    try {
        const test = activeTests.get(interaction.message.id);
        if (!test) {
            return interaction.reply({
                content: '❌ Bu aktiflik testi artık geçerli değil!',
                flags: MessageFlags.Ephemeral,
            });
        }

        /* --------- Testi iptal et (sadece başlatan kişi veya yönetici) --------- */
        if (id === 'aktiflik_cancel') {
            const adminMi = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
                || interaction.member?.permissions?.has(PermissionFlagsBits.Administrator);
            const yetkili = interaction.user.id === test.starterId || adminMi;

            if (!yetkili) {
                return interaction.reply({
                    content: '❌ Bu butonu yalnızca **testi başlatan kişi** veya **yöneticiler** kullanabilir!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            if (test.ending) {
                return interaction.reply({
                    content: '⚠️ Test zaten bitiriliyor, iptal edilemez.',
                    flags: MessageFlags.Ephemeral,
                });
            }

            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            await iptalEt(test);
            return interaction.editReply('⛔ Aktiflik testi iptal edildi. Rol çekilmedi, log gönderilmedi.');
        }

        /* --------- Katılımdan ayrıl --------- */
        if (id === 'aktiflik_leave') {
            if (!test.participants.has(interaction.user.id)) {
                return interaction.reply({
                    content: '❌ Zaten katılımcı değilsiniz!',
                    flags: MessageFlags.Ephemeral,
                });
            }

            test.participants.delete(interaction.user.id);
            saveTest(test);
            await refreshStartMessage(test);

            return interaction.reply({
                content: '👋 Aktiflikten ayrıldınız. Katılımcı sayısı güncellendi.',
                flags: MessageFlags.Ephemeral,
            });
        }

        /* --------- Katıl --------- */
        if (test.participants.has(interaction.user.id)) {
            return interaction.reply({
                content: '❌ Zaten katılımınızı onayladınız!',
                flags: MessageFlags.Ephemeral,
            });
        }

        test.participants.add(interaction.user.id);
        saveTest(test);
        await refreshStartMessage(test);

        return interaction.reply({
            content: '✅ Aktifliğiniz onaylandı!',
            flags: MessageFlags.Ephemeral,
        });

    } catch (error) {
        console.error('Aktiflik buton hatası:', error);
        if (!interaction.replied && !interaction.deferred) {
            return interaction.reply({
                content: '❌ Bir hata oluştu!',
                flags: MessageFlags.Ephemeral,
            }).catch(() => { });
        }
    }
};

// Test/doğrulama için görünüm üreticileri
module.exports.buildStartView = buildStartView;
module.exports.buildEndView = buildEndView;
module.exports.buildCancelView = buildCancelView;
