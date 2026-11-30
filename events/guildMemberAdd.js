const {
  Events,
  AttachmentBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  MediaGalleryBuilder,
  MessageFlags
} = require('discord.js');

const { createCanvas, loadImage, CanvasRenderingContext2D } = require('canvas');
const fs = require('fs');
const path = require('path');

const cfg = require('../config.json');

const THREE_MONTHS_MS = 90 * 24 * 60 * 60 * 1000;

/* 👉 YENİ: sayı -> emoji haritası */
const DIGIT_EMOJIS = {
  '0': '🔹',
  '1': '🔹',
  '2': '🔹',
  '3': '🔹',
  '4': '🔹',
  '5': '🔹',
  '6': '🔹',
  '7': '🔹',
  '8': '🔹',
  '9': '🔹'
};
const numToEmoji = (n) => String(n).split('').map(d => DIGIT_EMOJIS[d] ?? d).join(' ');

/* küçük yardımcı */
const trDate = (d = new Date()) =>
  new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);

/* ---------------- yardımcılar: uyku & presence zorlama ---------------- */
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/* presence'ı birden çok yerden okumayı deneyen yardımcı */
function getPresence(member) {
  if (member?.presence) return member.presence;
  const viaGuild = member?.guild?.presences?.resolve?.(member.id);
  if (viaGuild) return viaGuild;
  return null;
}

async function ensurePresenceStrong(member) {
  const tries = 10;
  let delay = 350;

  for (let i = 0; i < tries; i++) {
    try {
      await member.fetch(true).catch(() => { });
      await member.guild.members.fetch({ user: member.id, withPresences: true }).catch(() => { });
      await member.guild.members.fetch({ withPresences: true }).catch(() => { });
      const p = getPresence(member);
      if (p?.status || p?.clientStatus) return p;
    } catch (_) { }
    await sleep(delay);
    delay = Math.min(delay + 250, 1500);
  }
  return getPresence(member);
}

/* --------- Cihaz ve durum yardımcıları --------- */
function pickPresenceStatus(member) {
  const p = getPresence(member);
  if (!p) return { icon: '⚫', text: 'Çevrimdışı' };
  if (p.clientStatus && p.status === 'offline') {
    return { icon: '🟢', text: 'Çevrimiçi' };
  }
  switch (p.status) {
    case 'online': return { icon: '🟢', text: 'Çevrimiçi' };
    case 'idle': return { icon: '🌙', text: 'Boşta' };
    case 'dnd': return { icon: '🔴', text: 'Rahatsız Etme' };
    default: return { icon: '⚫', text: 'Çevrimdışı' };
  }
}

function pickActiveDevice(member) {
  const cs = getPresence(member)?.clientStatus || {};
  if (cs.desktop) return { icon: '💻', text: 'Bilgisayar / Uygulama' };
  if (cs.mobile) return { icon: '📱', text: 'Mobil / Uygulama' };
  if (cs.web) return { icon: '🌐', text: 'İnternet / Site' };
  return { icon: '❓', text: 'Bilinmiyor' };
}

function buildSecurityMessage(member) {
  const { icon: statIcon, text: statText } = pickPresenceStatus(member);
  const dev = pickActiveDevice(member);
  return (
    `🔹 **Kullanıcı:** <@${member.id}>
  🔹 **Hesap durumu:** (${statIcon}) ${statText}
  🔹 **Giriş yaptığı cihaz:** \`(${dev.icon}) ${dev.text}\``
  );
}

/* --------------- Güvenlik kartı --------------- */

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function makeSecurityCard({ avatarURL, dateText, isTrusted }) {
  const W = 500, H = 100;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 0, 0, W, H, 30);
  ctx.fill();

  ctx.fillStyle = '#23272a';
  roundedRect(ctx, 6, 6, W - 12, H - 12, 24);
  ctx.fill();

  ctx.fillStyle = '#191b1d';
  roundedRect(ctx, 16, 16, W - 32, H - 32, 20);
  ctx.fill();

  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(dateText, 30, H / 2);

  const avSize = 56;
  const avCX = W / 2;
  const avCY = H / 2;

  const avatar = await loadImage(avatarURL);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCX, avCY, avSize / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(avatar, avCX - avSize / 2, avCY - avSize / 2, avSize, avSize);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avCX, avCY, avSize / 2 + 3, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const icCX = W - 60, icCY = H / 2;
  const ring = isTrusted ? '#2BFF63' : '#FF9F1A';
  const innerCol = isTrusted ? '#0F1712' : '#2B1C10';

  ctx.beginPath();
  ctx.arc(icCX, icCY, 20, 0, Math.PI * 2);
  ctx.fillStyle = innerCol;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = ring;
  ctx.shadowColor = ring;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = ring;

  if (isTrusted) {
    ctx.beginPath();
    ctx.moveTo(icCX - 8, icCY);
    ctx.lineTo(icCX - 2, icCY + 7);
    ctx.lineTo(icCX + 9, icCY - 6);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(icCX, icCY - 10);
    ctx.lineTo(icCX, icCY + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(icCX, icCY + 10, 2, 0, Math.PI * 2);
    ctx.fillStyle = ring;
    ctx.fill();
  }

  return canvas.toBuffer('image/png');
}

/* --------------- Hoşgeldin banner (resimdeki gibi) --------------- */
async function buildWelcomeBanner(member) {
  const W = 800, H = 380;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // beyaz çerçeve
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 8, 8, W - 16, H - 16, 28);
  ctx.fill();

  // siyah iç alan
  ctx.fillStyle = '#000000';
  roundedRect(ctx, 20, 20, W - 40, H - 40, 20);
  ctx.fill();

  // Giren kişinin profil fotoğrafı (dairesel)
  const avatarURL = member.user.displayAvatarURL({ forceStatic: true, extension: 'png', size: 256 });
  const avSize = 150;
  const avCX = W / 2, avCY = 140;
  const avatar = await loadImage(avatarURL);
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCX, avCY, avSize / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(avatar, avCX - avSize / 2, avCY - avSize / 2, avSize, avSize);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avCX, avCY, avSize / 2 + 4, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.fillText('Hoşgeldin !!', W / 2, 262);
  ctx.fillStyle = '#cfd7dd';
  ctx.font = '22px sans-serif';
  ctx.fillText('sunucumuza hoşgeldin , iyi eğlenceler', W / 2, 312);

  return canvas.toBuffer('image/png');
}

// Canvas API'ye yuvarlatılmış rect desteği ekleme
CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
  this.beginPath();
  this.moveTo(x + r, y);
  this.arcTo(x + w, y, x + w, y + h, r);
  this.arcTo(x + w, y + h, x, y + h, r);
  this.arcTo(x, y + h, x, y, r);
  this.arcTo(x, y, x + w, y, r);
  this.closePath();
  return this;
};

/* ------------------------------ Event ------------------------------ */
module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    // Oto-rol: giriş yapan üyeye ayarlı rolü ver (DM/log'dan bağımsız, ilk iş)
    try {
      await require('../utils/otorol').giveRole(member);
    } catch (err) {
      console.error('🔹 Oto-rol verilemedi:', err.message);
    }

    try {
      await ensurePresenceStrong(member);

      const createdAt = member.user.createdAt;
      const isTrusted = (Date.now() - createdAt.getTime()) >= THREE_MONTHS_MS;

      const statusText = isTrusted ? 'Güvenli ✓' : 'İnceleme Gerekli ⚠️';
      const displayName = member.user.globalName || member.user.username;
      const acilisTarihi = createdAt.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });

      // Resimdeki gibi banner üret (giren kişinin profil fotoğrafıyla)
      const bannerBuffer = await buildWelcomeBanner(member);
      const bannerAttachment = new AttachmentBuilder(bannerBuffer, { name: 'welcome.png' });

      // Başlık emojisi: sunucuda "giris" adlı özel emoji varsa onu kullan, yoksa 🔙
      const girisEmojiObj = member.guild.emojis.cache.find(e => /giri[sş]/i.test(e.name));
      const girisEmoji = girisEmojiObj
        ? `<${girisEmojiObj.animated ? 'a' : ''}:${girisEmojiObj.name}:${girisEmojiObj.id}>`
        : '🔙';

      // DM gönderimi — Components V2 Container (klasik embed yok), başarısız olsa da devam et
      try {
        const dmContainer = new ContainerBuilder()
          .setAccentColor(0x2ecc71)
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(`## ${girisEmoji} ${member.guild.name} - Hoş Geldiniz!`),
          )
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
              `Merhabalar, sunucuya hoş geldin! Sana oto-rol verdim, iyi eğlenceler dilerim.\n\n` +
              `🔹 **Kullanıcı:** ${member} - _${displayName}_\n` +
              `🔹 **Discord ID:** ${member.id}\n` +
              `🔹 **Hesap Açılış Tarihi:** ${acilisTarihi}\n` +
              `🔹 **Hesap Güvenliği:** ${statusText}`,
            ),
          )
          .addMediaGalleryComponents(
            new MediaGalleryBuilder().addItems({ media: { url: 'attachment://welcome.png' } }),
          );

        await member.user.send({
          components: [dmContainer],
          files: [bannerAttachment],
          flags: MessageFlags.IsComponentsV2,
        });
      } catch (_) { }

      const avatarURL = member.user.displayAvatarURL({ forceStatic: true, extension: 'png', size: 256 });
      const dateTR = createdAt.toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
      const secPng = await makeSecurityCard({ avatarURL, dateText: dateTR, isTrusted });
      const secAttachment = new AttachmentBuilder(secPng, { name: 'security.png' });

      // log.json'dan kanal ID'leri
      const logData = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/log.json'), 'utf8'));
      const secLogId = logData['zrmember-log'];
      const logCh = secLogId
        ? (member.guild.channels.cache.get(secLogId) ||
          await member.guild.channels.fetch(secLogId).catch(() => null))
        : null;

      if (logCh?.isTextBased()) {
        await logCh.send({ files: [secAttachment], content: buildSecurityMessage(member) }).catch(() => { });
      }

      const joinLogId = logData['zrgiris-log'];
      if (joinLogId) {
        const joinCh =
          member.guild.channels.cache.get(joinLogId) ||
          await member.guild.channels.fetch(joinLogId).catch(() => null);

        if (joinCh?.isTextBased()) {
          const countEmoji = numToEmoji(member.guild.memberCount);
          const desc =
            `> 🔹 <@${member.id}> kişisi <t:${Math.floor(member.user.createdTimestamp / 1000)}:R> açılmış hesabıyla ` +
            `<t:${Math.floor(Date.now() / 1000)}:R> sunucuya giriş yaptı! ` +
            `Sunucumuz artık ${countEmoji} kişi!`;

          const joinEmbed = new EmbedBuilder()
            .setColor('#046404')
            .setAuthor({ name: `${member.user.username}`, iconURL: member.displayAvatarURL({ size: 256 }) })
            .setDescription(desc)
            .addFields(
              { name: '🔹 Kullanıcı ID', value: `\`\`\`fix\n${member.id}\n\`\`\`` },
              { name: '🔹 Sunucuya Giriş Tarihi', value: `\`\`\`fix\n${trDate()}\n\`\`\`` }
            )
            .setThumbnail(member.displayAvatarURL({ size: 256 }))
            .setFooter({ text: "Gxrkan | Log Sistemi." });

          await joinCh.send({ embeds: [joinEmbed] }).catch(() => { });
        }
      }

      // Karşılama kartı (/hosgeldin ile seçilen kanal)
      const girisKanalId = logData['hosgeldin-kanal'];
      const girisCh = girisKanalId
        ? (member.guild.channels.cache.get(girisKanalId) || await member.guild.channels.fetch(girisKanalId).catch(() => null))
        : null;

      if (girisCh?.isTextBased()) {
        try {
          const { buildGirisKarti } = require('../utils/girisKarti');

          const st = getPresence(member)?.status;
          const dotColor = st === 'online' ? '#3BA55D'
            : st === 'idle' ? '#FAA81A'
              : st === 'dnd' ? '#ED4245'
                : '#747F8D';
          const dateTR = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });

          const kartBuffer = await buildGirisKarti({
            avatarURL: member.user.displayAvatarURL({ forceStatic: true, extension: 'png', size: 256 }),
            displayName: member.displayName || member.user.globalName || member.user.username,
            username: member.user.username,
            dateText: dateTR,
            serverName: member.guild.name,
            brandText: cfg.footer.text,
            statusText: `${cfg.footer.text} Hoşgeldiniz`,
            dotColor,
          });
          const kartEk = new AttachmentBuilder(kartBuffer, { name: 'welcome.png' });

          // Kurallar kanalı: Discord'un kural kanalı → isimle ara → hoşgeldin kanalı
          const kurallarCh =
            member.guild.rulesChannel ||
            member.guild.channels.cache.find(c => /^(kurallar|kural|rules)$/i.test(c.name));
          const girisUrl = `https://discord.com/channels/${member.guild.id}/${girisCh.id}`;
          const kurallarUrl = `https://discord.com/channels/${member.guild.id}/${(kurallarCh || girisCh).id}`;

          // Etiketler tek satıra sığacak şekilde kısaltılır (V2 ActionRow taşarsa alt satıra kayar)
          const shortUser = member.user.username.length > 4
            ? member.user.username.slice(0, 4) + '…'
            : member.user.username;
          const now = new Date();
          const dateShort = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}`;

          // ---- Components V2: tek Container içinde başlık, kullanıcı, görsel ve butonlar ----
          const container = new ContainerBuilder()
            .setAccentColor(0x2ecc71)
            .addSectionComponents(
              new SectionBuilder()
                .addTextDisplayComponents(
                  new TextDisplayBuilder().setContent(`## ${girisEmoji} ${member.guild.name} - Giriş`),
                )
                .setButtonAccessory(
                  new ButtonBuilder()
                    .setStyle(ButtonStyle.Link)
                    .setLabel(`${member.guild.name} - Giriş`.slice(0, 80))
                    .setURL(girisUrl),
                ),
            )
            .addTextDisplayComponents(
              new TextDisplayBuilder().setContent(`${member}\n\`ID: ${member.id}\``),
            )
            .addMediaGalleryComponents(
              new MediaGalleryBuilder().addItems({ media: { url: 'attachment://welcome.png' } }),
            )
            .addActionRowComponents(
              new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('hg_kullanici').setEmoji('🌐').setLabel(`@${shortUser}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
                new ButtonBuilder().setCustomId('hg_tarih').setEmoji('📅').setLabel(dateShort).setStyle(ButtonStyle.Secondary).setDisabled(true),
                new ButtonBuilder().setCustomId('hg_guvenli').setEmoji(isTrusted ? '🟢' : '🟡').setLabel(isTrusted ? 'Güvenli' : 'Riskli').setStyle(ButtonStyle.Secondary).setDisabled(true),
                new ButtonBuilder().setCustomId('hg_sayi').setEmoji('⚡').setLabel(`Seninle ${member.guild.memberCount}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
              ),
            )
            .addActionRowComponents(
              new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                  .setStyle(ButtonStyle.Link)
                  .setEmoji('🔗')
                  .setLabel('Kurallar')
                  .setURL(kurallarUrl),
              ),
            );

          await girisCh.send({
            components: [container],
            files: [kartEk],
            flags: MessageFlags.IsComponentsV2,
          }).catch(console.error);
        } catch (kartErr) {
          console.error('🔹 Hoşgeldin kartı gönderilemedi:', kartErr.message);
        }
      }

    } catch (err) {
      console.error(`🔹 ${member.user.tag} DM/log gönderilemedi:`, err);
    }
  }
};
