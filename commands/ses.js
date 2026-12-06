// commands/ses.js
// Botu bir ses kanalına bağlar ve AFK olarak bekletir.
// Bağlantı kopsa bile otomatik yeniden bağlanır. /ses cikar ile durdurulur.
const { SlashCommandBuilder, ChannelType, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const config = require('../config.json');
const voice = require('../utils/voice');
const { VoiceConnectionStatus } = require('@discordjs/voice');

function isAuthorized(interaction) {
    if (config.ownerId.includes(interaction.user.id)) return true;
    if (config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId)) return true;
    return false;
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('ses')
        .setDescription('Botu ses kanalına bağlar ve AFK olarak bekletir (kopunca otomatik bağlanır)')
        .addSubcommand(s => s
            .setName('baglan')
            .setDescription('Belirtilen ses kanalına bağlanır ve bekler')
            .addChannelOption(o => o.setName('kanal').setDescription('Ses kanalı (boş: botun varsayılan kanalı)').addChannelTypes(ChannelType.GuildVoice).setRequired(false)))
        .addSubcommand(s => s
            .setName('cikar')
            .setDescription('Ses kanalından çıkar ve kalıcı yeniden bağlanmayı durdurur'))
        .addSubcommand(s => s
            .setName('durum')
            .setDescription('Bu sunucudaki kalıcı ses bağlantısı durumunu gösterir')),

    async execute(interaction) {
        if (!isAuthorized(interaction)) {
            return interaction.reply({ content: '❌ Bu komutu sadece **Boss** rolüne sahip kullanıcılar veya bot sahipleri kullanabilir!', ephemeral: true });
        }

        const sub = interaction.options.getSubcommand();

        /* ---------- ÇIKAR ---------- */
        if (sub === 'cikar') {
            voice.setVoiceInactive(interaction.guildId);
            try {
                const conn = require('@discordjs/voice').getVoiceConnection(interaction.guildId);
                if (conn) conn.destroy();
            } catch (e) { /* yoksay */ }
            return interaction.reply({ content: '⏏️ Ses kanalından çıkıldı, kalıcı yeniden bağlanma durduruldu.', ephemeral: true });
        }

        /* ---------- DURUM ---------- */
        if (sub === 'durum') {
            const kayit = voice.getGuildVoice(interaction.guildId);
            const conn = require('@discordjs/voice').getVoiceConnection(interaction.guildId);
            const durum = conn ? conn.state.status : 'yok';
            const kanal = kayit?.channelId ? `<#${kayit.channelId}>` : 'ayarlanmamış';
            const basarili = durum === VoiceConnectionStatus.Ready;
            const kanalObj = kayit?.channelId ? interaction.guild.channels.cache.get(kayit.channelId) || null : null;
            return interaction.reply({
                embeds: [
                    new EmbedBuilder()
                        .setColor(basarili ? '#2ecc71' : '#e74c3c')
                        .setTitle('🔊 Kalıcı Ses Bağlantısı Durumu')
                        .setDescription(
                            `**Sunucu:** ${interaction.guild.name}\n` +
                            `**Kayıtlı kanal:** ${kanal}\n` +
                            `**Kalıcı kayıt:** ${kayit?.active ? 'aktif' : 'kapalı'}\n` +
                            `**Bağlantı durumu:** ${durum === 'yok' ? 'bağlı değil' : durum.charAt(0).toUpperCase() + durum.slice(1)}\n` +
                            `${basarili && kanalObj ? `🔴 O anki kanal: <#${kanalObj.id}>` : ''}` +
                            (kayit?.startedAt ? `\n📅 Başlangıç: <t:${Math.floor(new Date(kayit.startedAt).getTime() / 1000)}:R>` : '')
                        )
                        .setFooter({ text: config.footer.text })
                        .setTimestamp(),
                ],
                ephemeral: true,
            });
        }

        /* ---------- BAĞLAN ---------- */
        const kanal = interaction.options.getChannel('kanal');

        let hedef = kanal;
        if (!hedef) {
            const saved = voice.loadVoiceData();
            if (saved.active && saved.channelId) {
                hedef = await interaction.guild.channels.fetch(saved.channelId).catch(() => null);
            }
        }
        if (!hedef) {
            return interaction.reply({ content: '❌ Bir ses kanalı seçin! (`/ses baglan kanal:`)', ephemeral: true });
        }
        if (hedef.type !== ChannelType.GuildVoice) {
            return interaction.reply({ content: '❌ Seçilen kanal bir ses kanalı değil!', ephemeral: true });
        }

        const perms = hedef.permissionsFor(interaction.client.user);
        if (perms && !perms.has(PermissionFlagsBits.Connect)) {
            return interaction.reply({ content: `❌ Botun \`${hedef.name}\` kanalına bağlanma izni yok!`, ephemeral: true });
        }

        await interaction.deferReply({ ephemeral: true });

        try {
            voice.setVoiceActive(hedef.id, interaction.guildId);
            await voice.connectVoice(interaction.guild, hedef.id);

            // Kopma durumunda otomatik yeniden bağlanma dinleyicileri
            voice.attachReconnect(interaction.client, interaction.guild);

            return interaction.editReply(`🔊 \`${hedef.name}\` kanalına bağlandım ve **AFK** olarak bekliyorum.\n🔄 Bağlantım koparsa otomatik yeniden bağlanırım.\n⏏️ Durdurmak için: \`/ses cikar\``);
        } catch (e) {
            console.error('[SES] Bağlanma hatası:', e.message);
            voice.setVoiceInactive(interaction.guildId);
            return interaction.editReply(`❌ Ses kanalına bağlanılamadı: ${e.message}`);
        }
    },
};
