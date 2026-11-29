// utils/girisKarti.js
// Karşılama kartı görseli — referans tasarıma birebir: avatar, isim, ayırıcı çizgiler,
// yeşil kareli HOŞGELDİNİZ satırı, alt bilgi satırı.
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

// Kart ölçüleri (büyütülmüş)
const W = 760, H = 360;
const GREEN = '#2BDB74';   // yeşil kareler (emojiler aynı kalır)
const PURPLE = '#A855F7';  // alt satır yazısı mor
const GRAY = '#8E8E98';
const LINE = '#232329';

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
    roundPath(ctx, x, y, size, size, 3);
    ctx.fill();
}

function folderIcon(ctx, x, y) {
    // küçük klasör ikonu: üst sekme + gövde
    ctx.fillStyle = GRAY;
    roundPath(ctx, x, y + 3, 7, 5, 1.5);
    ctx.fill();
    roundPath(ctx, x, y + 6, 24, 17, 3);
    ctx.fill();
}

/**
 * @param {object} p
 * @param {string} p.avatarURL  profil fotoğrafı (png)
 * @param {string} p.displayName ekranda görünen isim
 * @param {string} p.username   kullanıcı adı
 * @param {string} p.dateText   ör. "29 Kasım 2026"
 * @param {string} p.serverName sunucu adı
 * @param {string} p.brandText  sağ alt marka yazısı
 * @param {string} p.statusText alt satır yeşil metni
 * @param {string} p.dotColor   avatar rozet rengi
 * @returns {Promise<Buffer>}
 */
async function buildGirisKarti({ avatarURL, displayName, username, dateText, serverName, brandText, statusText, dotColor }) {
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    // arkaplan (şeffaf köşeler için önce tam doldur, sonra yuvarla)
    ctx.fillStyle = '#0C0C10';
    roundPath(ctx, 1, 1, W - 2, H - 2, 26);
    ctx.fill();
    ctx.strokeStyle = '#2A2A31';
    ctx.lineWidth = 2;
    roundPath(ctx, 1, 1, W - 2, H - 2, 26);
    ctx.stroke();

    const PAD = 36; // dış boşluk

    // --- avatar ---
    const avD = 104, avCX = PAD + avD / 2, avCY = 42 + avD / 2;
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
    ctx.arc(avCX + 36, avCY + 36, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#0C0C10';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(avCX + 36, avCY + 36, 11, 0, Math.PI * 2);
    ctx.fillStyle = dotColor || '#747F8D';
    ctx.fill();

    // --- isim / kullanıcı adı ---
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const nameX = PAD + avD + 26;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(34, true);
    ctx.fillText(displayName, nameX, 88, W - nameX - PAD);
    ctx.fillStyle = GRAY;
    ctx.font = font(20, false);
    ctx.fillText('@' + username, nameX, 124, W - nameX - PAD);

    // --- ayırıcı 1 ---
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD, 168);
    ctx.lineTo(W - PAD, 168);
    ctx.stroke();

    // --- HOŞGELDİNİZ satırı (sol) + tarih (sağ) ---
    greenSquare(ctx, PAD, 200, 17);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(21, true);
    ctx.fillText('GXRKAN HOŞGELDİNİZ!', PAD + 26, 216);

    ctx.textAlign = 'right';
    ctx.font = font(20, false);
    const dateW = ctx.measureText(dateText).width;
    ctx.fillStyle = GRAY;
    ctx.fillText(dateText, W - PAD, 216);
    greenSquare(ctx, W - PAD - dateW - 24, 200, 17);
    ctx.textAlign = 'left';

    // --- ayırıcı 2 ---
    ctx.beginPath();
    ctx.moveTo(PAD, 254);
    ctx.lineTo(W - PAD, 254);
    ctx.stroke();

    // --- alt bilgi satırı ---
    folderIcon(ctx, PAD, 288);
    ctx.fillStyle = GRAY;
    ctx.font = font(20, false);
    const srvW = ctx.measureText(serverName).width;
    ctx.fillText(serverName, PAD + 34, 306, W - PAD * 2 - 250);
    ctx.fillStyle = PURPLE;
    ctx.fillText(' • ' + statusText, PAD + 34 + srvW, 306);

    // sağ alt marka — taşmayı önlemek için sağ kenara hizalı ve genişlikle sınırlı
    ctx.textAlign = 'right';
    ctx.fillStyle = PURPLE;
    ctx.font = font(22, true);
    ctx.fillText(brandText, W - PAD, 306, 200);

    return canvas.toBuffer('image/png');
}

module.exports = { buildGirisKarti };