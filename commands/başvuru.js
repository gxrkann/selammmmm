const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits, StringSelectMenuBuilder, AttachmentBuilder } = require('discord.js');
const config = require('../config.json');
const fs = require('fs');
const path = require('path');
const { cozumele } = require('../utils/gorsel');

// Ticket numarasını saklamak için dosya
const TICKET_DATA_FILE = path.join(__dirname, '../data/tickets.json');

// Ticket numarasını yükle
function loadTicketData() {
    if (!fs.existsSync(TICKET_DATA_FILE)) {
        return { lastTicketNumber: 0 };
    }
    try {
        return JSON.parse(fs.readFileSync(TICKET_DATA_FILE, 'utf8'));
    } catch (error) {
        console.error('Ticket verileri yüklenirken hata:', error);
        return { lastTicketNumber: 0 };
    }
}

// Ticket numarasını kaydet
function saveTicketData(data) {
    try {
        fs.writeFileSync(TICKET_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('Ticket verileri kaydedilirken hata:', error);
    }
}

// Sonraki ticket numarasını al
function getNextTicketNumber() {
    const data = loadTicketData();
    data.lastTicketNumber = (data.lastTicketNumber || 0) + 1;
    saveTicketData(data);
    return data.lastTicketNumber;
}

// Ticket islemlerini zrticketlog kanalina logla
async function sendTicketLog(guild, embed) {
    try {
        const logData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log.json'), 'utf8'));
        const logId = logData['zrticketlog'];
        if (!logId) return;
        const ch = guild.channels.cache.get(logId) || await guild.channels.fetch(logId).catch(() => null);
        if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => { });
    } catch (e) {
        console.error('Ticket log hatası:', e);
    }
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('başvuru')
        .setDescription('Ekip başvuru butonu ve mesajını gönderir')
        .addChannelOption(option =>
            option.setName('kanal')
                .setDescription('Mesajın gönderileceği kanal')
                .setRequired(true)
        ),

    async execute(interaction) {
        try {
            // Sadece owner kullanabilir (kullanıcı veya owner rolü)
            const isOwnerUser = config.ownerId.includes(interaction.user.id);
            const isOwnerRole = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
            if (!isOwnerUser && !isOwnerRole) {
                return interaction.reply({
                    content: '❌ Bu komutu sadece bot sahibi kullanabilir!',
                    ephemeral: true
                });
            }

            const targetChannel = interaction.options.getChannel('kanal');

            if (targetChannel.type !== ChannelType.GuildText) {
                return interaction.reply({
                    content: '❌ Sadece metin kanalları seçilebilir!',
                    ephemeral: true
                });
            }

            // Görselleri merkezi ayarlardan çözümle (varsayılan: proje kökündeki Zaira logoları)
            const basvuruLogo = cozumele('basvuru', 'logo');
            const basvuruBanner = cozumele('basvuru', 'banner');

            const thumbFile = basvuruLogo.file
                ? new AttachmentBuilder(basvuruLogo.file, { name: basvuruLogo.isim || 'basvuru-logo.png' })
                : new AttachmentBuilder(path.join(__dirname, '../Zaira_logo.png'), { name: 'Zaira_logo.png' });
            const imageFile = basvuruBanner.file
                ? new AttachmentBuilder(basvuruBanner.file, { name: basvuruBanner.isim || 'basvuru-banner.png' })
                : new AttachmentBuilder(path.join(__dirname, '../Zaira_logo_kirpilmis.png'), { name: 'Zaira_logo_kirpilmis.png' });

            const thumbUrl = basvuruLogo.url || 'attachment://Zaira_logo.png';
            const imageUrl = basvuruBanner.url || 'attachment://Zaira_logo_kirpilmis.png';

            // İlk embed (başvuru mesajı) — referansla aynı düzen: başlık, metin, büyük resim, hemen altında buton
            const başvuruEmbed = new EmbedBuilder()
                .setTitle('**Ekip Başvuru Butonu**')
                .setDescription('Gxrkan Ekip Sunucumuza Hoşgeldiniz. Ekibe Başvurmak İçin Butona Basabilirsiniz')
                .setImage(imageUrl)
                .setThumbnail(thumbUrl)
                .setColor("#de4a4a")
                .setFooter({ text: `${config.footer.text} Bot's` });

            // Buton
            const başvuruButton = new ActionRowBuilder()
                .addComponents(
                    new ButtonBuilder()
                        .setCustomId('basvuru_button')
                        .setLabel('Ekip Başvuru')
                        .setStyle(ButtonStyle.Success)
                );

            await targetChannel.send({
                embeds: [başvuruEmbed],
                components: [başvuruButton],
                files: [thumbFile, imageFile]
            });

            await interaction.reply({
                content: `✅ Başvuru mesajı ${targetChannel} kanalına gönderildi!`,
                ephemeral: true
            });

        } catch (error) {
            console.error('Başvuru komutu hatası:', error);
            if (!interaction.replied) {
                interaction.reply({
                    content: '❌ Bir hata oluştu!',
                    ephemeral: true
                }).catch(() => { });
            }
        }
    },

    // Buton tıklama handler'ı
    async handleButton(interaction) {
        try {
            if (interaction.customId !== 'basvuru_button') return;

            const guild = interaction.guild;
            const user = interaction.user;

            // Kategoriyi bul: Ayrica (ATEN) kategorisinde ticketler acar
            let categoryId = config.ticketCategoryId;

            if (!categoryId) {
                // Ayrica (ATEN) kategorisini ara
                const atenCategory = [...guild.channels.cache.values()].find(
                    c => c.type === ChannelType.GuildCategory && (c.name.includes('ATEN') || c.name.includes('aten'))
                );
                if (atenCategory) {
                    categoryId = atenCategory.id;
                }
            }

            if (!categoryId) {
                return interaction.reply({
                    content: '❌ Ayrica (ATEN) ticket kategorisi bulunamadı! `/setup aç` ile kategoriyi oluşturun.',
                    ephemeral: true
                });
            }

            // Kullanıcının zaten açık bir başvuru kanalı var mı kontrol et
            const existingTicket = [...guild.channels.cache.values()].find(
                c => c.parentId === categoryId &&
                    c.type === ChannelType.GuildText &&
                    c.permissionOverwrites.cache.has(user.id)
            );

            if (existingTicket) {
                return interaction.reply({
                    content: `❌ Zaten açık bir başvurunuz bulunuyor: ${existingTicket}\nLütfen önce mevcut başvurunuzun sonuçlanmasını bekleyin.`,
                    ephemeral: true
                });
            }

            // Ticket numarası al
            const ticketNumber = getNextTicketNumber();

            // Kullanıcı adını temizle (Discord kanal isimlendirme kurallarına uygun)
            const cleanUsername = user.username.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'user';

            // Kanal adı: ┇1┇kullanıcıadı
            const channelName = `┇${ticketNumber}┇${cleanUsername}`;

            // Ticket kanalı oluştur
            const ticketChannel = await guild.channels.create({
                name: channelName,
                type: ChannelType.GuildText,
                parent: categoryId,
                permissionOverwrites: [
                    {
                        id: guild.roles.everyone.id,
                        deny: [PermissionFlagsBits.ViewChannel]
                    },
                    {
                        id: user.id,
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.ReadMessageHistory
                        ]
                    }
                ]
            });

            // Kullanıcıya ve @ELDER, @Jayfex gibi rollere mention ekle
            const elderRole = [...guild.roles.cache.values()].find(r => r.name.toLowerCase() === 'elder' || r.name.toLowerCase().includes('elder'));
            const jayfexRole = [...guild.roles.cache.values()].find(r => r.name.toLowerCase() === 'jayfex' || r.name.toLowerCase().includes('jayfex'));

            let mentions = '';
            if (elderRole) mentions += `<@&${elderRole.id}>`;
            if (elderRole && jayfexRole) mentions += ' | ';
            if (jayfexRole) mentions += `<@&${jayfexRole.id}>`;

            // Eğer hiç rol bulunamadıysa sadece kullanıcıyı mention et
            if (!mentions) mentions = `<@${user.id}>`;

            // İlk embed (Ticket oluşturuldu)
            const ticketCreatedEmbed = new EmbedBuilder()
                .setTitle('**Ekip Başvuru için Ticket Oluşturuldu!**')
                .setDescription(
                    `${user} kişisi <t:${Math.floor(Date.now() / 1000)}:R> tarihinde destek talebi oluşturdu.\n` +
                    `**Oluşturulan destek talebinin bilgilerini aşağıda belirttim;**`
                )
                .setThumbnail(user.displayAvatarURL({ size: 256 }))
                .addFields(
                    {
                        name: '**Oluşturan Kullanıcı:**',
                        value: `\`\`\`fix\n${user.username}\n\`\`\``,
                        inline: false
                    },
                    {
                        name: '**Kategori:**',
                        value: '\`\`\`fix\nEkip Başvuru\n\`\`\`',
                        inline: false
                    }
                )
                .setColor("#1e1f22")
                .setFooter({ text: config.footer.text, iconURL: interaction.client.user.displayAvatarURL({ size: 256 }) })
                .setTimestamp();

            // İkinci embed (Sorular) — istek üzerine kaldırıldı

            // Ticket işlemleri select menu
            const closeSelect = new ActionRowBuilder()
                .addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('ticket_close')
                        .setPlaceholder('İşlem Seç!')
                        .addOptions([
                            {
                                label: 'Yetkili Sahiplen',
                                value: 'claim_ticket',
                                description: 'Bu ticketı sahiplen ve ilgilen',
                                emoji: '🙋'
                            },
                            {
                                label: 'Yetkili Beklemeye Al',
                                value: 'hold_ticket',
                                description: 'Ticketı bekleme listesine al',
                                emoji: '⏳'
                            },
                            {
                                label: 'Ticket Kapat',
                                value: 'close_ticket',
                                description: 'Ticket kanalını kapatır ve siler',
                                emoji: '🔒'
                            }
                        ])
                );

            await ticketChannel.send({
                content: mentions,
                embeds: [ticketCreatedEmbed],
                components: [closeSelect]
            });

            // Ticket log kanalina bildirim
            const ticketLogEmbed = new EmbedBuilder()
                .setColor('#de4a4a')
                .setTitle('📩 Yeni Ekip Başvuru Ticketı')
                .setDescription(`${user} adlı kişi bir ekip başvuru ticketı açtı.`)
                .addFields(
                    { name: '👤 Kullanıcı', value: `${user} (\`${user.id}\`)`, inline: true },
                    { name: '🎫 Ticket No', value: `\`${ticketNumber}\``, inline: true },
                    { name: '📂 Kanal', value: `${ticketChannel}`, inline: true },
                    { name: '📅 Zaman', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: false }
                )
                .setFooter({ text: config.footer.text })
                .setTimestamp();
            await sendTicketLog(guild, ticketLogEmbed);

            // Ticket kaydını oluştur
            const ticketsData = loadTicketData();
            if (!ticketsData.tickets) ticketsData.tickets = {};
            ticketsData.tickets[ticketChannel.id] = {
                number: ticketNumber,
                ownerId: user.id,
                createdAt: new Date().toISOString(),
                status: 'acik',
                claimedBy: null,
            };
            saveTicketData(ticketsData);

            await interaction.reply({
                content: `✅ Ticket kanalınız oluşturuldu: ${ticketChannel}`,
                ephemeral: true
            });

        } catch (error) {
            console.error('Başvuru buton handler hatası:', error);
            if (!interaction.replied) {
                interaction.reply({
                    content: '❌ Ticket oluşturulurken bir hata oluştu!',
                    ephemeral: true
                }).catch(() => { });
            }
        }
    },

    // Select menu handler'ı (ticket işlemleri: sahiplen / beklemeye al / kapat)
    async handleSelectMenu(interaction) {
        try {
            if (interaction.customId !== 'ticket_close') return;

            const channel = interaction.channel;
            const guild = interaction.guild;

            // Yetkili mi? (sahiplen/beklemeye al/kapat için gerekli)
            const isOwnerUser = config.ownerId.includes(interaction.user.id);
            const isOwnerRole = config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId);
            const hasManage = interaction.member?.permissions.has(PermissionFlagsBits.ManageGuild);
            const isStaff = isOwnerUser || isOwnerRole || hasManage;

            const action = interaction.values[0];

            /* ---------------- YETKİLİ SAHİPLEN ---------------- */
            if (action === 'claim_ticket') {
                if (!isStaff) {
                    return interaction.reply({
                        content: '❌ Bu işlemi sadece yetkililer yapabilir!',
                        ephemeral: true
                    });
                }

                const ticketsData = loadTicketData();
                const record = ticketsData.tickets?.[channel.id];

                if (record?.claimedBy && record.claimedBy !== interaction.user.id) {
                    return interaction.reply({
                        content: `⚠️ Bu ticket zaten <@${record.claimedBy}> tarafından sahiplenilmiş!`,
                        ephemeral: true
                    });
                }

                if (record) {
                    record.claimedBy = interaction.user.id;
                    record.claimedAt = new Date().toISOString();
                    record.status = 'sahiplenildi';
                    saveTicketData(ticketsData);
                }

                const claimLogEmbed = new EmbedBuilder()
                    .setColor('#1abc9c')
                    .setTitle('🙋 Ticket Sahiplenildi')
                    .setDescription(`Ticket \`#${record?.number}\` sahiplenildi.`)
                    .addFields(
                        { name: '👤 Yetkili', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true }
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, claimLogEmbed);

                // Kanal adına ✅ ekle (sahiplenildi işareti)
                if (!channel.name.startsWith('✅')) {
                    await channel.setName(`✅┇${channel.name.replace(/^[^a-zA-Z0-9]+/, '')}`).catch(() => { });
                }

                const claimEmbed = new EmbedBuilder()
                    .setColor('#1abc9c')
                    .setTitle('🙋 Ticket Sahiplenildi')
                    .setDescription(
                        `👤 **Sahiplenen Yetkili:** ${interaction.user}\n` +
                        `📅 **Sahiplenme Zamanı:** <t:${Math.floor(Date.now() / 1000)}:F>\n\n` +
                        `_Bu ticket artık ${interaction.user} tarafından yönetilecek._`
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();

                return interaction.reply({ embeds: [claimEmbed] });
            }

            /* ---------------- BEKLEMEYE AL ---------------- */
            if (action === 'hold_ticket') {
                if (!isStaff) {
                    return interaction.reply({
                        content: '❌ Bu işlemi sadece yetkililer yapabilir!',
                        ephemeral: true
                    });
                }

                const ticketsData = loadTicketData();
                const record = ticketsData.tickets?.[channel.id];
                if (record) {
                    record.status = 'beklemede';
                    saveTicketData(ticketsData);
                }

                const holdLogEmbed = new EmbedBuilder()
                    .setColor('#f1c40f')
                    .setTitle('⏳ Ticket Beklemeye Alındı')
                    .setDescription(`Ticket \`#${record?.number}\` beklemeye alındı.`)
                    .addFields(
                        { name: '👮 Alan Yetkili', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true }
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, holdLogEmbed);

                // Kanal adına ⏳ ekle
                if (!channel.name.startsWith('⏳')) {
                    await channel.setName(`⏳┇${channel.name.replace(/^[^a-zA-Z0-9]+/, '')}`).catch(() => { });
                }

                const holdEmbed = new EmbedBuilder()
                    .setColor('#f1c40f')
                    .setTitle('⏳ Ticket Beklemeye Alındı')
                    .setDescription(
                        `👮 **Alan Yetkili:** ${interaction.user}\n` +
                        `📅 **Zaman:** <t:${Math.floor(Date.now() / 1000)}:F>\n\n` +
                        `_Başvuru inceleniyor. Sonuç belli olduğunda buradan bildirilecek._`
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();

                // Beklemede kategorisine tasin
                const beklemedeCat = [...guild.channels.cache.values()].find(
                    c => c.type === ChannelType.GuildCategory && c.name === '</ BEKLEMEDE />'
                );
                if (beklemedeCat) {
                    await channel.setParent(beklemedeCat.id).catch(() => { });
                }

                return interaction.reply({ embeds: [holdEmbed] });
            }

            /* ---------------- TICKET KAPAT ---------------- */
            if (action === 'close_ticket') {
                // Ticket sahibi veya yetkili kapatabilsin
                const ticketsData = loadTicketData();
                const record = ticketsData.tickets?.[channel.id];
                const isTicketOwner = record?.ownerId === interaction.user.id;

                if (!isStaff && !isTicketOwner) {
                    return interaction.reply({
                        content: '❌ Bu ticketı sadece sahibi veya yetkililer kapatabilir!',
                        ephemeral: true
                    });
                }

                await interaction.reply({
                    content: `🔒 Ticket ${interaction.user} tarafından kapatılıyor...`,
                });

                // Kaydı temizle
                if (record) {
                    delete ticketsData.tickets[channel.id];
                    saveTicketData(ticketsData);
                }

                const closeLogEmbed = new EmbedBuilder()
                    .setColor('#e74c3c')
                    .setTitle('🔒 Ticket Kapatıldı')
                    .setDescription(`Ticket \`#${record?.number}\` kapatıldı ve silinecek.`)
                    .addFields(
                        { name: '👤 Kapantıran', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true }
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, closeLogEmbed);

                // Kısa bir gecikme sonrası kanalı sil
                setTimeout(async () => {
                    try {
                        await channel.delete();
                    } catch (error) {
                        console.error('Kanal silinirken hata:', error);
                    }
                }, 2000);
            }

        } catch (error) {
            console.error('Ticket işlem hatası:', error);
            if (!interaction.replied) {
                interaction.reply({
                    content: '❌ Ticket işlemi sırasında bir hata oluştu!',
                    ephemeral: true
                }).catch(() => { });
            }
        }
    }
};

