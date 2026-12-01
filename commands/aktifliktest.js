// commands/aktifliktest.js
// Aktiflik testini TEST modunda başlatır:
// - Rol çekmez, gerçek log kanalına yazmaz
// - Bitiş tasarımını birebir gösterir, log raporunu testin yapıldığı kanala atar
const { SlashCommandBuilder, ChannelType } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('aktifliktest')
        .setDescription('Aktiflik testini TEST modunda başlatır (rol çekmez, log test kanalına gider)')
        .addStringOption(option =>
            option.setName('süre')
                .setDescription('Test süresi (varsayılan 30s — örn: 10s, 30s, 1m, 5m)')
                .setRequired(false)
        )
        .addChannelOption(option =>
            option.setName('kanal')
                .setDescription('Testin başlatılacağı kanal (boş: bulunduğun kanal)')
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setRequired(false)
        )
        .addRoleOption(option =>
            option.setName('rol')
                .setDescription('Sadece görüntülenecek hedef rol (boş: ekip rolü)')
                .setRequired(false)
        ),

    async execute(interaction) {
        return require('./aktiflik').executeTest(interaction);
    },
};
