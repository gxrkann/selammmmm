// commands/etkinlik.js
// Redzone / in-game yoklama sistemi — Components V2 yerleşimi
//
// Yerleşim (yukarıdan aşağıya):
//   1) Başlık + sağ üst thumbnail + rol etiketi
//   2) Bilgi satırları (kadro, yedek, bitiş, süre, toplanma) + doluluk barları
//   3) Numaralı katılımcı listesi (aşağı doğru)
//   4) Butonlar (listenin altında, resmin üstünde)
//   5) Büyük banner resmi (en altta)
//   6) Resmin hemen altında rol kuralı/bilgi satırı
//
// Rol: varsayılan sabit hedef rol 1570497374483128462 (@Redzone Kadro (silme))
// Katılınca rol verilir; ayrılınca ve süre bitince rol geri alınır.
const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    AttachmentBuilder,
    MessageFlags,
    ContainerBuilder,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    MediaGalleryBuilder,
} = require('discord.js');
const config = require('../config.json');
const fs = require('fs');
const path = require('path');
const { cozumele } = require('../utils/gorsel');

const ETKINLIK_FILE = path.join(__dirname, '../data/etkinlik.json');
const DATA_DIR = path.join(__dirname, '../data');
const BRAND = config.footer?.text || 'Gxrkan';

// Sabit hedef rol (istenen): @Redzone Kadro (silme)
const REDZONE_ROLE_ID = '1570497374483128462';

// Özel emoji adları ve bulunamazsa kullanılacak fallback'ler
const EMOJI_NAMES = {
    status: 'kechi_status',
    member: 'kechi_member',
    target: 'kechi_target',
    saat: 'oxchi_saat',
    ayarlar: 'oxchi_ayarlar',
    voice: 'kechi_voice',
};

const EMOJI_FALLBACKS = {
    status: '📢',
    member: '👥',
    target: '🎯',
    saat: '⏰',
    ayarlar: '⚙️',
    voice: '🔊',
};

// Banner ayarı: config.json içine `"etkinlikBanner": "https://.../resim.png"`
// veya `"etkinlikBanner": "data/redzone-banner.png"` yazabilirsin.
// Boş bırakırsan data/redzone-banner.* aranır, yoksa Sanzy logosu kullanılır.
const BANNER_SETTING = String(config.etkinlikBanner || config.redzoneBanner || '').trim();

/* ---------------- Veri yardımcıları ---------------- */
function load() {
    try {
        if (fs.existsSync(ETKINLIK_FILE)) return JSON.parse(fs.readFileSync(ETKINLIK_FILE, 'utf8'));
    } catch (e) { console.error('[ETKİNLİK] Veri okunamadı:', e.message); }
    return {};
}

function save(data) {
    try {
        fs.writeFileSync(ETKINLIK_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) { console.error('[ETKİNLİK] Veri yazılamadı:', e.message); }
}

function getActive() { return load().active || null; }
function setActive(ev) { const d = load(); d.active = ev; save(d); }
function clearActive() { const d = load(); delete d.active; save(d); }

function isOwner(interaction, ev) {
    if (ev && interaction.user.id === ev.ownerId) return true;
    const owners = Array.isArray(config.ownerId) ? config.ownerId : [config.ownerId];
    if (owners.includes(interaction.user.id)) return true;
    if (config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId)) return true;
    return false;
}

/* ---------------- Gece 12 (ertesi 00:00) hesabı ---------------- */
function nextMidnight() {
    const d = new Date();
    d.setHours(24, 0, 0, 0);
    return d.getTime();
}

/* ---------------- HH:MM saati çözücü ---------------- */
function parseTime(str) {
    const m = String(str).trim().match(/^([01]?\d|2[0-3])[:.]([0-5]\d)$/);
    if (!m) return null;
    return { h: Number(m[1]), min: Number(m[2]) };
}

// { h, min } → bugünün tarihiyle timestamp; saat geçmişse yarına kaydırır
function atHourToday(t) {
    const d = new Date();
    d.setHours(t.h, t.min, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
}

/* ---------------- Alfabetik sıralama ---------------- */
function sortByIdsAlphabetically(ids, guild) {
    return [...(ids || [])].sort((a, b) => {
        const ma = guild?.members?.cache?.get(a);
        const mb = guild?.members?.cache?.get(b);
        const na = (ma?.displayName || ma?.user?.username || a).toLowerCase();
        const nb = (mb?.displayName || mb?.user?.username || b).toLowerCase();
        return na.localeCompare(nb, 'tr');
    });
}

/* ---------------- Emoji çözümleme (tek yerden) ---------------- */
function emojiFor(guild, key) {
    const name = EMOJI_NAMES[key];
    const caches = [
        guild?.emojis?.cache,
        guild?.client?.emojis?.cache,
        guild?.client?.application?.emojis?.cache,
    ];

    for (const cache of caches) {
        if (!cache) continue;
        const found = typeof cache.find === 'function'
            ? cache.find(e => e.name === name)
            : [...cache.values()].find(e => e.name === name);
        if (found) return `<${found.animated ? 'a' : ''}:${found.name}:${found.id}>`;
    }

    return EMOJI_FALLBACKS[key];
}

/* ---------------- Dinamik doluluk barı (3. görsel) ---------------- */
// Kişi sayısı arttıkça dolar; kadro/yedek kotasına göre oranlanır.
function dolulukBari(dolu, kota, uzunluk = 12) {
    const max = Math.max(0, Number(kota) || 0);
    const deger = Math.max(0, Math.min(Number(dolu) || 0, max || Number(dolu) || 0));
    const oran = max > 0 ? deger / max : 0;
    const doluBlok = Math.max(0, Math.min(uzunluk, Math.round(oran * uzunluk)));
    return '█'.repeat(doluBlok) + '░'.repeat(Math.max(0, uzunluk - doluBlok));
}

/* ---------------- Süre metni ---------------- */
function sureMetni(ev) {
    const ms = Math.max(0, (ev.endAt || 0) - (ev.startAt || 0));
    const saat = Math.floor(ms / 3_600_000);
    const dk = Math.round((ms % 3_600_000) / 60_000);
    if (saat > 0 && dk > 0) return `${saat} ꜱᴀᴀᴛ ${dk} ᴅᴋ`;
    if (saat > 0) return `${saat} ꜱᴀᴀᴛ`;
    return `${Math.max(1, dk)} ᴅᴋ`;
}

/* ---------------- Banner çözümleme (kolay değiştirme) ---------------- */
function resolveBanner() {
    // Merkezi görsel ayarları (görsel-ayar komutu) en yüksek öncelik
    const merkezi = cozumele('redzone', 'banner');
    if (merkezi.url) return { url: merkezi.url, file: merkezi.file };

    const adaylar = [];

    if (BANNER_SETTING) {
        if (/^https?:\/\//i.test(BANNER_SETTING)) {
            return { url: BANNER_SETTING, file: null };
        }
        adaylar.push(path.isAbsolute(BANNER_SETTING)
            ? BANNER_SETTING
            : path.join(__dirname, '..', BANNER_SETTING));
    }

    // data/redzone-banner.(png|jpg|jpeg|gif|webp)
    try {
        for (const n of fs.readdirSync(DATA_DIR)) {
            if (/^redzone-banner\.(png|jpe?g|gif|webp)$/i.test(n)) {
                adaylar.push(path.join(DATA_DIR, n));
            }
        }
    } catch { /* yoksay */ }

    // Son çare: proje kökündeki büyük logo
    adaylar.push(path.join(__dirname, '../Sanzy_logosu_ve_ylan_detaylar.png'));

    for (const file of adaylar) {
        if (file && fs.existsSync(file)) {
            const name = path.basename(file);
            return { url: `attachment://${name}`, file };
        }
    }
    return { url: null, file: null };
}

/* ---------------- Katılımcı listesi ---------------- */
function katilimciListesi(ev, guild) {
    const kadro = sortByIdsAlphabetically(ev.kadro, guild);
    const yedek = sortByIdsAlphabetically(ev.yedek, guild);

    if (!kadro.length && !yedek.length) return '_Henüz katılım yok_';

    const lines = [];
    let i = 1;
    for (const id of kadro) lines.push(`${i++}. <@${id}>`);
    for (const id of yedek) lines.push(`${i++}. <@${id}> · \`yedek\``);
    return lines.join('\n');
}

/* ---------------- Butonlar ---------------- */
function buildButtons(disabled = false) {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('etk_katil').setLabel('ᴋᴀᴛıʟ').setStyle(ButtonStyle.Success).setEmoji('✅').setDisabled(disabled),
        new ButtonBuilder().setCustomId('etk_ayril').setLabel('ᴀʏʀɪʟ').setStyle(ButtonStyle.Danger).setEmoji('❌').setDisabled(disabled),
        new ButtonBuilder().setCustomId('etk_bilgi').setLabel('ʙɪʟɢɪ').setStyle(ButtonStyle.Primary).setEmoji('ℹ️').setDisabled(disabled),
        new ButtonBuilder().setCustomId('etk_iptal').setLabel('ɪ̇ᴘᴛᴀʟ ᴇᴛ').setStyle(ButtonStyle.Secondary).setEmoji('⛔').setDisabled(disabled),
    );
}

/* ---------------- Payload (Components V2) ---------------- */
function buildPayload(ev, guild, extraLine = null) {
    const roleId = ev.roleId || REDZONE_ROLE_ID;
    const roleMention = `<@&${roleId}>`;
    const banner = resolveBanner();
    const logo = cozumele('redzone', 'logo');
    const bitti = ev.status === 'bitti';

    const E = {
        status: emojiFor(guild, 'status'),
        member: emojiFor(guild, 'member'),
        target: emojiFor(guild, 'target'),
        saat: emojiFor(guild, 'saat'),
        ayarlar: emojiFor(guild, 'ayarlar'),
        voice: emojiFor(guild, 'voice'),
    };

    const endSec = Math.floor((ev.endAt || Date.now()) / 1000);
    const toplanma = ev.toplanmaAt ? `: <t:${Math.floor(ev.toplanmaAt / 1000)}:t>` : '';

    const satirlar = [
        `### ${E.status} redzone`,
        roleMention,
        '',
        `${E.member} ・ ᴋᴀᴅʀᴏ: ${dolulukBari(ev.kadro?.length, ev.kadroMax)} ${ev.kadro?.length ?? 0}/${ev.kadroMax}`,
        `${E.target} ・ ʏᴇᴅᴇᴋ: ${dolulukBari(ev.yedek?.length, ev.yedekMax)} ${ev.yedek?.length ?? 0}/${ev.yedekMax}`,
        `${E.saat} ・ ʙɪᴛɪꜱ: <t:${endSec}:F> · <t:${endSec}:R>`,
        `${E.ayarlar} ・ ꜱᴜʀᴇ: ${sureMetni(ev)}`,
        `${E.voice} ・ ᴛᴏᴘʟᴀɴᴍᴀ${toplanma}`,
        '',
        '**ᴋᴀᴛɪʟɪᴍᴄɪʟᴀʀ**',
        katilimciListesi(ev, guild),
    ];

    if (bitti) satirlar.push('', '**✅ ʏᴏᴋʟᴀᴍᴀ ᴛᴀᴍᴀᴍʟᴀɴᴅɪ**');
    if (extraLine) satirlar.push('', extraLine);

    let icerik = satirlar.join('\n');
    if (icerik.length > 3900) icerik = `${icerik.slice(0, 3900)}…`;

    const container = new ContainerBuilder().setAccentColor(0xed4245);
    const icerikDisplay = new TextDisplayBuilder().setContent(icerik);

    // 1) Başlık + rol + bilgi + liste (sağ üstte küçük thumbnail = logo; büyük banner = media gallery)
    const thumbUrl = logo.url || banner.url;
    if (thumbUrl) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(icerikDisplay)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbUrl)),
        );
    } else {
        container.addTextDisplayComponents(icerikDisplay);
    }

    // 2) Butonlar: listenin altında, resmin üstünde
    container.addActionRowComponents(buildButtons(bitti));

    // 3) Büyük banner resmi: en altta
    if (banner.url) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: banner.url } }),
        );
    }

    // 4) Resmin hemen altında kural/bilgi satırı
    container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
            `ᴋᴀᴛɪʟɪɴᴄᴀ ${roleMention} ᴠᴇʀɪʟɪʀ. ᴀʏʀɪʟɪɴᴄᴀ ᴠᴇ ꜱᴜʀᴇ ʙɪᴛɪɴᴄᴇ ᴀʟɪɴɪʀ.`,
        ),
    );

    const files = [];
    if (logo.file) files.push(new AttachmentBuilder(logo.file, { name: path.basename(logo.file) }));
    if (banner.file && banner.file !== logo.file) files.push(new AttachmentBuilder(banner.file, { name: path.basename(banner.file) }));

    return { container, files };
}

/* ---------------- Bitiş zamanlayıcısı ---------------- */
let bitisTimer = null;

function bitisZamanlayicisiKur(client, ev) {
    bitisZamanlayicisiniTemizle();
    if (!ev?.endAt) return;
    const kalan = Math.max(1000, ev.endAt - Date.now());
    bitisTimer = setTimeout(() => {
        bitisTimer = null;
        Promise.resolve(module.exports.endEvent(client)).catch(e => {
            console.error('[ETKİNLİK] Bitiş zamanlayıcı hatası:', e?.message || e);
        });
    }, kalan);
}

function bitisZamanlayicisiniTemizle() {
    if (bitisTimer) {
        clearTimeout(bitisTimer);
        bitisTimer = null;
    }
}

/* ---------------- Mesaj gönderme / güncelleme ---------------- */
async function sendEventMessage(kanal, ev) {
    // Alfabetik sıralama için üyeleri cache'e yükle
    await kanal.guild.members.fetch().catch(() => { });

    const { container, files } = buildPayload(ev, kanal.guild);
    const payload = {
        components: [container],
        flags: MessageFlags.IsComponentsV2,
        fetchReply: true,
    };
    if (files.length) payload.files = files;
    return kanal.send(payload);
}

async function updateEventMessage(client, ev, extraLine = null) {
    try {
        const channel = await client.channels.fetch(ev.channelId).catch(() => null);
        if (!channel || !channel.isTextBased()) return;
        const message = await channel.messages.fetch(ev.messageId).catch(() => null);
        if (!message) return;

        const guild = message.guild;
        await guild.members.fetch().catch(() => { });

        const { container, files } = buildPayload(ev, guild, extraLine);
        const payload = { components: [container] };
        if (files.length) payload.files = files; // attachment:// için her edit'te yeniden ekle
        await message.edit(payload);
    } catch (e) {
        console.error('[ETKİNLİK] Mesaj güncelleme hatası:', e.message);
    }
}

/* ---------------- Mesaj silme (güvenli) ---------------- */
async function deleteEventMessage(client, ev) {
    if (!ev?.channelId || !ev?.messageId) return false;
    try {
        const channel = client.channels.cache.get(ev.channelId)
            || await client.channels.fetch(ev.channelId).catch(() => null);
        if (!channel || !channel.isTextBased()) return false;

        const message = channel.messages.cache.get(ev.messageId)
            || await channel.messages.fetch(ev.messageId).catch(() => null);
        if (!message) return false; // zaten elle silinmiş

        await message.delete();
        return true;
    } catch (e) {
        // 10008: Unknown Message, 10003: Unknown Channel, 50001: Missing Access
        if ([10008, 10003, 50001].includes(e?.code)) return false;
        console.error('[ETKİNLİK] Bitiş mesajı silinemedi:', e?.message || e);
        return false;
    }
}

/* ---------------- Komut ---------------- */
module.exports = {
    data: new SlashCommandBuilder()
        .setName('ingame')
        .setDescription('Redzone / in-game yoklama oluşturur')
        .addIntegerOption(o => o.setName('kadro').setDescription('Kadro kapasitesi (ana kadro)').setRequired(true).setMinValue(1).setMaxValue(50))
        .addIntegerOption(o => o.setName('yedek').setDescription('Yedek kapasitesi').setRequired(true).setMinValue(0).setMaxValue(20))
        .addIntegerOption(o => o.setName('baslangic').setDescription('Kaç dakika sonra başlasın? (boş: hemen başlar)').setMinValue(1).setMaxValue(720))
        .addStringOption(o => o.setName('toplanma').setDescription('Toplanma saati, HH:MM (örn: 20:50 — boş: başlangıç anı)').setMaxLength(5))
        .addStringOption(o => o.setName('bitis').setDescription('Bitiş saati, HH:MM (örn: 22:30 — boş: gece 12)').setMaxLength(5))
        .addStringOption(o => o.setName('kod').setDescription('Etkinlik kodu (boş bırakılırsa rastgele üretilir)').setMaxLength(20))
        .addChannelOption(o => o.setName('kanal').setDescription('Mesajın gönderileceği kanal (boş: bu kanal)')),

    async execute(interaction) {
        const owners = Array.isArray(config.ownerId) ? config.ownerId : [config.ownerId];
        const isOwnerUser = owners.includes(interaction.user.id);
        const isOwnerRole = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
        if (!isOwnerUser && !isOwnerRole) {
            return interaction.reply({ content: '❌ Bu komutu sadece yetkililer kullanabilir!', ephemeral: true });
        }

        if (getActive()) {
            return interaction.reply({ content: '❌ Zaten aktif bir etkinlik var! Önce İPTAL ET butonunu kullanın.', ephemeral: true });
        }

        await interaction.deferReply({ ephemeral: true });

        const kadroMax = interaction.options.getInteger('kadro');
        const yedekMax = interaction.options.getInteger('yedek');
        const baslangicDk = interaction.options.getInteger('baslangic') ?? 0;
        const kod = interaction.options.getString('kod') || Math.random().toString(36).slice(2, 8).toUpperCase();
        const kanal = interaction.options.getChannel('kanal') ?? interaction.channel;

        const toplanmaStr = interaction.options.getString('toplanma');
        const bitisStr = interaction.options.getString('bitis');

        let toplanmaAt = null;
        if (toplanmaStr) {
            const t = parseTime(toplanmaStr);
            if (!t) return interaction.editReply('❌ Geçersiz toplanma saati! Format: `20:50` (HH:MM) yazın.');
            toplanmaAt = atHourToday(t);
        }

        let endAt = null;
        if (bitisStr) {
            const t = parseTime(bitisStr);
            if (!t) return interaction.editReply('❌ Geçersiz bitiş saati! Format: `22:30` (HH:MM) yazın.');
            endAt = atHourToday(t);
        }

        if (!kanal || kanal.type !== ChannelType.GuildText) {
            return interaction.editReply('❌ Geçerli bir metin kanalı seçin!');
        }

        const now = Date.now();
        const startAt = now + baslangicDk * 60_000;

        if (endAt === null) endAt = nextMidnight();
        if (endAt <= startAt) {
            return interaction.editReply('❌ Bitiş saati başlangıçtan sonra olmalı! (Örn: `bitis:22:30`)');
        }

        if (toplanmaAt === null) {
            toplanmaAt = baslangicDk >= 10 ? startAt - 10 * 60_000 : now;
        }

        const ev = {
            messageId: null,
            channelId: kanal.id,
            guildId: interaction.guildId,
            ownerId: interaction.user.id,
            kadroMax, yedekMax,
            kadro: [], yedek: [],
            startAt,
            endAt,
            code: kod,
            roleId: REDZONE_ROLE_ID,
            status: baslangicDk === 0 ? 'basladi' : 'beklemede',
            toplanmaAt,
        };

        const message = await sendEventMessage(kanal, ev);
        ev.messageId = message.id;
        setActive(ev);

        if (ev.status === 'beklemede') {
            setTimeout(() => module.exports.startEvent(interaction.client), Math.max(1000, ev.startAt - now));
        }
        bitisZamanlayicisiKur(interaction.client, ev);

        const bitisYazi = `<t:${Math.floor(ev.endAt / 1000)}:F>`;
        await interaction.editReply(
            `✅ Yoklama oluşturuldu: ${kanal}\n🌙 **Bitiş:** ${bitisYazi} — roller geri alınır, yoklama mesajı otomatik silinir.`,
        );
    },

    /* ---------------- Buton handler ---------------- */
    async handleButton(interaction) {
        const ev = getActive();
        if (!ev || interaction.message.id !== ev.messageId) {
            return interaction.reply({ content: '❌ Bu etkinlik artık aktif değil!', ephemeral: true });
        }

        const userId = interaction.user.id;
        const roleId = ev.roleId || REDZONE_ROLE_ID;

        /* ---- KATIL ---- */
        if (interaction.customId === 'etk_katil') {
            if (ev.status === 'bitti') {
                return interaction.reply({ content: '⛔ Bu yoklama tamamlandı.', ephemeral: true });
            }
            if (ev.kadro.includes(userId) || ev.yedek.includes(userId)) {
                return interaction.reply({ content: '⚠️ Zaten katıldın!', ephemeral: true });
            }

            await interaction.deferReply({ ephemeral: true });

            let yedekMi = false;
            if (ev.kadro.length < ev.kadroMax) {
                ev.kadro.push(userId);
            } else if (ev.yedek.length < ev.yedekMax) {
                ev.yedek.push(userId);
                yedekMi = true;
            } else {
                return interaction.editReply('❌ Kadro ve yedek dolu!');
            }
            setActive(ev);

            // Katılınca rol her durumda verilir
            const member = await interaction.guild.members.fetch(userId).catch(() => null);
            if (member && roleId && !member.roles.cache.has(roleId)) {
                await member.roles.add(roleId, 'Redzone yoklama katılımı')
                    .catch(error => console.error('[ETKİNLİK] Rol verilemedi:', member.user?.tag, error.message));
            }

            await updateEventMessage(interaction.client, ev);
            return interaction.editReply(
                yedekMi
                    ? '✅ Kadro dolu — **YEDEK** olarak kaydoldun, rol verildi.'
                    : '✅ Yoklamaya katıldın — rol verildi.',
            );
        }

        /* ---- AYRIL ---- */
        if (interaction.customId === 'etk_ayril') {
            const wasIn = ev.kadro.includes(userId) || ev.yedek.includes(userId);
            if (!wasIn) {
                return interaction.reply({ content: '⚠️ Zaten etkinlikte değilsin!', ephemeral: true });
            }
            await interaction.deferReply({ ephemeral: true });

            ev.kadro = ev.kadro.filter(id => id !== userId);
            ev.yedek = ev.yedek.filter(id => id !== userId);

            // Boşalan kadro yerine yedeği yükselt
            if (ev.kadro.length < ev.kadroMax && ev.yedek.length > 0) {
                const promoted = ev.yedek.shift();
                ev.kadro.push(promoted);
                if (roleId) {
                    const m = await interaction.guild.members.fetch(promoted).catch(() => null);
                    if (m && !m.roles.cache.has(roleId)) {
                        await m.roles.add(roleId, 'Yedekten kadroya yükseltildi').catch(() => { });
                    }
                }
            }

            // Ayrılan kişiden rolü al
            if (roleId) {
                const member = await interaction.guild.members.fetch(userId).catch(() => null);
                if (member && member.roles.cache.has(roleId)) {
                    await member.roles.remove(roleId, 'Redzone yoklamasından ayrıldı')
                        .catch(error => console.error('[ETKİNLİK] Rol alınamadı:', member.user?.tag, error.message));
                }
            }

            setActive(ev);
            await updateEventMessage(interaction.client, ev);
            return interaction.editReply('👋 Etkinlikten ayrıldın — rolün geri alındı.');
        }

        /* ---- BİLGİ ---- */
        if (interaction.customId === 'etk_bilgi') {
            const roleMention = `<@&${roleId}>`;
            const embed = new EmbedBuilder()
                .setColor('#2b6cb0')
                .setTitle('ℹ️ YOKLAMA BİLGİLERİ')
                .setDescription(
                    `🎯 **HEDEF ROL:** ${roleMention}\n` +
                    `👥 **KADRO:** ${ev.kadro.length}/${ev.kadroMax}\n` +
                    `🎟️ **YEDEK:** ${ev.yedek.length}/${ev.yedekMax}\n` +
                    `🌙 **BİTİŞ:** <t:${Math.floor(ev.endAt / 1000)}:F> (<t:${Math.floor(ev.endAt / 1000)}:R>)\n` +
                    `🔑 **ETKİNLİK KODU:** ${ev.status === 'beklemede' ? '`YOK`' : `\`${ev.code}\``}\n\n` +
                    `🚨 **Süre bitince listedeki kişilerden rol geri alınır.**`,
                )
                .setFooter({ text: BRAND })
                .setTimestamp();
            return interaction.reply({ embeds: [embed], ephemeral: true });
        }

        /* ---- İPTAL ET ---- */
        if (interaction.customId === 'etk_iptal') {
            if (!isOwner(interaction, ev)) {
                return interaction.reply({ content: '❌ Etkinliği sadece oluşturan yetkili veya bot sahipleri iptal edebilir!', ephemeral: true });
            }
            await interaction.deferReply({ ephemeral: true });
            await module.exports.destroyEvent(interaction.client, '🛑 Etkinlik yetkili tarafından iptal edildi.');
            return interaction.editReply('🛑 Etkinlik iptal edildi — mesaj silindi, roller geri çekildi.');
        }
    },

    /* ---------------- Başlatma ---------------- */
    async startEvent(client) {
        const ev = getActive();
        if (!ev || ev.status === 'bitti') return;
        if (ev.status === 'basladi') return;

        ev.status = 'basladi';
        setActive(ev);

        try {
            const guild = client.guilds.cache.get(ev.guildId);
            if (!guild) { clearActive(); return; }

            await guild.members.fetch().catch(() => { });
            const roleId = ev.roleId || REDZONE_ROLE_ID;

            ev.kadro = (ev.kadro || []).filter(id => guild.members.cache.has(id));
            ev.yedek = (ev.yedek || []).filter(id => guild.members.cache.has(id));
            setActive(ev);

            for (const id of [...ev.kadro, ...ev.yedek]) {
                const member = guild.members.cache.get(id);
                if (!member) continue;
                if (!member.roles.cache.has(roleId)) {
                    await member.roles.add(roleId, 'Redzone yoklaması başladı').catch(() => { });
                }
            }

            await updateEventMessage(client, ev);

            bitisZamanlayicisiKur(client, ev);
        } catch (e) {
            console.error('[ETKİNLİK] Başlatma hatası:', e);
        }
    },

    /* ---------------- Süre bitince ---------------- */
    async endEvent(client) {
        const ev = getActive();
        if (!ev || ev.status === 'bitti' || ev.status === 'iptal') return;
        await module.exports.completeEvent(client);
    },

    // Süre dolunca: listedeki kişilerden rolü al, yoklama mesajını sil
    async completeEvent(client) {
        const ev = getActive();
        if (!ev) return;

        ev.status = 'bitti';
        setActive(ev);

        try {
            const guild = client.guilds.cache.get(ev.guildId);
            const roleId = ev.roleId || REDZONE_ROLE_ID;

            if (guild) {
                await guild.members.fetch().catch(() => { });
                const herkes = new Set([...(ev.kadro || []), ...(ev.yedek || [])]);
                for (const id of herkes) {
                    const member = guild.members.cache.get(id) || await guild.members.fetch(id).catch(() => null);
                    if (!member) continue;
                    if (member.roles.cache.has(roleId)) {
                        await member.roles.remove(roleId, 'Redzone yoklama süresi bitti')
                            .catch(error => console.error('[ETKİNLİK] Süre bitince rol alınamadı:', member.user?.tag, error.message));
                    }
                }
            }

            // Mesajı otomatik sil (elle silinmişse sessizce geç)
            const silindi = await deleteEventMessage(client, ev);
            console.log(`[ETKİNLİK] Yoklama tamamlandı — ${new Set([...(ev.kadro || []), ...(ev.yedek || [])]).size} kişiden rol geri alındı.${silindi ? ' Mesaj silindi.' : ' Mesaj zaten yoktu/silinemedi.'}`);
        } catch (e) {
            console.error('[ETKİNLİK] Tamamlama hatası:', e);
        } finally {
            bitisZamanlayicisiniTemizle();
            clearActive();
        }
    },

    /* ---------------- İptal (mesajı sil) ---------------- */
    async destroyEvent(client, customNote) {
        const ev = getActive();
        if (!ev) return;

        try {
            const guild = client.guilds.cache.get(ev.guildId);
            const roleId = ev.roleId || REDZONE_ROLE_ID;

            if (guild) {
                await guild.members.fetch().catch(() => { });
                const holders = guild.members.cache.filter(m => m.roles.cache.has(roleId));
                for (const [, member] of holders) {
                    await member.roles.remove(roleId, 'Etkinlik iptal edildi').catch(() => { });
                }
            }

            if (guild) {
                const channel = await client.channels.fetch(ev.channelId).catch(() => null);
                if (channel && channel.isTextBased()) {
                    const message = await channel.messages.fetch(ev.messageId).catch(() => null);
                    if (message) await message.delete().catch(() => { });
                }
            }

            bitisZamanlayicisiniTemizle();
            clearActive();
            console.log(`[ETKİNLİK] Etkinlik iptal edildi.${customNote ? ` (${customNote})` : ''}`);
        } catch (e) {
            console.error('[ETKİNLİK] İptal hatası:', e);
            bitisZamanlayicisiniTemizle();
            clearActive();
        }
    },

    /* ---------------- Bot yeniden başlarsa devam ---------------- */
    async resume(client) {
        try {
            const ev = getActive();
            if (!ev) return;
            if (ev.status === 'bitti' || ev.status === 'iptal') {
                // Yarım kalmış bitiş/iptal işlemi: mesaj hâlâ duruyorsa temizle
                await deleteEventMessage(client, ev);
                bitisZamanlayicisiniTemizle();
                clearActive();
                return;
            }

            const now = Date.now();

            // Bitiş zamanı çoktan geçmişse: mesaj silinmiş olsa bile rol alma ve
            // temizlik işlemlerini tamamla (bot kapalıyken süre dolmuş olabilir).
            if (!ev.endAt || ev.endAt <= now) {
                console.log('[INFO] Süresi dolmuş yoklama bulundu — bitiş işlemleri uygulanıyor.');
                await module.exports.endEvent(client);
                return;
            }

            const channel = await client.channels.fetch(ev.channelId).catch(() => null);
            if (!channel || !channel.isTextBased()) { bitisZamanlayicisiniTemizle(); clearActive(); return; }

            const message = await channel.messages.fetch(ev.messageId).catch(() => null);
            if (!message) {
                // Mesaj elle silinmiş: gösterilecek bir yoklama kalmadı.
                console.log('[INFO] Yoklama mesajı bulunamadı — kayıt temizleniyor.');
                bitisZamanlayicisiniTemizle();
                clearActive();
                return;
            }

            if (ev.status === 'beklemede') {
                if (ev.startAt > now) {
                    setTimeout(() => module.exports.startEvent(client), ev.startAt - now);
                } else {
                    await module.exports.startEvent(client);
                    return;
                }
            }

            // Kalan süreye göre silme/bitiş zamanlayıcısını yeniden kur
            bitisZamanlayicisiKur(client, ev);
            console.log(`[INFO] Yoklama devam ettirildi (bitiş: ${new Date(ev.endAt).toLocaleString('tr-TR')}, ${Math.round((ev.endAt - now) / 60000)} dk sonra — mesaj otomatik silinecek).`);
        } catch (e) {
            console.error('[ETKİNLİK] Devam ettirme hatası:', e);
        }
    },
};

/* ---------------- Sunucudan ayrılan katılımcıyı düşür ---------------- */
module.exports.handleMemberLeave = async function (member) {
    try {
        const ev = getActive();
        if (!ev) return;

        const wasInKadro = ev.kadro.includes(member.id);
        const wasInYedek = ev.yedek.includes(member.id);
        if (!wasInKadro && !wasInYedek) return;

        ev.kadro = ev.kadro.filter(id => id !== member.id);
        ev.yedek = ev.yedek.filter(id => id !== member.id);

        if (ev.kadro.length < ev.kadroMax && ev.yedek.length > 0) {
            const promoted = ev.yedek.shift();
            ev.kadro.push(promoted);
        }
        setActive(ev);
        await updateEventMessage(member.client, ev, `🚪 <@${member.id}> sunucudan ayrıldı — listeden çıkarıldı.`);
    } catch (e) {
        console.error('[ETKİNLİK] Üye çıkış temizliği hatası:', e);
    }
};

// Test/doğrulama için
module.exports.buildPayload = buildPayload;
module.exports.buildButtons = buildButtons;
module.exports.dolulukBari = dolulukBari;
module.exports.emojiFor = emojiFor;
module.exports.resolveBanner = resolveBanner;
module.exports.deleteEventMessage = deleteEventMessage;
