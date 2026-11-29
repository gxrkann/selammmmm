// commands/hosgeldin.js
// Karşılama kartının gönderileceği kanalı seçer/kapatır.
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder } = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../utils/env');

const LOG_FILE = path.join(__dirname, '../data/log.json');

function loadLog() {
    if (!fs.existsSync(LOG_FILE)) return {};
    try { return JSON.parse(fs.readFileSync(LOG_FILE, 'utf8')); }
    catch { return {}; }
}
function saveLog(data) {
    fs.writeFileSync(LOG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function isYetkili(interaction) {
    const owner = Array.isArray(config.ownerId)
        ? config.ownerId.includes(interaction.user.id)
        : config.ownerId === interaction.user.id;
    const boss = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
    return Boolean(owner || boss);
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('hosgeldin')
        .setDescription('Hoşgeldin kartı kanalını seçer veya kapatır.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
        .addChannelOption(o => o
            .setName('kanal')
            .setDescription('Karşılama kartı gidecek kanal')
            .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            .setRequired(false))
        .addBooleanOption(o => o
            .setName('kapat')
            .setDescription('Hoşgeldin kartını kapat')
            .setRequired(false)),

    async execute(interaction) {
        if (!isYetkili(interaction)) {
            return interaction.reply({ content: '❌ Bu komutu sadece **bot sahipleri** veya **Boss** rolü kullanabilir!', ephemeral: true });
        }

        const kapat = interaction.options.getBoolean('kapat');
        const kanal = interaction.options.getChannel('kanal');
        const log = loadLog();

        if (kapat) {
            delete log['hosgeldin-kanal'];
            saveLog(log);
            return interaction.reply({
                embeds: [new EmbedBuilder()
                    .setColor('#e74c3c')
                    .setTitle('👋 Hoşgeldin kartı kapatıldı')
                    .setDescription('Yeni üyeler için karşılama kartı artık gönderilmeyecek.')
                    .setFooter({ text: config.footer.text })],
                ephemeral: true,
            });
        }

        if (!kanal) {
            const mevcut = log['hosgeldin-kanal'];
            return interaction.reply({
                embeds: [new EmbedBuilder()
                    .setColor('#3498db')
                    .setTitle('👋 Hoşgeldin kartı')
                    .setDescription(mevcut
                        ? `Şu anki kanal: <#${mevcut}>\nDeğiştirmek için \`/hosgeldin kanal:#kanal\`\nKapatmak için \`/hosgeldin kapat:true\``
                        : 'Henüz kanal seçilmedi.\nSeçmek için: `/hosgeldin kanal:#kanal`')
                    .setFooter({ text: config.footer.text })],
                ephemeral: true,
            });
        }

        log['hosgeldin-kanal'] = kanal.id;
        saveLog(log);

        return interaction.reply({
            embeds: [new EmbedBuilder()
                .setColor('#2ecc71')
                .setTitle('👋 Hoşgeldin kartı hazır')
                .setDescription(`Karşılama kartı artık ${kanal} kanalına gönderilecek.\nKapatmak için: \`/hosgeldin kapat:true\``)
                .setFooter({ text: config.footer.text })],
            ephemeral: true,
        });
    },
};
