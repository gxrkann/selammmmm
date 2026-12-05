// utils/basvuru-ayarlari.js
// Başvuru / ticket sisteminin sunucuya özel (guild bazlı) ayarlarını saklar.
// Kalıcı dosya: data/basvuru-ayarlari.json
//
// Örnek kayıt:
// {
//   "guilds": {
//     "SUNUCU_ID": {
//       "panelChannelId": "...",
//       "panelMessageId": "...",
//       "altMetin": "discord.gg/...",
//       "yetkiliRoleId": "...",
//       "kategoriId": "...",
//       "logChannelId": "...",
//       "logo": "https://... veya data/dosya.png",
//       "banner": "https://... veya data/dosya.png",
//       "updatedAt": "2026-..."
//     }
//   }
// }
const fs = require('fs');
const path = require('path');

const AYAR_FILE = path.join(__dirname, '../data/basvuru-ayarlari.json');

function bosVeri() {
    return { guilds: {} };
}

function load() {
    try {
        if (!fs.existsSync(AYAR_FILE)) return bosVeri();
        const parsed = JSON.parse(fs.readFileSync(AYAR_FILE, 'utf8'));
        if (!parsed || typeof parsed !== 'object') return bosVeri();
        if (!parsed.guilds || typeof parsed.guilds !== 'object') parsed.guilds = {};
        return parsed;
    } catch (e) {
        console.error('[BAŞVURU] Ayarlar okunamadı:', e.message);
        return bosVeri();
    }
}

function save(data) {
    try {
        fs.writeFileSync(AYAR_FILE, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (e) {
        console.error('[BAŞVURU] Ayarlar kaydedilemedi:', e.message);
        return false;
    }
}

function getGuild(guildId) {
    if (!guildId) return null;
    return load().guilds[guildId] || null;
}

// Verilen alanları mevcut kayıtla birleştirir (patch).
function setGuild(guildId, patch = {}) {
    if (!guildId) return null;
    const data = load();
    data.guilds[guildId] = {
        ...(data.guilds[guildId] || {}),
        ...patch,
        updatedAt: new Date().toISOString(),
    };
    save(data);
    return data.guilds[guildId];
}

// Panel mesaj bağlantısını temizler (mesaj/kanal silinmişse).
function clearPanel(guildId) {
    if (!guildId) return;
    const data = load();
    if (!data.guilds[guildId]) return;
    data.guilds[guildId].panelChannelId = null;
    data.guilds[guildId].panelMessageId = null;
    data.guilds[guildId].updatedAt = new Date().toISOString();
    save(data);
}

module.exports = {
    AYAR_FILE,
    load,
    save,
    getGuild,
    setGuild,
    clearPanel,
};
