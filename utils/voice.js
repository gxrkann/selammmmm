// utils/voice.js — Ses kanalı AFK bekleme + kalıcı otomatik yeniden bağlanma
//
// Kalıcı kayıt (data/voice.json):
// {
//   "active": true, "channelId": "...", "guildId": "...", "startedAt": "...",   // eski format (uyumluluk)
//   "guilds": {
//     "SUNUCU_ID": { "active": true, "channelId": "...", "startedAt": "..." }
//   }
// }
const { joinVoiceChannel, getVoiceConnection, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const fs = require('fs');
const path = require('path');

const VOICE_DATA_FILE = path.join(__dirname, '../data/voice.json');
const MAX_RECONNECT_ATTEMPTS = 30;
const RECONNECT_DELAY = 5000;        // 5 saniye (kopma / yeniden deneme)
const FORCE_RECONNECT_DELAY = 1500;  // 1.5 saniye (atılma / taşınma)

let reconnectAttempts = 0;              // eski tek-kayıt uyumluluğu
const guildAttempts = new Map();        // guildId -> deneme sayısı
const forceTimers = new Map();          // guildId -> bekleyen zorla bağlanma timer'ı
const attachedGuilds = new Set();
const attachedConnections = new WeakSet();

/* ---------------- Veri ---------------- */
function bosVeri() {
    return { active: false, guilds: {} };
}

function loadVoiceData() {
    try {
        if (!fs.existsSync(VOICE_DATA_FILE)) return bosVeri();
        const parsed = JSON.parse(fs.readFileSync(VOICE_DATA_FILE, 'utf8'));
        if (!parsed || typeof parsed !== 'object') return bosVeri();
        if (!parsed.guilds || typeof parsed.guilds !== 'object') parsed.guilds = {};
        return parsed;
    } catch (e) {
        console.error('[SES] Veri okunamadı:', e.message);
        return bosVeri();
    }
}

function saveVoiceData(data) {
    try {
        fs.writeFileSync(VOICE_DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error('[SES] Veri yazılamadı:', e.message);
    }
}

// Belirli sunucunun kalıcı ses kaydı (eski top-level formatla uyumlu).
function getGuildVoice(guildId) {
    if (!guildId) return null;
    const data = loadVoiceData();
    if (data.guilds && data.guilds[guildId]) return data.guilds[guildId];
    if (data.active && data.guildId === guildId && data.channelId) {
        return { active: true, channelId: data.channelId, startedAt: data.startedAt };
    }
    return null;
}

// Aktif tüm kalıcı kayıtlar: [{ guildId, channelId }]
function getActiveRecords() {
    const data = loadVoiceData();
    const kayitlar = [];
    for (const [guildId, rec] of Object.entries(data.guilds || {})) {
        if (rec && rec.active && rec.channelId) kayitlar.push({ guildId, channelId: rec.channelId });
    }
    if (data.active && data.guildId && data.channelId && !kayitlar.some(k => k.guildId === data.guildId)) {
        kayitlar.push({ guildId: data.guildId, channelId: data.channelId });
    }
    return kayitlar;
}

function setVoiceActive(channelId, guildId) {
    const data = loadVoiceData();
    if (!data.guilds) data.guilds = {};
    const startedAt = new Date().toISOString();
    if (guildId) data.guilds[guildId] = { active: true, channelId, startedAt };
    // Eski format alanlarını da güncelle (uyumluluk)
    data.active = true;
    data.channelId = channelId;
    if (guildId) data.guildId = guildId;
    data.startedAt = startedAt;
    saveVoiceData(data);
    if (guildId) guildAttempts.set(guildId, 0);
    reconnectAttempts = 0;
    return { active: true, channelId, startedAt };
}

// guildId verilirse yalnız o sunucuyu, verilmezse tüm kayıtları pasife alır.
function setVoiceInactive(guildId) {
    const data = loadVoiceData();
    if (!data.guilds) data.guilds = {};
    const now = new Date().toISOString();

    if (guildId) {
        if (data.guilds[guildId]) {
            data.guilds[guildId].active = false;
            data.guilds[guildId].endedAt = now;
        }
        if (data.guildId === guildId) {
            data.active = false;
            delete data.channelId;
        }
        guildAttempts.delete(guildId);
        const timer = forceTimers.get(guildId);
        if (timer) { clearTimeout(timer); forceTimers.delete(guildId); }
    } else {
        for (const id of Object.keys(data.guilds)) {
            data.guilds[id].active = false;
            data.guilds[id].endedAt = now;
        }
        data.active = false;
        delete data.channelId;
        guildAttempts.clear();
        for (const timer of forceTimers.values()) clearTimeout(timer);
        forceTimers.clear();
    }
    saveVoiceData(data);
    reconnectAttempts = 0;
}

/* ---------------- Bağlanma ---------------- */
async function connectVoice(guild, channelId) {
    const connection = joinVoiceChannel({
        channelId,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
        selfDeaf: true,
    });

    await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
    console.log(`[SES] Bağlanıldı: ${channelId} (${guild.id})`);
    guildAttempts.set(guild.id, 0);
    reconnectAttempts = 0;
    return connection;
}

async function reconnectVoice(guild) {
    if (!guild) return;
    const rec = getGuildVoice(guild.id);
    if (!rec?.active || !rec.channelId) return;

    const attempts = guildAttempts.get(guild.id) || 0;
    if (attempts >= MAX_RECONNECT_ATTEMPTS) {
        console.log(`[SES] (${guild.id}) Maksimum yeniden bağlanma denemesi aşıldı. Durduruluyor.`);
        setVoiceInactive(guild.id);
        return;
    }

    const yeni = attempts + 1;
    guildAttempts.set(guild.id, yeni);
    const delay = Math.min(RECONNECT_DELAY * yeni, 60_000);
    console.log(`[SES] (${guild.id}) Yeniden bağlanma denemesi ${yeni}/${MAX_RECONNECT_ATTEMPTS} (${Math.round(delay / 1000)}s sonra)...`);

    setTimeout(async () => {
        try {
            const guncel = getGuildVoice(guild.id);
            if (!guncel?.active || !guncel.channelId) return;
            await connectVoice(guild, guncel.channelId);
            attachReconnect(null, guild);
        } catch (e) {
            console.error('[SES] Yeniden bağlanma hatası:', e.message);
            reconnectVoice(guild);
        }
    }, delay);
}

/* ---------------- Zorla yeniden bağlanma (atılma / taşınma) ---------------- */
function scheduleForceReconnect(guild, delay = FORCE_RECONNECT_DELAY) {
    if (!guild) return;
    const guildId = guild.id;

    const attempts = guildAttempts.get(guildId) || 0;
    if (attempts >= MAX_RECONNECT_ATTEMPTS) {
        console.log(`[SES] (${guildId}) Maksimum zorla bağlanma denemesi aşıldı. Durduruluyor.`);
        setVoiceInactive(guildId);
        return;
    }

    const mevcut = forceTimers.get(guildId);
    if (mevcut) clearTimeout(mevcut);

    const timer = setTimeout(() => {
        forceTimers.delete(guildId);
        guildAttempts.set(guildId, (guildAttempts.get(guildId) || 0) + 1);
        forceReconnect(guild);
    }, delay);
    if (timer.unref) timer.unref();
    forceTimers.set(guildId, timer);
}

async function forceReconnect(guild) {
    if (!guild) return;
    const rec = getGuildVoice(guild.id);
    if (!rec?.active || !rec.channelId) return;

    const hedef = rec.channelId;

    // Yanlış kanaldaki / ölü bağlantıyı temizle
    const conn = getVoiceConnection(guild.id);
    if (conn) {
        try { conn.destroy(); } catch (e) { /* yoksay */ }
    }

    try {
        await connectVoice(guild, hedef);
        attachReconnect(null, guild);
        console.log(`[SES] (${guild.id}) Zorla yeniden bağlanıldı: ${hedef}`);
    } catch (e) {
        console.error('[SES] Zorla yeniden bağlanma hatası:', e.message);
        scheduleForceReconnect(guild, RECONNECT_DELAY);
    }
}

// Botun kendi ses durumu değiştiğinde çağrılır.
// Atıldıysa / başka kanala taşındıysa kalıcı hedefe geri döner.
async function handleBotVoiceState(oldState, newState) {
    const guild = newState.guild || oldState.guild;
    if (!guild) return;

    const rec = getGuildVoice(guild.id);
    if (!rec?.active || !rec.channelId) return; // kalıcı mod kapalı -> karışma

    const hedef = rec.channelId;
    const eski = oldState.channelId;
    const yeni = newState.channelId;

    // Zaten hedefteyse veya kanal değişmediyse (mute/deaf vb.) dokunma
    if (yeni === hedef || eski === yeni) return;

    console.log(`[SES] (${guild.id}) Bot ses durumu değişti (${eski || 'yok'} -> ${yeni || 'yok'}), hedefe dönülecek: ${hedef}`);
    scheduleForceReconnect(guild);
}

/* ---------------- Bağlantı izleme ---------------- */
function attachReconnect(client, guild) {
    if (!guild) return;

    if (!attachedGuilds.has(guild.id)) {
        attachedGuilds.add(guild.id);
        // Periyodik kontrol — beklenmedik kopmalar için (30 sn'de bir)
        const timer = setInterval(() => checkConnection(guild), 30_000);
        if (timer.unref) timer.unref();
    }

    const connection = getVoiceConnection(guild.id);
    if (connection && !attachedConnections.has(connection)) {
        attachedConnections.add(connection);

        connection.on('stateChange', (oldState, newState) => {
            const rec = getGuildVoice(guild.id);
            if (!rec?.active) return;
            console.log(`[SES] (${guild.id}) Durum: ${oldState.status} -> ${newState.status}`);
            if (newState.status === VoiceConnectionStatus.Destroyed) {
                setTimeout(() => checkConnection(guild), RECONNECT_DELAY);
            }
        });
        connection.on('error', (err) => {
            console.error('[SES] Bağlantı hatası:', err.message);
            setTimeout(() => checkConnection(guild), RECONNECT_DELAY);
        });
    }
}

async function checkConnection(guild) {
    if (!guild) return;
    const rec = getGuildVoice(guild.id);
    if (!rec?.active || !rec.channelId) return;

    const conn = getVoiceConnection(guild.id);
    const durum = conn ? conn.state.status : 'yok';

    // Hazır/çalışıyor/seçiliyken dokunma; disconnected'da @discordjs/voice kendisi yeniden dener
    if (durum === VoiceConnectionStatus.Ready
        || durum === VoiceConnectionStatus.Connecting
        || durum === VoiceConnectionStatus.Disconnected) return;

    console.log(`[SES] (${guild.id}) Bağlantı koptu (durum: ${durum}) — yeniden bağlanılıyor...`);
    try {
        await connectVoice(guild, rec.channelId);
        attachReconnect(null, guild);
    } catch (e) {
        console.error('[SES] Yeniden bağlanma başarısız:', e.message);
        setTimeout(() => checkConnection(guild), RECONNECT_DELAY);
    }
}

/* ---------------- Açılış ---------------- */
// Tek sunucu için (eski API uyumu)
function resumeVoice(guild) {
    const rec = getGuildVoice(guild?.id);
    if (!rec?.active || !rec.channelId) return;
    connectVoice(guild, rec.channelId)
        .then(() => attachReconnect(null, guild))
        .catch(e => {
            console.error('[SES] Devam ettirme hatası:', e.message);
            scheduleForceReconnect(guild, RECONNECT_DELAY);
        });
}

// Bot açılışında kayıtlı TÜM sunucuları geri bağlar.
async function resumeAllVoices(client) {
    const kayitlar = getActiveRecords();
    if (!kayitlar.length) return 0;

    let baglanan = 0;
    for (const rec of kayitlar) {
        try {
            const guild = client.guilds.cache.get(rec.guildId)
                || await client.guilds.fetch(rec.guildId).catch(() => null);
            if (!guild) {
                console.warn(`[SES] Kayıtlı sunucu bulunamadı: ${rec.guildId}`);
                continue;
            }
            await connectVoice(guild, rec.channelId);
            attachReconnect(client, guild);
            baglanan++;
            console.log(`[SES] (${guild.id}) Kalıcı ses kanalına bağlanıldı: ${rec.channelId}`);
        } catch (e) {
            console.error(`[SES] (${rec.guildId}) Açılışta bağlanma hatası:`, e.message);
            const guild = client.guilds.cache.get(rec.guildId);
            if (guild) scheduleForceReconnect(guild, RECONNECT_DELAY);
        }
    }
    return baglanan;
}

module.exports = {
    VOICE_DATA_FILE,
    loadVoiceData,
    saveVoiceData,
    getGuildVoice,
    getActiveRecords,
    setVoiceActive,
    setVoiceInactive,
    connectVoice,
    reconnectVoice,
    attachReconnect,
    checkConnection,
    scheduleForceReconnect,
    forceReconnect,
    handleBotVoiceState,
    resumeVoice,
    resumeAllVoices,
};
