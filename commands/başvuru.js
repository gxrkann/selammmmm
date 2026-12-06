// commands/başvuru.js
// Ekip başvuru paneli + ticket (başvuru formu) sistemi.
//
// Panel:  {SunucuAdı} | ᴀʀᴀᴍɪᴢᴀ ᴋᴀᴛɪʟ!
//         durum satırları + kurallar + ana buton + 2 disabled buton
//         (sol: kurulumda girilen özel metin, sağ: güncel sunucu adı)
// Ticket: kanal açılınca başvuru formu (küçük logo + büyük banner + 3 buton)
//
// Ayarlar: data/basvuru-ayarlari.json (guild bazlı, kalıcı)
// Kayıtlar: data/tickets.json
const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    PermissionFlagsBits,
    StringSelectMenuBuilder,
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
const ayarlar = require('../utils/basvuru-ayarlari');

const TICKET_DATA_FILE = path.join(__dirname, '../data/tickets.json');

/* ---------------- Yardımcılar ---------------- */
function ownerIdler() {
    return Array.isArray(config.ownerId) ? config.ownerId : [config.ownerId];
}

function isOwner(interaction) {
    if (ownerIdler().includes(interaction.user.id)) return true;
    return Boolean(config.ownerRoleId && interaction.member?.roles?.cache?.has(config.ownerRoleId));
}

function isStaff(interaction) {
    if (isOwner(interaction)) return true;
    const staffRolId = yetkiliRolId(interaction.guildId);
    if (staffRolId && interaction.member?.roles?.cache?.has(staffRolId)) return true;
    return Boolean(interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild));
}

// Alım sorumlusu rolü: guild ayarı > config.basvuruYetkiliRoleId > config.ownerRoleId
function yetkiliRolId(guildId) {
    const s = ayarlar.getGuild(guildId) || {};
    return s.yetkiliRoleId || config.basvuruYetkiliRoleId || config.ownerRoleId || null;
}

function kirp(metin, uzunluk) {
    const s = String(metin ?? '');
    return s.length > uzunluk ? `${s.slice(0, Math.max(0, uzunluk - 1))}…` : s;
}

// Özel emojiyi (kechi_ayicukkkk, kechi_member...) çözer; yoksa fallback döner.
function emojiFor(guild, name, fallback) {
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
    return fallback;
}

// Guild ayarı > merkezi görsel ayarı > proje varsayılanı
function resolveGorsel(guildId, tur) {
    const s = ayarlar.getGuild(guildId) || {};
    const deger = s[tur];

    if (deger) {
        if (/^https?:\/\//i.test(deger)) return { url: deger, file: null, isim: null };
        const dosya = path.isAbsolute(deger) ? deger : path.join(__dirname, '..', deger);
        if (fs.existsSync(dosya)) {
            return { url: `attachment://${path.basename(dosya)}`, file: dosya, isim: path.basename(dosya) };
        }
    }

    const merkezi = cozumele('basvuru', tur);
    if (merkezi.url) return merkezi;

    const varsayilan = path.join(__dirname, tur === 'logo' ? '../Zaira_logo.png' : '../Zaira_logo_kirpilmis.png');
    return {
        url: `attachment://${path.basename(varsayilan)}`,
        file: varsayilan,
        isim: path.basename(varsayilan),
    };
}

function gorselDosyalari(logo, banner) {
    const files = [];
    if (logo?.file) files.push(new AttachmentBuilder(logo.file, { name: logo.isim || path.basename(logo.file) }));
    if (banner?.file && (!logo?.file || banner.file !== logo.file)) {
        files.push(new AttachmentBuilder(banner.file, { name: banner.isim || path.basename(banner.file) }));
    }
    return files;
}

function gecerliGorselDegeri(deger) {
    if (!deger) return null;
    if (/^https?:\/\/\S+$/i.test(deger)) return deger;
    const dosya = path.isAbsolute(deger) ? deger : path.join(__dirname, '..', deger);
    return fs.existsSync(dosya) ? deger : null;
}

/* ---------------- Ticket verisi ---------------- */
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

function saveTicketData(data) {
    try {
        fs.writeFileSync(TICKET_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
        console.error('Ticket verileri kaydedilirken hata:', error);
    }
}

function getNextTicketNumber() {
    const data = loadTicketData();
    data.lastTicketNumber = (data.lastTicketNumber || 0) + 1;
    saveTicketData(data);
    return data.lastTicketNumber;
}

// Ticket log kanalı: guild ayarı > data/log.json (zrticketlog)
async function sendTicketLog(guild, embed) {
    try {
        const s = ayarlar.getGuild(guild.id) || {};
        let logId = s.logChannelId;
        if (!logId) {
            const logData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log.json'), 'utf8'));
            logId = logData['zrticketlog'];
        }
        if (!logId) return;
        const ch = guild.channels.cache.get(logId) || await guild.channels.fetch(logId).catch(() => null);
        if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => { });
    } catch (e) {
        console.error('Ticket log hatası:', e);
    }
}

function ticketKategoriId(guild) {
    const s = ayarlar.getGuild(guild.id) || {};
    if (s.kategoriId) return s.kategoriId;
    if (config.ticketCategoryId) return config.ticketCategoryId;

    const aten = [...guild.channels.cache.values()].find(
        c => c.type === ChannelType.GuildCategory && (c.name.includes('ATEN') || c.name.includes('aten'))
    );
    return aten ? aten.id : null;
}

/* ---------------- Panel (Components V2) ---------------- */
function buildPanelPayload(guild) {
    const s = ayarlar.getGuild(guild.id) || {};
    const logo = resolveGorsel(guild.id, 'logo');
    const banner = resolveGorsel(guild.id, 'banner');

    const sunucuAdi = kirp(guild.name, 100);
    const altMetin = kirp(s.altMetin || 'ᴅᴀᴠᴇᴛ ʟɪɴᴋɪ', 80);
    const sunucuButon = kirp(guild.name, 80);

    const icerik =
        `# ${sunucuAdi} | ᴀʀᴀᴍɪᴢᴀ ᴋᴀᴛɪʟ!\n` +
        `🔘 - ꜱɪꜱᴛᴇᴍ: 🟢\n` +
        `🟢 - ᴅᴜʀᴜᴍ: ᴀᴋᴛɪꜰ\n\n` +
        `ᴋᴀᴢᴀɴᴀɴʟᴀʀɪɴ ʏᴀɴɪɴᴅᴀ ᴏʟᴍᴀᴋ ɪꜱᴛɪʏᴏʀꜱᴀɴ ᴀʀᴀᴍɪᴢᴀ ᴋᴀᴛɪʟ.\n` +
        `1. ᴋɪʟʟ ᴘᴏᴠ ᴢᴏʀᴜɴʟᴜᴅᴜʀ\n` +
        `2. ɢᴜɴʟᴜᴋ ᴀᴋᴛɪꜰ ᴏʟᴍᴀᴋ ᴢᴏʀᴜɴʟᴜᴅᴜʀ\n` +
        `3. ᴍɪᴋʀᴏꜰᴏɴ ʙᴀꜱᴍᴀʏᴀ ᴜᴛᴀɴᴀɴʟᴀʀ ʙᴏꜱᴀ ʙᴀꜱᴠᴜʀᴜ ᴀᴛᴍᴀꜱɪɴ`;

    const container = new ContainerBuilder().setAccentColor(0xde4a4a);
    const metin = new TextDisplayBuilder().setContent(icerik);

    if (logo.url) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(metin)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(logo.url)),
        );
    } else {
        container.addTextDisplayComponents(metin);
    }

    // Ana buton
    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('basvuru_button')
                .setLabel('ʙᴀꜱᴠᴜʀᴜ ᴏʟᴜꜱᴛᴜʀ')
                .setEmoji('🫡')
                .setStyle(ButtonStyle.Success),
        ),
    );

    // Büyük banner görseli (butonun hemen altında)
    if (banner.url) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: banner.url } }),
        );
    }

    // Alt satır: sol özel metin + sağ güncel sunucu adı (ikisi de disabled) — en altında
    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('basvuru_alt_metin')
                .setLabel(altMetin)
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
            new ButtonBuilder()
                .setCustomId('basvuru_sunucu_adi')
                .setLabel(sunucuButon)
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
        ),
    );

    return { container, files: gorselDosyalari(logo, banner) };
}

/* ---------------- Başvuru formu (ticket kanalı) ---------------- */
function buildFormPayload(guild, adayId, opts = {}) {
    const logo = resolveGorsel(guild.id, 'logo');
    const banner = resolveGorsel(guild.id, 'banner');

    const aday = `<@${adayId}>`;
    const rolId = yetkiliRolId(guild.id);
    const yetkiliRol = rolId ? `<@&${rolId}>` : 'ʏᴇᴛᴋɪʟɪ';

    const ayicuk = emojiFor(guild, 'kechi_ayicukkkk', '📋');
    const memberEmoji = emojiFor(guild, 'kechi_member', '👤');

    const icerik =
        `${ayicuk} ʙᴀꜱᴠᴜʀᴜ ꜰᴏʀᴍᴜ\n` +
        `${aday} | ${yetkiliRol}\n` +
        `${memberEmoji} ・ ᴀᴅᴀʏ: ${aday}\n` +
        `ᴀꜱᴀɢɪᴅᴀᴋɪ ꜱᴏʀᴜʟᴀʀɪ ᴇᴋꜱɪᴋꜱɪᴢ ʏᴀɴɪᴛʟᴀ. ᴀʟɪᴍ ꜱᴏʀᴜᴍʟᴜꜱᴜ ɪɴᴄᴇʟᴇʏɪᴘ ɢᴇʀɪ ᴅᴏɴᴇᴄᴇᴋ.\n` +
        `ꜱᴏʀᴜʟᴀʀ:\n` +
        `1. ɪꜱɪᴍ & ʏᴀꜱ?\n` +
        `2. ɢᴜɴʟᴜᴋ ᴀᴋᴛɪꜰʟɪᴋ ꜱᴜʀᴇɴ?\n` +
        `3. ᴅᴀʜᴀ ᴏɴᴄᴇ ʜᴀɴɢɪ ᴇᴋɪᴘʟᴇʀᴅᴇ ᴏʏɴᴀᴅɪɴ?\n` +
        `4. ᴋɪʟʟ ᴘᴏᴠ ᴘᴀʏʟᴀꜱ (ʏᴏᴋꜱᴀ ᴅɪʀᴇᴋᴛ ʀᴇᴅ)\n` +
        `5. ʀᴇꜰᴇʀᴀɴꜱɪɴ ᴠᴀʀ ᴍɪ?\n` +
        `6. ᴍɪᴋʀᴏꜰᴏɴᴜɴ ᴠᴀʀ ᴍɪ?`;

    const disabled = opts.disabled === true;
    // Karar verildikten sonra (kabul/red) sadece kabul & red butonları kilitlenir;
    // "kapat & sil" butonu ve işlem menüsü çalışmaya devam eder.
    const karar = opts.karar || null; // 'kabul' | 'red'
    const kararDisabled = disabled || Boolean(karar);
    const container = new ContainerBuilder().setAccentColor(0xde4a4a);
    const metin = new TextDisplayBuilder().setContent(icerik);

    if (logo.url) {
        container.addSectionComponents(
            new SectionBuilder()
                .addTextDisplayComponents(metin)
                .setThumbnailAccessory(new ThumbnailBuilder().setURL(logo.url)),
        );
    } else {
        container.addTextDisplayComponents(metin);
    }

    // Karar butonları
    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('basvuru_kabul')
                .setLabel('ᴋᴀʙᴜʟ ᴇᴛ')
                .setStyle(ButtonStyle.Success)
                .setDisabled(kararDisabled),
            new ButtonBuilder()
                .setCustomId('basvuru_red')
                .setLabel('ʀᴇᴅᴅᴇᴛ')
                .setStyle(ButtonStyle.Danger)
                .setDisabled(kararDisabled),
            new ButtonBuilder()
                .setCustomId('basvuru_kapat')
                .setLabel('ᴋᴀᴘᴀᴛ & ꜱɪʟ')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(disabled),
        ),
    );

    // Mevcut ticket işlem menüsü (sahiplen / beklemeye al / kapat)
    container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId('ticket_close')
                .setPlaceholder('İşlem Seç!')
                .setDisabled(disabled)
                .addOptions([
                    {
                        label: 'Yetkili Sahiplen',
                        value: 'claim_ticket',
                        description: 'Bu ticketı sahiplen ve ilgilen',
                        emoji: '🙋',
                    },
                    {
                        label: 'Yetkili Beklemeye Al',
                        value: 'hold_ticket',
                        description: 'Ticketı bekleme listesine al',
                        emoji: '⏳',
                    },
                    {
                        label: 'Ticket Kapat',
                        value: 'close_ticket',
                        description: 'Ticket kanalını kapatır ve siler',
                        emoji: '🔒',
                    },
                ]),
        ),
    );

    if (banner.url) {
        container.addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: banner.url } }),
        );
    }

    return { container, files: gorselDosyalari(logo, banner) };
}

/* ---------------- Panel mesajını güncelle (guildUpdate) ---------------- */
async function updatePanelGuildName(guild) {
    const s = ayarlar.getGuild(guild.id);
    if (!s?.panelChannelId || !s?.panelMessageId) return;

    try {
        const channel = guild.channels.cache.get(s.panelChannelId)
            || await guild.channels.fetch(s.panelChannelId).catch(() => null);
        if (!channel || !channel.isTextBased()) {
            ayarlar.clearPanel(guild.id);
            return;
        }

        const message = await channel.messages.fetch(s.panelMessageId).catch(() => null);
        if (!message) {
            ayarlar.clearPanel(guild.id);
            return;
        }

        const { container, files } = buildPanelPayload(guild);
        const payload = { components: [container] };
        if (files.length) payload.files = files;
        await message.edit(payload);
        console.log(`[BAŞVURU] Panel sunucu adı güncellendi: ${guild.name}`);
    } catch (e) {
        console.error('[BAŞVURU] Panel güncellenemedi:', e.message);
    }
}

/* ---------------- Ticket oluşturma ---------------- */
async function createTicket(interaction) {
    const guild = interaction.guild;
    const user = interaction.user;

    const categoryId = ticketKategoriId(guild);
    if (!categoryId) {
        return interaction.reply({
            content: '❌ Ayrica (ATEN) ticket kategorisi bulunamadı! `/setup aç` ile kategoriyi oluşturun.',
            ephemeral: true,
        });
    }

    // Kullanıcının zaten açık bir başvuru kanalı var mı?
    const existingTicket = [...guild.channels.cache.values()].find(
        c => c.parentId === categoryId &&
            c.type === ChannelType.GuildText &&
            c.permissionOverwrites.cache.has(user.id)
    );
    if (existingTicket) {
        return interaction.reply({
            content: `❌ Zaten açık bir başvurunuz bulunuyor: ${existingTicket}\nLütfen önce mevcut başvurunuzun sonuçlanmasını bekleyin.`,
            ephemeral: true,
        });
    }

    const ticketNumber = getNextTicketNumber();
    const cleanUsername = user.username.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20) || 'user';
    const channelName = `┇${ticketNumber}┇${cleanUsername}`;

    await interaction.deferReply({ ephemeral: true });

    // Kanalı yalnızca güvenli (herkes + başvuru sahibi) izinlerle oluştur.
    // Alım sorumlusu rolü izni ayrıca ve hataya dayanıklı şekilde eklenir; böylece
    // rol yoksa veya rol hiyerarşisi uygun değilse bile kanalın açılması engellenmez.
    const permissionOverwrites = [
        {
            id: guild.roles.everyone.id,
            deny: [PermissionFlagsBits.ViewChannel],
        },
        {
            id: user.id,
            allow: [
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.ReadMessageHistory,
            ],
        },
    ];

    const ticketChannel = await guild.channels.create({
        name: channelName,
        type: ChannelType.GuildText,
        parent: categoryId,
        permissionOverwrites,
    });

    // Alım sorumlusu rolü ticketı görebilsin. Rol mevcut değilse ya da Discord
    // hiyerarşi/izin nedeniyle reddederse sessizce yut; kanal oluşturmayı engelleme.
    const staffRolId = yetkiliRolId(guild.id);
    if (staffRolId) {
        try {
            await ticketChannel.permissionOverwrites.edit(staffRolId, {
                ViewChannel: true,
                SendMessages: true,
                ReadMessageHistory: true,
                ManageMessages: true,
            });
        } catch (e) {
            console.warn(`[BAŞVURU] Alım sorumlusu rolü izni eklenemedi (${staffRolId}): ${e.message}`);
        }
    }

    // Başvuru formu (Components V2)
    const form = buildFormPayload(guild, user.id);
    await ticketChannel.send({
        components: [form.container],
        flags: MessageFlags.IsComponentsV2,
        files: form.files,
    });

    // Ticket log
    const ticketLogEmbed = new EmbedBuilder()
        .setColor('#de4a4a')
        .setTitle('📩 Yeni Ekip Başvuru Ticketı')
        .setDescription(`${user} adlı kişi bir ekip başvuru ticketı açtı.`)
        .addFields(
            { name: '👤 Kullanıcı', value: `${user} (\`${user.id}\`)`, inline: true },
            { name: '🎫 Ticket No', value: `\`${ticketNumber}\``, inline: true },
            { name: '📂 Kanal', value: `${ticketChannel}`, inline: true },
            { name: '📅 Zaman', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: false },
        )
        .setFooter({ text: config.footer.text })
        .setTimestamp();
    await sendTicketLog(guild, ticketLogEmbed);

    // Kayıt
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

    await interaction.editReply({
        content: `✅ Ticket kanalınız oluşturuldu: ${ticketChannel}`,
    });
}

/* ---------------- Kabul / Red / Kapat butonları ---------------- */
async function handleTicketAction(interaction) {
    const guild = interaction.guild;
    const channel = interaction.channel;
    const action = interaction.customId.replace('basvuru_', '');

    const data = loadTicketData();
    const record = data.tickets?.[channel.id];
    const isTicketOwner = record?.ownerId === interaction.user.id;

    if (action === 'kapat') {
        if (!isStaff(interaction) && !isTicketOwner) {
            return interaction.reply({ content: '❌ Bu ticketı sadece sahibi veya yetkililer kapatabilir!', ephemeral: true });
        }
    } else if (!isStaff(interaction)) {
        return interaction.reply({ content: '❌ Bu işlemi sadece yetkililer yapabilir!', ephemeral: true });
    }

    if (action !== 'kapat' && record && ['kabul', 'red'].includes(record.status)) {
        const durum = record.status === 'kabul' ? 'kabul edilmiş' : 'reddedilmiş';
        return interaction.reply({ content: `⚠️ Bu başvuru zaten ${durum}.`, ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    /* ---- KAPAT & SİL ---- */
    if (action === 'kapat') {
        if (record) {
            delete data.tickets[channel.id];
            saveTicketData(data);
        }

        const closeLogEmbed = new EmbedBuilder()
            .setColor('#e74c3c')
            .setTitle('🔒 Ticket Kapatıldı')
            .setDescription(`Ticket \`#${record?.number ?? '?'}\` kapatıldı ve silinecek.`)
            .addFields(
                { name: '👤 Kapatan', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true },
            )
            .setFooter({ text: config.footer.text })
            .setTimestamp();
        await sendTicketLog(guild, closeLogEmbed);

        await interaction.editReply('🔒 Ticket kapatılıyor...');
        setTimeout(async () => {
            try {
                await channel.delete();
            } catch (error) {
                console.error('Kanal silinirken hata:', error);
            }
        }, 2000);
        return;
    }

    /* ---- KABUL / RED ---- */
    const kabul = action === 'kabul';
    if (record) {
        record.status = kabul ? 'kabul' : 'red';
        record.decidedBy = interaction.user.id;
        record.decidedAt = new Date().toISOString();
        saveTicketData(data);
    }

    const sonucEmbed = new EmbedBuilder()
        .setColor(kabul ? '#2ecc71' : '#e74c3c')
        .setTitle(kabul ? '✅ Başvuru Kabul Edildi' : '❌ Başvuru Reddedildi')
        .setDescription(
            `${kabul ? '✅' : '❌'} **Sonuç:** ${kabul ? 'KABUL' : 'RED'}\n` +
            `👤 **Karar Veren:** ${interaction.user}\n` +
            `📅 **Zaman:** <t:${Math.floor(Date.now() / 1000)}:F>`,
        )
        .setFooter({ text: config.footer.text })
        .setTimestamp();

    await sendTicketLog(
        guild,
        new EmbedBuilder()
            .setColor(kabul ? '#2ecc71' : '#e74c3c')
            .setTitle(kabul ? '✅ Başvuru Kabul Edildi' : '❌ Başvuru Reddedildi')
            .setDescription(`Ticket \`#${record?.number ?? '?'}\` ${kabul ? 'kabul edildi' : 'reddedildi'}.`)
            .addFields(
                { name: '👤 Yetkili', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true },
            )
            .setFooter({ text: config.footer.text })
            .setTimestamp(),
    );

    // Kanal adına sonuç işareti
    const prefix = kabul ? '✅' : '❌';
    if (!channel.name.startsWith(prefix)) {
        const temizAd = channel.name.replace(/^[^\w]+/, '');
        await channel.setName(`${prefix}┇${temizAd}`).catch(() => { });
    }

    // Formu güncelle: kabul/red kilitlenir, "kapat & sil" ve işlem menüsü açık kalır
    try {
        const form = buildFormPayload(guild, record?.ownerId || interaction.user.id, {
            karar: kabul ? 'kabul' : 'red',
        });
        const payload = { components: [form.container] };
        if (form.files.length) payload.files = form.files;
        await interaction.message.edit(payload);
    } catch (e) {
        console.error('[BAŞVURU] Form butonları kilitlenemedi:', e.message);
    }

    await interaction.editReply({ embeds: [sonucEmbed] });
}

/* ---------------- Komut ---------------- */
module.exports = {
    data: new SlashCommandBuilder()
        .setName('başvuru')
        .setDescription('Ekip başvuru panelini gönderir ve ticket sistemini ayarlar')
        .addChannelOption(option =>
            option.setName('kanal')
                .setDescription('Panelin gönderileceği kanal')
                .setRequired(true)
                .addChannelTypes(ChannelType.GuildText),
        )
        .addStringOption(option =>
            option.setName('alt_metin')
                .setDescription('Panelde sol alttaki disabled butonun metni (örn. davet linki)')
                .setMaxLength(80)
                .setRequired(false),
        )
        .addStringOption(option =>
            option.setName('logo')
                .setDescription('Küçük logo (thumbnail) URL veya data/dosya.png')
                .setMaxLength(512)
                .setRequired(false),
        )
        .addStringOption(option =>
            option.setName('banner')
                .setDescription('Büyük banner görseli URL veya data/dosya.png')
                .setMaxLength(512)
                .setRequired(false),
        )
        .addRoleOption(option =>
            option.setName('yetkili_rol')
                .setDescription('Alım sorumlusu / yetkili rolü (ticket formunda gösterilir)')
                .setRequired(false),
        )
        .addChannelOption(option =>
            option.setName('kategori')
                .setDescription('Ticket kanallarının açılacağı kategori')
                .addChannelTypes(ChannelType.GuildCategory)
                .setRequired(false),
        )
        .addChannelOption(option =>
            option.setName('log_kanal')
                .setDescription('Ticket log kanalı (boş: data/log.json > zrticketlog)')
                .addChannelTypes(ChannelType.GuildText)
                .setRequired(false),
        ),

    async execute(interaction) {
        try {
            if (!isOwner(interaction)) {
                return interaction.reply({
                    content: '❌ Bu komutu sadece bot sahibi kullanabilir!',
                    ephemeral: true,
                });
            }

            const targetChannel = interaction.options.getChannel('kanal');
            if (targetChannel.type !== ChannelType.GuildText) {
                return interaction.reply({ content: '❌ Sadece metin kanalları seçilebilir!', ephemeral: true });
            }

            const altMetin = interaction.options.getString('alt_metin');
            const logo = interaction.options.getString('logo');
            const banner = interaction.options.getString('banner');
            const yetkiliRol = interaction.options.getRole('yetkili_rol');
            const kategori = interaction.options.getChannel('kategori');
            const logKanal = interaction.options.getChannel('log_kanal');

            // Görsel doğrulama
            if (logo && !gecerliGorselDegeri(logo)) {
                return interaction.reply({
                    content: '❌ `logo` geçersiz! Bir `https://...` URL veya mevcut `data/dosya.png` yolu girin.',
                    ephemeral: true,
                });
            }
            if (banner && !gecerliGorselDegeri(banner)) {
                return interaction.reply({
                    content: '❌ `banner` geçersiz! Bir `https://...` URL veya mevcut `data/dosya.png` yolu girin.',
                    ephemeral: true,
                });
            }

            await interaction.deferReply({ ephemeral: true });

            // Sunucuya özel ayarları kaydet
            const patch = {};
            if (altMetin) patch.altMetin = altMetin;
            if (logo) patch.logo = logo;
            if (banner) patch.banner = banner;
            if (yetkiliRol) patch.yetkiliRoleId = yetkiliRol.id;
            if (kategori) patch.kategoriId = kategori.id;
            if (logKanal) patch.logChannelId = logKanal.id;
            if (Object.keys(patch).length) ayarlar.setGuild(interaction.guildId, patch);

            // Eski paneli temizle (varsa)
            const onceki = ayarlar.getGuild(interaction.guildId);
            if (onceki?.panelChannelId && onceki?.panelMessageId) {
                try {
                    const eskiKanal = interaction.guild.channels.cache.get(onceki.panelChannelId)
                        || await interaction.guild.channels.fetch(onceki.panelChannelId).catch(() => null);
                    const eskiMesaj = await eskiKanal?.messages?.fetch(onceki.panelMessageId).catch(() => null);
                    if (eskiMesaj) await eskiMesaj.delete().catch(() => { });
                } catch { /* yoksay */ }
            }

            const { container, files } = buildPanelPayload(interaction.guild);
            const payload = {
                components: [container],
                flags: MessageFlags.IsComponentsV2,
                fetchReply: true,
            };
            if (files.length) payload.files = files;

            const panelMessage = await targetChannel.send(payload);
            ayarlar.setGuild(interaction.guildId, {
                panelChannelId: targetChannel.id,
                panelMessageId: panelMessage.id,
            });

            await interaction.editReply(
                `✅ Başvuru paneli ${targetChannel} kanalına gönderildi.\n` +
                `• Yetkili rol: ${yetkiliRol ? yetkiliRol : 'ayarlanmadı'}\n` +
                `• Logo: ${logo ? 'özel' : 'varsayılan'}\n` +
                `• Banner: ${banner ? 'özel' : 'varsayılan'}`,
            );
        } catch (error) {
            console.error('Başvuru komutu hatası:', error);
            if (!interaction.replied && !interaction.deferred) {
                interaction.reply({ content: '❌ Bir hata oluştu!', ephemeral: true }).catch(() => { });
            } else {
                interaction.editReply({ content: '❌ Bir hata oluştu!' }).catch(() => { });
            }
        }
    },

    /* ---------------- Buton handler ---------------- */
    async handleButton(interaction) {
        try {
            if (interaction.customId === 'basvuru_button') {
                return await createTicket(interaction);
            }
            if (['basvuru_kabul', 'basvuru_red', 'basvuru_kapat'].includes(interaction.customId)) {
                return await handleTicketAction(interaction);
            }
        } catch (error) {
            console.error('Başvuru buton handler hatası:', error);
            if (!interaction.replied && !interaction.deferred) {
                interaction.reply({ content: '❌ İşlem sırasında bir hata oluştu!', ephemeral: true }).catch(() => { });
            }
        }
    },

    /* ---------------- Select menu handler (sahiplen / beklemeye al / kapat) ---------------- */
    async handleSelectMenu(interaction) {
        try {
            if (interaction.customId !== 'ticket_close') return;

            const channel = interaction.channel;
            const guild = interaction.guild;
            const isStaffMember = isStaff(interaction);
            const action = interaction.values[0];

            // Karar verilmiş başvuruda sahiplen / beklemeye al yapılamaz; kapatma serbest kalır.
            if (action !== 'close_ticket') {
                const mevcutKayit = loadTicketData().tickets?.[channel.id];
                if (mevcutKayit && ['kabul', 'red'].includes(mevcutKayit.status)) {
                    const durum = mevcutKayit.status === 'kabul' ? 'kabul edilmiş' : 'reddedilmiş';
                    return interaction.reply({
                        content: `⚠️ Bu başvuru zaten ${durum}. Sadece kapatıp silebilirsin.`,
                        ephemeral: true,
                    });
                }
            }

            /* ---- YETKİLİ SAHİPLEN ---- */
            if (action === 'claim_ticket') {
                if (!isStaffMember) {
                    return interaction.reply({ content: '❌ Bu işlemi sadece yetkililer yapabilir!', ephemeral: true });
                }

                const ticketsData = loadTicketData();
                const record = ticketsData.tickets?.[channel.id];

                if (record?.claimedBy && record.claimedBy !== interaction.user.id) {
                    return interaction.reply({
                        content: `⚠️ Bu ticket zaten <@${record.claimedBy}> tarafından sahiplenilmiş!`,
                        ephemeral: true,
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
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true },
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, claimLogEmbed);

                if (!channel.name.startsWith('✅')) {
                    await channel.setName(`✅┇${channel.name.replace(/^[^a-zA-Z0-9]+/, '')}`).catch(() => { });
                }

                const claimEmbed = new EmbedBuilder()
                    .setColor('#1abc9c')
                    .setTitle('🙋 Ticket Sahiplenildi')
                    .setDescription(
                        `👤 **Sahiplenen Yetkili:** ${interaction.user}\n` +
                        `📅 **Sahiplenme Zamanı:** <t:${Math.floor(Date.now() / 1000)}:F>\n\n` +
                        `_Bu ticket artık ${interaction.user} tarafından yönetilecek._`,
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();

                return interaction.reply({ embeds: [claimEmbed] });
            }

            /* ---- BEKLEMEYE AL ---- */
            if (action === 'hold_ticket') {
                if (!isStaffMember) {
                    return interaction.reply({ content: '❌ Bu işlemi sadece yetkililer yapabilir!', ephemeral: true });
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
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true },
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, holdLogEmbed);

                if (!channel.name.startsWith('⏳')) {
                    await channel.setName(`⏳┇${channel.name.replace(/^[^a-zA-Z0-9]+/, '')}`).catch(() => { });
                }

                const holdEmbed = new EmbedBuilder()
                    .setColor('#f1c40f')
                    .setTitle('⏳ Ticket Beklemeye Alındı')
                    .setDescription(
                        `👮 **Alan Yetkili:** ${interaction.user}\n` +
                        `📅 **Zaman:** <t:${Math.floor(Date.now() / 1000)}:F>\n\n` +
                        `_Başvuru inceleniyor. Sonuç belli olduğunda buradan bildirilecek._`,
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();

                const beklemedeCat = [...guild.channels.cache.values()].find(
                    c => c.type === ChannelType.GuildCategory && c.name === '</ BEKLEMEDE />'
                );
                if (beklemedeCat) {
                    await channel.setParent(beklemedeCat.id).catch(() => { });
                }

                return interaction.reply({ embeds: [holdEmbed] });
            }

            /* ---- TICKET KAPAT ---- */
            if (action === 'close_ticket') {
                const ticketsData = loadTicketData();
                const record = ticketsData.tickets?.[channel.id];
                const isTicketOwner = record?.ownerId === interaction.user.id;

                if (!isStaffMember && !isTicketOwner) {
                    return interaction.reply({ content: '❌ Bu ticketı sadece sahibi veya yetkililer kapatabilir!', ephemeral: true });
                }

                await interaction.reply({ content: `🔒 Ticket ${interaction.user} tarafından kapatılıyor...` });

                if (record) {
                    delete ticketsData.tickets[channel.id];
                    saveTicketData(ticketsData);
                }

                const closeLogEmbed = new EmbedBuilder()
                    .setColor('#e74c3c')
                    .setTitle('🔒 Ticket Kapatıldı')
                    .setDescription(`Ticket \`#${record?.number}\` kapatıldı ve silinecek.`)
                    .addFields(
                        { name: '👤 Kapatan', value: `${interaction.user} (\`${interaction.user.id}\`)`, inline: true },
                        { name: '🎫 Ticket No', value: record?.number ? `\`${record.number}\`` : 'Bilinmiyor', inline: true },
                    )
                    .setFooter({ text: config.footer.text })
                    .setTimestamp();
                await sendTicketLog(guild, closeLogEmbed);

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
            if (!interaction.replied && !interaction.deferred) {
                interaction.reply({ content: '❌ Ticket işlemi sırasında bir hata oluştu!', ephemeral: true }).catch(() => { });
            }
        }
    },

    // guildUpdate event'i için
    updatePanelGuildName,

    // Test / doğrulama için
    buildPanelPayload,
    buildFormPayload,
    loadTicketData,
    saveTicketData,
};
