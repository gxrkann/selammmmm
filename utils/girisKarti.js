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

const W = 600, H = 290;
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
    roundPath(ctx, x, y + 3, 6, 4, 1.5);
    ctx.fill();
    roundPath(ctx, x, y + 5, 20, 14, 3);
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
    roundPath(ctx, 1, 1, W - 2, H - 2, 22);
    ctx.fill();
    ctx.strokeStyle = '#2A2A31';
    ctx.lineWidth = 2;
    roundPath(ctx, 1, 1, W - 2, H - 2, 22);
    ctx.stroke();

    // --- avatar ---
    const avD = 84, avCX = 30 + avD / 2, avCY = 36 + avD / 2;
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
    ctx.arc(avCX + 29, avCY + 29, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#0C0C10';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(avCX + 29, avCY + 29, 9, 0, Math.PI * 2);
    ctx.fillStyle = dotColor || '#747F8D';
    ctx.fill();

    // --- isim / kullanıcı adı ---
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(28, true);
    ctx.fillText(displayName, 132, 74, W - 162);
    ctx.fillStyle = GRAY;
    ctx.font = font(16, false);
    ctx.fillText('@' + username, 132, 104, W - 162);

    // --- ayırıcı 1 ---
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(30, 136);
    ctx.lineTo(W - 30, 136);
    ctx.stroke();

    // --- HOŞGELDİNİZ satırı (sol) + tarih (sağ) ---
    greenSquare(ctx, 30, 162, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = font(17, true);
    ctx.fillText('OXCHI® HOŞGELDİNİZ!', 52, 175);

    ctx.textAlign = 'right';
    ctx.font = font(16, false);
    const dateW = ctx.measureText(dateText).width;
    ctx.fillStyle = GRAY;
    ctx.fillText(dateText, W - 30, 175);
    greenSquare(ctx, W - 30 - dateW - 20, 162, 14);
    ctx.textAlign = 'left';

    // --- ayırıcı 2 ---
    ctx.beginPath();
    ctx.moveTo(30, 206);
    ctx.lineTo(W - 30, 206);
    ctx.stroke();

    // --- alt bilgi satırı ---
    folderIcon(ctx, 30, 234);
    ctx.fillStyle = GRAY;
    ctx.font = font(16, false);
    const srvW = ctx.measureText(serverName).width;
    ctx.fillText(serverName, 56, 249);
    ctx.fillStyle = PURPLE;
    ctx.fillText(' • ' + statusText, 56 + srvW, 249);

    // sağ alt marka
    ctx.textAlign = 'right';
    ctx.fillStyle = '#A855F7';
    ctx.font = font(18, true);
    ctx.fillText(brandText, W - 30, 249);

    return canvas.toBuffer('image/png');
}

module.exports = { buildGirisKarti };
