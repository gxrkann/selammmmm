// utils/girisKarti.js
// Karşılama kartı görseli — avatar, isim, ayırıcı çizgiler, HOŞGELDİNİZ satırı,
// alt bilgi satırı. Butonlar görselin DIŞINDA, aynı mesajda Discord butonu olarak gönderilir.
// Motor: @napi-rs/canvas — Pango/cairo yerine fontdb kullanır, paket fontlarını
// (Noto Sans New Tai Lue / Noto Sans Math) güvenilir yükler.
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

// Paket fontları: nadir karakterler (örn. U+19A0 ᦠ) ve math italic isimler (𝘢𝘢𝘪𝘳𝘢)
try {
    GlobalFonts.registerFromPath(path.join(__dirname, '../assets/NotoSansNewTaiLue.ttf'), 'Noto Tai Lue');
    GlobalFonts.registerFromPath(path.join(__dirname, '../assets/NotoSansMath.ttf'), 'Noto Sans Math');
} catch (_) { }

// Ortak font yığını: Latin için Segoe UI, math italic için Noto Sans Math,
// nadir karakterler için Windows fontu + paket Noto.
const STACK = '"Segoe UI", "Noto Sans Math", "Microsoft New Tai Lue", "Noto Tai Lue", sans-serif';
function font(size, bold) {
    return `${bold ? 'bold ' : ''}${size}px ${STACK}`;
}

// Kart ölçüleri
const W = 960, H = 430;
const GREEN = '#2BDB74';
const PURPLE = '#A855F7';
const GRAY = '#8E8E98';
const LINE = '#232329';
const PAD = 44;

function roundPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function greenSquare(ctx, x, y, size) {
    ctx.fillStyle = GREEN;
    roundPath(ctx, x, y, size, size, 4);
    ctx.fill();
}

function folderIcon(ctx, x, y) {
    ctx.fillStyle = GRAY;
    roundPath(ctx, x, y + 4, 8, 6, 2);
    ctx.fill();
    roundPath(ctx, x, y + 8, 28, 20, 4);
    ctx.fill();
}

/**
 * @param {object} p
 * @param {string} p.avatarURL   profil fotoğrafı (png)
 * @param {string} p.displayName ekranda görünen isim
 * @param {string} p.username    kullanıcı adı
 * @param {string} p.dateText    ör. "29 Kasım 2026"
 * @param {string} p.serverName  sunucu adı
 * @param {string} p.brandText   sağ alt marka yazısı
 * @param {string} p.statusText  alt satır yeşil metni
 * @param {string} p.dotColor    avatar rozet rengi
 * @returns {Promise<Buffer>}
 */
async function buildGirisKarti({
    avatarURL, displayName, username, dateText, serverName, brandText,
    statusText, dotColor,
}) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    // arkaplan
    ctx.fillStyle = '#0C0C10';
    roundPath(ctx, 1, 1, W - 2, H - 2, 30);
    ctx.fill();
    ctx.strokeStyle = '#2A2A31';
    ctx.lineWidth = 2;
    roundPath(ctx, 1, 1, W - 2, H - 2, 30);
    ctx.stroke();

    // --- avatar ---
    const avD = 128, avCX = PAD + avD / 2, avCY = 50 + avD / 2;
    try {
        const avatar = await loadImage(avatarURL);
        ctx.save();
        ctx.beginPath();
        ctx.arc(avCX, avCY, avD / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avatar, avCX - avD / 2, avCY - avD / 2, avD, avD);
        ctx.restore();
    } catch (_) { /* avatar yoksa boş daire */ }

    // durum rozeti
    ctx.beginPath();
    ctx.arc(avCX + 44, avCY + 44, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#0C0C10';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(avCX + 44, avCY + 44, 13, 0, Math.PI * 2);
    ctx.fillStyle = dotColor || '#747F8D';
    ctx.fill();

    // --- isim / kullanıcı adı ---
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const nameX = PAD + avD + 30;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(40, true);
    ctx.fillText(displayName, nameX, 105, W - nameX - PAD);
    ctx.fillStyle = GRAY;
    ctx.font = font(24, false);
    ctx.fillText('@' + username, nameX, 148, W - nameX - PAD);

    // --- ayırıcı 1 ---
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD, 204);
    ctx.lineTo(W - PAD, 204);
    ctx.stroke();

    // --- HOŞGELDİNİZ satırı (sol) + tarih (sağ) ---
    greenSquare(ctx, PAD, 246, 21);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(26, true);
    ctx.fillText('GXRKAN HOŞGELDİNİZ!', PAD + 32, 266);

    ctx.textAlign = 'right';
    ctx.font = font(24, false);
    const dateW = ctx.measureText(dateText).width;
    ctx.fillStyle = GRAY;
    ctx.fillText(dateText, W - PAD, 266);
    greenSquare(ctx, W - PAD - dateW - 30, 246, 21);
    ctx.textAlign = 'left';

    // --- ayırıcı 2 ---
    ctx.beginPath();
    ctx.moveTo(PAD, 312);
    ctx.lineTo(W - PAD, 312);
    ctx.stroke();

    // --- alt bilgi satırı ---
    folderIcon(ctx, PAD, 356);
    ctx.fillStyle = GRAY;
    ctx.font = font(24, false);
    const srvW = ctx.measureText(serverName).width;
    ctx.fillText(serverName, PAD + 42, 378, W - PAD * 2 - 300);
    ctx.fillStyle = PURPLE;
    ctx.fillText(' • ' + statusText, PAD + 42 + srvW, 378);

    // sağ alt marka
    ctx.textAlign = 'right';
    ctx.fillStyle = PURPLE;
    ctx.font = font(27, true);
    ctx.fillText(brandText, W - PAD, 378, 240);

    return canvas.toBuffer('image/png');
}

module.exports = { buildGirisKarti };