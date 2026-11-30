// utils/girisKarti.js
// Karşılama kartı görseli — avatar, isim, ayırıcı çizgiler, HOŞGELDİNİZ satırı,
// alt bilgi satırı ve EN ALTTA buton satırı (hepsi tek görselde).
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
const W = 960, H = 540;
const GREEN = '#2BDB74';
const PURPLE = '#A855F7';
const GRAY = '#8E8E98';
const LINE = '#232329';
const BTN_BG = '#17181D';
const BTN_BORDER = '#2A2A31';
const BTN_TEXT = '#E6E6EA';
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

/* ------------------------------ ikonlar ------------------------------ */

function globeIcon(ctx, cx, cy, s) {
    ctx.strokeStyle = '#5865F2';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, s / 4.6, s / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s / 2, cy);
    ctx.lineTo(cx + s / 2, cy);
    ctx.stroke();
}

function calendarIcon(ctx, cx, cy, s) {
    const w = s * 0.86, h = s * 0.86, x = cx - w / 2, y = cy - h / 2;
    // gövde
    ctx.fillStyle = '#E6E6EA';
    roundPath(ctx, x, y, w, h, 3);
    ctx.fill();
    // üst kırmızı şerit
    ctx.fillStyle = '#ED4245';
    ctx.save();
    roundPath(ctx, x, y, w, h, 3);
    ctx.clip();
    ctx.fillRect(x, y, w, h * 0.32);
    ctx.restore();
    // halkalar
    ctx.fillStyle = '#8E8E98';
    ctx.fillRect(x + w * 0.2 - 1.5, y - 3, 3, 7);
    ctx.fillRect(x + w * 0.8 - 1.5, y - 3, 3, 7);
    // gövde çizgisi
    ctx.strokeStyle = '#0C0C10';
    ctx.lineWidth = 1.2;
    roundPath(ctx, x, y, w, h, 3);
    ctx.stroke();
}

function dotIcon(ctx, cx, cy, s, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.42, 0, Math.PI * 2);
    ctx.fill();
}

function boltIcon(ctx, cx, cy, s) {
    ctx.fillStyle = '#FAA81A';
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.10, cy - s * 0.5);
    ctx.lineTo(cx - s * 0.34, cy + s * 0.08);
    ctx.lineTo(cx - s * 0.04, cy + s * 0.08);
    ctx.lineTo(cx - s * 0.14, cy + s * 0.5);
    ctx.lineTo(cx + s * 0.34, cy - s * 0.10);
    ctx.lineTo(cx + s * 0.02, cy - s * 0.10);
    ctx.closePath();
    ctx.fill();
}

function ellipsize(ctx, text, maxW) {
    if (ctx.measureText(text).width <= maxW) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
}

/**
 * Buton satırını çizer: 4 hap şeklinde buton, kartın içinde.
 */
function drawButtonRow(ctx, items) {
    const rowH = 66;
    const rowY = H - PAD - rowH;
    const available = W - PAD * 2;
    const gap = 12;
    const iconS = 26;
    const iconGap = 10;

    // Metin boyutunu sığana kadar küçült
    let fs = 23;
    let padX = 22;
    let widths = [];
    let total = 0;

    const compute = () => {
        ctx.font = font(fs, false);
        widths = items.map(it => {
            const tw = Math.min(ctx.measureText(it.text).width, 260);
            return padX * 2 + iconS + iconGap + tw;
        });
        total = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
    };

    compute();
    while (total > available && fs > 15) {
        fs -= 1;
        if (padX > 12) padX -= 1;
        compute();
    }

    let x = PAD + Math.max(0, (available - total) / 2);
    ctx.textBaseline = 'middle';

    items.forEach((it, i) => {
        const w = widths[i];
        const cy = rowY + rowH / 2;

        // hap arkaplan
        ctx.fillStyle = BTN_BG;
        roundPath(ctx, x, rowY, w, rowH, rowH / 2);
        ctx.fill();
        ctx.strokeStyle = BTN_BORDER;
        ctx.lineWidth = 1.5;
        roundPath(ctx, x, rowY, w, rowH, rowH / 2);
        ctx.stroke();

        // ikon
        const iconCx = x + padX + iconS / 2;
        if (it.icon === 'globe') globeIcon(ctx, iconCx, cy, iconS);
        else if (it.icon === 'calendar') calendarIcon(ctx, iconCx, cy, iconS);
        else if (it.icon === 'dot') dotIcon(ctx, iconCx, cy, iconS, it.color || GREEN);
        else if (it.icon === 'bolt') boltIcon(ctx, iconCx, cy, iconS);

        // metin
        ctx.font = font(fs, false);
        ctx.fillStyle = BTN_TEXT;
        ctx.textAlign = 'left';
        const textMax = w - padX * 2 - iconS - iconGap;
        ctx.fillText(ellipsize(ctx, it.text, textMax), x + padX + iconS + iconGap, cy + 1);

        x += w + gap;
    });

    ctx.textBaseline = 'alphabetic';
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
 * @param {boolean} p.isTrusted  hesap güvenli mi
 * @param {number} p.memberCount sunucu üye sayısı
 * @returns {Promise<Buffer>}
 */
async function buildGirisKarti({
    avatarURL, displayName, username, dateText, serverName, brandText,
    statusText, dotColor, isTrusted = true, memberCount = 0,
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
    ctx.textAlign = 'left';

    // --- buton satırı (kartın içinde) ---
    drawButtonRow(ctx, [
        { icon: 'globe', text: '@' + username },
        { icon: 'calendar', text: dateText },
        { icon: 'dot', text: isTrusted ? 'Güvenli' : 'İnceleme Gerekli', color: isTrusted ? '#3BA55D' : '#FAA81A' },
        { icon: 'bolt', text: `Seninle ${memberCount}!` },
    ]);

    return canvas.toBuffer('image/png');
}

module.exports = { buildGirisKarti };