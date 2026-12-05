// events/guildUpdate.js
// Sunucu adı değiştiğinde kayıtlı başvuru panelinin başlığını ve
// sağ alt disabled butonundaki sunucu adını otomatik günceller.
const { Events } = require('discord.js');
const başvuruCommand = require('../commands/başvuru');

module.exports = {
    name: Events.GuildUpdate,
    async execute(oldGuild, newGuild) {
        if (oldGuild.name === newGuild.name) return;

        try {
            await başvuruCommand.updatePanelGuildName(newGuild);
        } catch (error) {
            console.error('[BAŞVURU] guildUpdate panel güncelleme hatası:', error);
        }
    },
};
