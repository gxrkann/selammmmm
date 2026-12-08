// commands/topludm.js
// Toplu DM duyuru sistemi — yeniden tasarlanmış mesaj düzeni
//
// Mesaj yapısı (yukarıdan aşağıya):
//   1) Başlık: 📩 ᴅᴜʏᴜʀᴜ
//   2) Alıcı etiketi + özel mesaj
//   3) Butonlar (mesaj metninin altında, büyük görselin üstünde)
//   4) Büyük banner / resim (en altta)
//   5) Sağ üstte küçük sunucu logosu (thumbnail)
//
// Butonlar:
//   - sᴜɴᴜᴄᴜʏᴀ ɢɪᴛ (Link, 🔗) → sunucu davet linki
//   - ᴍᴇsᴀᴊı sɪʟ (Danger, 🗑️) → kendi DM'deki bot mesajını siler
//
// Rate limit: her DM arasında DELAY_MS gecikme, her adım try/catch.
const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    AttachmentBuilder,
} = require('discord.js');
const config = require('../config.json');
const fs = require('fs');
const path = require('path');
const { cozumele } = require('../utils/gorsel');

const DATA_DIR = path.join(__dirname, '../data');
const DELAY_MS = 1200; // DM başına bekleme (rate limit koruması)

function isAuthorized(interaction) {
    if (config.ownerId.includes(interaction.user.id)) return true;
    if (config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId)) return true;
    return false;
}

// Banner çözümü: gorsel-ayarlari.json (topludm_banner) > config.topluDMBanner > data/toplu-dm-banner.* > yok
function resolveBanner() {
    const merkezi = cozumele('topludm', 'banner');
    if (merkezi.url) return { url: merkezi.url, file: merkezi.file };

    const ayar = String(config.topluDMBanner || config.duyuruBanner || '').trim();
    if (ayar) {
        if (/^https?:\/\//i.test(ayar)) return { url: ayar, file: null };
        const dosya = path.isAbsolute(ayar) ? ayar : path.join(__dirname, '..', ayar);
        if (fs.existsSync(dosya)) return { url: `attachment://${path.basename(dosya)}`, file: dosya };
    }
    try {
        for (const n of fs.readdirSync(DATA_DIR)) {
            if (/^toplu-dm-banner\.(png|jpe?g|gif|webp)$/i.test(n)) {
                const dosya = path.join(DATA_DIR, n);
                return { url: `attachment://${n}`, file: dosya };
            }
        }
    } catch { /* yoksay */ }
    return { url: null, file: null };
}

// Logo çözümü: config.topludmLogo (gorsel-ayarlari.json'dan) > kanal/guild ikonu
function resolveLogo(guild) {
    const logo = cozumele('topludm', 'logo');
    if (logo.url) return logo;
    return {
        url: guild?.iconURL({ size: 256 }) || undefined,
        file: null,
        isim: null,
    };
}

function davetLinki() {
    return String(config.sunucuDavetLinki || config.inviteLink || '').trim() || null;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('topludm')
        .setDescription('Belirtilen role sahip tüm üyelere DM\'den toplu duyuru gönderir')
        .addRoleOption(o =>
            o.setName('rol')
                .setDescription('Mesajın gideceği rol (@everyone = herkese)')
                .setRequired(true),
        )
        .addStringOption(o =>
            o.setName('mesaj')
                .setDescription('DM\'de gönderilecek özel mesaj metni')
                .setRequired(true)
                .setMaxLength(1800),
        ),

    async execute(interaction) {
        if (!isAuthorized(interaction)) {
            return interaction.reply({
                content: '❌ Bu komutu sadece **Boss** rolüne sahip kullanıcılar veya bot sahipleri kullanabilir!',
                ephemeral: true,
            });
        }

        const rol = interaction.options.getRole('rol');
        const mesaj = interaction.options.getString('mesaj');

        const herkesMi = rol.id === interaction.guild.id;
        if (rol.managed && !herkesMi) {
            return interaction.reply({
                content: '❌ Bu rol yönetilen bir roldür, üzerindeki üyeler DM alamaz!',
                ephemeral: true,
            });
        }

        await interaction.deferReply({ ephemeral: true });

        await interaction.guild.members.fetch().catch(() => { });
        const hedefler = [...interaction.guild.members.cache.values()]
            .filter(m => !m.user.bot && (herkesMi || m.roles.cache.has(rol.id)));

        if (hedefler.length === 0) {
            return interaction.editReply('❌ Bu role sahip hiç üye yok (botlar hariç).');
        }

        const banner = resolveBanner();
        const logo = resolveLogo(interaction.guild);
        const link = davetLinki();

        const basari = [];
        const engellenen = [];
        const hatali = [];
        const hataKodlari = new Set();
        let ilkHataMesaj = null;

        for (const member of hedefler) {
            try {
                const embed = new EmbedBuilder()
                    .setColor('#e91e63') // pembe/zarf duyuru stili
                    .setTitle('📩 ᴅᴜʏᴜʀᴜ')
                    .setDescription(`**<@${member.id}>**\n\n${mesaj}`)
                    .setThumbnail(logo.url || undefined)
                    .setFooter({ text: config.footer?.text || 'Gxrkan' })
                    .setTimestamp();

                if (banner.url) embed.setImage(banner.url);

                const row = new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setLabel('sᴜɴᴜᴄᴜʏᴀ ɢɪᴛ')
                        .setStyle(ButtonStyle.Link)
                        .setEmoji('🔗')
                        .setURL(link || 'https://discord.gg/'),
                    new ButtonBuilder()
                        .setCustomId(`dm_sil:${member.id}`)
                        .setLabel('ᴍᴇsᴀᴊı sɪʟ')
                        .setStyle(ButtonStyle.Danger)
                        .setEmoji('🗑️'),
                );

                const dmFiles = [];
                if (logo.file) dmFiles.push(new AttachmentBuilder(logo.file, { name: path.basename(logo.file) }));
                if (banner.file && (!logo.file || banner.file !== logo.file)) {
                    dmFiles.push(new AttachmentBuilder(banner.file, { name: path.basename(banner.file) }));
                }

                await member.send({
                    embeds: [embed],
                    components: [row],
                    files: dmFiles,
                });
                basari.push(member.id);
            } catch (e) {
                console.error(`[TOPLO_DM] ${member.id} DM hatası:`, e);
                if (e.code) hataKodlari.add(e.code);
                if (!ilkHataMesaj) ilkHataMesaj = `${e.name || 'Hata'}: ${e.message || e}`;
                if (e.code === 50007) engellenen.push(member.id);
                else hatali.push(member.id);
            }
            await new Promise(r => setTimeout(r, DELAY_MS));
        }

        // Banner dosyası varsa özet mesajına eklemeye gerek yok (DM'lerde zaten gitti)
        const ozet = new EmbedBuilder()
            .setColor(engellenen.length || hatali.length ? '#e67e22' : '#2ecc71')
            .setTitle('📨 Toplu DM Sonucu')
            .addFields(
                { name: '🔹 Hedef rol', value: `${rol} (${hedefler.length} üye)`, inline: true },
                { name: '✅ Gönderildi', value: `\`${basari.length}\``, inline: true },
                { name: '🚫 DM kapalı', value: `\`${engellenen.length}\``, inline: true },
                { name: '❌ Hata', value: `\`${hatali.length}\``, inline: true },
                { name: '📋 Hata kodları', value: hataKodlari.size ? `\`${[...hataKodlari].join(', ')}\`` : '—', inline: false },
                { name: '🔍 İlk hata detayı', value: ilkHataMesaj || '—', inline: false },
            )
            .setFooter({ text: config.footer?.text || 'Gxrkan' })
            .setTimestamp();

        return interaction.editReply({ embeds: [ozet] });
    },

    /* ---------------- "Mesajı sil" butonu ---------------- */
    async handleSilButton(interaction) {
        const m = interaction.customId.match(/^dm_sil:(\d+)$/);
        if (!m) return;

        const hedefId = m[1];
        if (interaction.user.id !== hedefId) {
            return interaction.reply({
                content: '❌ Bu mesajı sadece alıcı kendi silebilir.',
                ephemeral: true,
            });
        }

        try {
            await interaction.message.delete();
            await interaction.reply({
                content: '🗑️ Mesaj silindi.',
                ephemeral: true,
            });
        } catch (e) {
            console.error('[TOPLO_DM] Mesaj silinemedi:', e.message);
            await interaction.reply({
                content: '❌ Mesaj silinemedi.',
                ephemeral: true,
            });
        }
    },
};
