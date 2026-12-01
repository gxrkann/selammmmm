// commands/kanalsifirla.js
// Kanalı TAMAMEN sıfırlar: mevcut kanalı siler ve aynı isim/ayarlarla yeniden oluşturur.
// Korunan ayarlar: isim, tür, kategori, konum, izinler (overwrite), konu, yavaş mod,
// nsfw, bitrate, kişi limiti, bölge, video kalitesi.
const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    PermissionFlagsBits,
    MessageFlags,
} = require('discord.js');
const config = require('../utils/env');

const METIN_TURLERI = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];
const SES_TURLERI = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const DESTEKLENEN = [...METIN_TURLERI, ...SES_TURLERI];

function isYetkili(interaction) {
    const owner = Array.isArray(config.ownerId)
        ? config.ownerId.includes(interaction.user.id)
        : config.ownerId === interaction.user.id;
    const boss = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
    return Boolean(owner || boss);
}

/* ---------------- Kanal ayarlarını topla ---------------- */
function kanalAyarlari(kanal) {
    const ayarlar = {
        name: kanal.name,
        type: kanal.type,
        parent: kanal.parentId ?? undefined,
        permissionOverwrites: [...kanal.permissionOverwrites.cache.values()].map(o => ({
            id: o.id,
            type: o.type,
            allow: o.allow.bitfield,
            deny: o.deny.bitfield,
        })),
    };

    if (METIN_TURLERI.includes(kanal.type)) {
        ayarlar.topic = kanal.topic ?? null;
        ayarlar.nsfw = Boolean(kanal.nsfw);
        ayarlar.rateLimitPerUser = kanal.rateLimitPerUser ?? 0;
        if (kanal.type === ChannelType.GuildForum) {
            if (kanal.defaultAutoArchiveDuration) ayarlar.defaultAutoArchiveDuration = kanal.defaultAutoArchiveDuration;
            if (typeof kanal.defaultThreadRateLimitPerUser === 'number') {
                ayarlar.defaultThreadRateLimitPerUser = kanal.defaultThreadRateLimitPerUser;
            }
        }
    }

    if (SES_TURLERI.includes(kanal.type)) {
        ayarlar.bitrate = kanal.bitrate ?? undefined;
        ayarlar.userLimit = kanal.userLimit ?? 0;
        ayarlar.rtcRegion = kanal.rtcRegion ?? null;
        if (kanal.videoQualityMode) ayarlar.videoQualityMode = kanal.videoQualityMode;
    }

    return ayarlar;
}

/* ---------------- Sil + yeniden oluştur ---------------- */
async function kanaliSifirla(kanal, sebep, kullaniciId) {
    const guild = kanal.guild;
    const ayarlar = kanalAyarlari(kanal);
    const konum = kanal.rawPosition ?? kanal.position ?? 0;
    const eskiId = kanal.id;

    // Önce yenisini oluştur (bir şey ters giderse kanal kaybolmasın)
    const yeni = await guild.channels.create({ ...ayarlar, reason: sebep });

    let silindi = true;
    try {
        await kanal.delete(sebep);
    } catch (error) {
        silindi = false;
        console.error('[kanalsifirla] eski kanal silinemedi:', error.message);
    }

    // Aynı sıraya geri koy
    try {
        await yeni.setPosition(konum, { reason: sebep });
    } catch (_) { }

    // Yeni kanala, yenileyen kişiyi etiketleyen small-caps bilgi mesajı
    if (kullaniciId && yeni.isTextBased?.()) {
        const bilgi =
            `<@${kullaniciId}> ᴋᴀɴᴀʟı ʏᴇɴɪʟᴇɴᴅɪ. ɪ̇ᴢɪ̇ɴʟᴇʀ, ᴋᴏɴᴜ ᴠᴇ ᴀʏᴀʀʟᴀʀ ᴀʏɴı ᴋᴀʟᴅı.`;
        await yeni.send({ content: bilgi }).catch((error) => {
            console.error('[kanalsifirla] bilgi mesajı gönderilemedi:', error.message);
        });
    }

    console.log(`[kanalsifirla] ${ayarlar.name} (${eskiId}) -> yeni ${yeni.id} | silindi: ${silindi}`);
    return { yeni, silindi, eskiId, ayarlar };
}

function sonucEmbed(kanal, sonuc) {
    const satirlar = [
        `📍 **Kanal:** ${kanal}`,
        `🆔 **Eski ID:** \`${sonuc.eskiId}\``,
        `🆕 **Yeni ID:** \`${sonuc.yeni.id}\``,
        `🧹 **Durum:** ${sonuc.silindi ? 'Eski kanal silindi, aynı ayarlarla yeniden oluşturuldu.' : 'Yeni kanal oluşturuldu ancak eski kanal silinemedi.'}`,
        '',
        '**Korunan ayarlar:** isim, tür, kategori, konum, izinler, konu, yavaş mod, nsfw, bitrate, kişi limiti',
    ];
    return new EmbedBuilder()
        .setColor('#2ecc71')
        .setTitle('🧹 Kanal Sıfırlandı')
        .setDescription(satirlar.join('\n'))
        .setFooter({ text: config.footer.text })
        .setTimestamp();
}

/* ---------------- Onay embed'i ---------------- */
function onayEmbed(kanal) {
    return new EmbedBuilder()
        .setColor('#e67e22')
        .setTitle('⚠️ Kanal Sıfırlanacak')
        .setDescription(
            `📍 Kanal: ${kanal}\n\n` +
            'Bu kanal **tamamen silinip** aynı isim, izinler ve ayarlarla **yeniden oluşturulacak**.\n' +
            'İçindeki tüm mesajlar kalıcı olarak silinir. **Geri alınamaz!**\n\n' +
            'Onaylıyorsan aşağıdaki butona bas.'
        )
        .setFooter({ text: config.footer.text });
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('kanalsifirla')
        .setDescription('Kanalı tamamen silip aynı ayarlarla yeniden oluşturur')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addChannelOption(o => o
            .setName('kanal')
            .setDescription('Sıfırlanacak kanal (boş: bu kanal)')
            .addChannelTypes(...DESTEKLENEN)
            .setRequired(false))
        .addBooleanOption(o => o
            .setName('onay')
            .setDescription('Onay butonu beklemeden hemen sıfırla')
            .setRequired(false)),

    async execute(interaction) {
        if (!isYetkili(interaction)) {
            return interaction.reply({ content: '❌ Bu komutu sadece **bot sahipleri** veya **Boss** rolü kullanabilir!', flags: MessageFlags.Ephemeral });
        }

        const kanal = interaction.options.getChannel('kanal') ?? interaction.channel;
        const onay = interaction.options.getBoolean('onay');

        if (!kanal || !DESTEKLENEN.includes(kanal.type)) {
            return interaction.reply({ content: '❌ Bu kanal türü sıfırlanamaz! (metin, duyuru, forum, ses, sahne desteklenir)', flags: MessageFlags.Ephemeral });
        }

        const me = interaction.guild.members.me;
        if (!me || !kanal.permissionsFor(me)?.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: '❌ Botun bu kanalda **Kanalları Yönet** yetkisi yok!', flags: MessageFlags.Ephemeral });
        }

        // Doğrudan uygula
        if (onay) {
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            try {
                const sonuc = await kanaliSifirla(kanal, `${interaction.user.tag} | /kanalsifirla`, interaction.user.id);
                return interaction.editReply({ embeds: [sonucEmbed(sonuc.yeni, sonuc)] }).catch(() => { });
            } catch (error) {
                console.error('[kanalsifirla] hata:', error);
                return interaction.editReply({ content: `❌ Kanal sıfırlanamadı: ${error.message}` }).catch(() => { });
            }
        }

        // Onay butonu
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`klsf:onay:${kanal.id}`)
                .setLabel('Evet, sıfırla')
                .setEmoji('🗑️')
                .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
                .setCustomId('klsf:iptal')
                .setLabel('İptal')
                .setStyle(ButtonStyle.Secondary),
        );

        return interaction.reply({ embeds: [onayEmbed(kanal)], components: [row], flags: MessageFlags.Ephemeral });
    },

    /* ---------------- Onay butonu ---------------- */
    async handleButton(interaction) {
        const parcalar = interaction.customId.split(':');

        if (parcalar[1] === 'iptal') {
            return interaction.update({ content: '❌ İptal edildi.', embeds: [], components: [] }).catch(() => { });
        }

        if (!isYetkili(interaction)) {
            return interaction.reply({ content: '❌ Bu işlemi sadece **bot sahipleri** veya **Boss** rolü onaylayabilir!', flags: MessageFlags.Ephemeral });
        }

        // klsf:onay:<kanalId>
        const kanalId = parcalar[2];

        await interaction.deferUpdate().catch(() => { });

        const kanal = await interaction.guild.channels.fetch(kanalId).catch(() => null);
        if (!kanal) {
            return interaction.editReply({ content: '❌ Kanal bulunamadı (zaten silinmiş olabilir).', embeds: [], components: [] }).catch(() => { });
        }

        try {
            const sonuc = await kanaliSifirla(kanal, `${interaction.user.tag} | /kanalsifirla`, interaction.user.id);
            return interaction.editReply({ embeds: [sonucEmbed(sonuc.yeni, sonuc)], components: [] }).catch(() => { });
        } catch (error) {
            console.error('[kanalsifirla] hata:', error);
            return interaction.editReply({ content: `❌ Kanal sıfırlanamadı: ${error.message}`, embeds: [], components: [] }).catch(() => { });
        }
    },
};
