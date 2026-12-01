// commands/aktiflikkurulum.js
// Aktiflik log kanalı + kategorisi kurar.
// - @everyone kanalı göremez (sadece yöneticiler / Administrator görür)
// - Bot ve Boss rolü erişebilir
// - Kanal ID'si data/log.json içine "zraktiflik-log" olarak yazılır
const {
    SlashCommandBuilder,
    ChannelType,
    PermissionFlagsBits,
    OverwriteType,
    EmbedBuilder,
    MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../utils/env');

const LOG_FILE = path.join(__dirname, '../data/log.json');
const KATEGORI_ADI = '📊 AKTİFLİK SİSTEMİ';
const KANAL_ADI = '📊-┇-zraktiflik-log';
const KANAL_KONUSU = 'Aktiflik testi sonuç logları — sadece yöneticiler görebilir.';

function isYetkili(interaction) {
    const owner = Array.isArray(config.ownerId)
        ? config.ownerId.includes(interaction.user.id)
        : config.ownerId === interaction.user.id;
    const boss = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
    const admin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
    return Boolean(owner || boss || admin);
}

// Kanal/kategori izinleri: herkese kapalı, bot + boss rolü açık
function izinler(guild) {
    const overwrites = [
        {
            id: guild.roles.everyone.id,
            type: OverwriteType.Role,
            deny: [PermissionFlagsBits.ViewChannel],
        },
    ];

    const me = guild.members.me;
    if (me) {
        overwrites.push({
            id: me.id,
            type: OverwriteType.Member,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.EmbedLinks,
                PermissionFlagsBits.ReadMessageHistory,
                PermissionFlagsBits.AttachFiles,
            ],
        });
    }

    if (config.ownerRoleId) {
        overwrites.push({
            id: config.ownerRoleId,
            type: OverwriteType.Role,
            allow: [PermissionFlagsBits.ViewChannel],
        });
    }

    return overwrites;
}

function logKaydet(kanalId) {
    const logData = JSON.parse(fs.readFileSync(LOG_FILE, 'utf8'));
    logData['zraktiflik-log'] = kanalId;
    fs.writeFileSync(LOG_FILE, JSON.stringify(logData, null, 2), 'utf8');
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('aktiflikkurulum')
        .setDescription('Aktiflik log kategorisi ve kanalını kurar (sadece yöneticiler görür)')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

    async execute(interaction) {
        if (!isYetkili(interaction)) {
            return interaction.reply({
                content: '❌ Bu komutu sadece **yöneticiler** veya **Boss** rolü kullanabilir!',
                flags: MessageFlags.Ephemeral,
            });
        }

        const guild = interaction.guild;
        const me = guild.members.me;

        if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({
                content: '❌ Botun **Kanalları Yönet** yetkisi yok!',
                flags: MessageFlags.Ephemeral,
            });
        }

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        try {
            const overwrites = izinler(guild);

            // Kategori: varsa yeniden kullan, yoksa oluştur
            let kategori = guild.channels.cache.find(
                c => c.type === ChannelType.GuildCategory && c.name === KATEGORI_ADI,
            );

            if (!kategori) {
                kategori = await guild.channels.create({
                    name: KATEGORI_ADI,
                    type: ChannelType.GuildCategory,
                    permissionOverwrites: overwrites,
                    reason: `${interaction.user.tag} | /aktiflikkurulum`,
                });
            } else {
                await kategori.permissionOverwrites.set(overwrites).catch(() => { });
            }

            // Kanal: varsa yeniden kullan ve kategoriye taşı, yoksa oluştur
            let kanal = guild.channels.cache.find(
                c => c.type === ChannelType.GuildText && c.name === KANAL_ADI,
            );

            if (kanal) {
                if (kanal.parentId !== kategori.id) {
                    await kanal.setParent(kategori, { lockPermissions: false })
                        .catch(error => console.error('[aktiflikkurulum] kanal taşınamadı:', error.message));
                }
                await kanal.permissionOverwrites.set(overwrites);
                await kanal.setTopic(KANAL_KONUSU).catch(() => { });
            } else {
                kanal = await guild.channels.create({
                    name: KANAL_ADI,
                    type: ChannelType.GuildText,
                    parent: kategori.id,
                    topic: KANAL_KONUSU,
                    permissionOverwrites: overwrites,
                    reason: `${interaction.user.tag} | /aktiflikkurulum`,
                });
            }

            // Log kanalı olarak kaydet (aktiflik bitiş raporları buraya gider)
            logKaydet(kanal.id);

            const embed = new EmbedBuilder()
                .setColor('#2ecc71')
                .setTitle('✅ Aktiflik Kanalı Kuruldu')
                .addFields(
                    { name: '📁 Kategori', value: `${kategori}`, inline: true },
                    { name: '📊 Kanal', value: `${kanal}`, inline: true },
                    { name: '🔒 Görünürlük', value: 'Sadece yöneticiler', inline: true },
                    { name: '🗂️ Log Kaydı', value: '`data/log.json → zraktiflik-log`', inline: false },
                )
                .setDescription(
                    'Aktiflik testi bittiğinde **katılanlar / katılmayanlar** raporu otomatik olarak bu kanala gönderilecek.\n' +
                    'Kanal `@everyone` rolüne kapalıdır; yöneticiler ve bot görebilir.',
                )
                .setFooter({ text: config.footer?.text || 'Gxrkan' })
                .setTimestamp();

            return interaction.editReply({ embeds: [embed] });
        } catch (error) {
            console.error('[aktiflikkurulum] hata:', error);
            return interaction.editReply({
                content: `❌ Kurulum başarısız: \`${error.message}\``,
            }).catch(() => { });
        }
    },
};
