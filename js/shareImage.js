/*
shareImage.js — draws the picture of the player's stats that they can share
(see ROADMAP.md, Phases 2 and 3). Only drawing here; the share window and its
buttons are in share.js.

The picture is a 1080×1080 PNG: the logo, one of Bill's medallions with the
stats inside it (the same two wedges as the in-game graphic, statsGraph.js),
the quote count and the web address. It's drawn on a <canvas>, so there is no
library and nothing is fetched from another site.

The medallion gets more elaborate as the player collects quotes (LEVELS).
All eight share the same stats circle in the middle, so one set of positions
works for every level. Positions are in that circle's own units: 400 across,
with (0, 0) at its center. Level 0 is only the circle, on a 400×400 canvas;
the others add an outer ring, on a 600×600 canvas.

FUNCTIONS
- medallionLevel(quoteCount): which medallion (0-7) that many quotes earns.
- createShareImage(stats): draw the picture; resolves to a PNG Blob. stats is
  { gamesPlayed, averageScore, winPercent, quoteCount, quoteTotal }.
*/

// The fewest quotes needed for each medallion. Change these to move a level;
// the position in the list is the number at the end of the image's file name.
const LEVELS = [0, 5, 10, 15, 20, 25, 30, 40];

const SIZE = 1080;
const MAX_SCORE = 728;
const WEB_ADDRESS = 'fortythieves.meaddesign.net';

// Where the medallion sits, and how many pixels one of its units takes up.
// Level 0 has no outer ring, so it's drawn larger to fill more of the space.
const CENTER = { x: SIZE / 2, y: 549 };
const SCALE = 1.29;
const SCALE_LEVEL_0 = 1.75;

const COLORS = {
    navy: '#0d1532',
    red: '#c40c02',
    brown: '#482307',
    empty: '#6458a3',     // the part of each half circle not filled in
    scoreWedge: '#0a133b',
    winWedge: '#d3140a',
    white: '#fff',
};

export function medallionLevel(quoteCount) {
    return LEVELS.findLastIndex(min => quoteCount >= min);
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`could not load ${src}`));
        img.src = src;
    });
}

// Half circle "pie" that fills from the left: clockwise over the top, or
// counterclockwise under the bottom. fraction is 0 to 1.
function drawWedge(ctx, fraction, clockwise, color) {
    const angle = Math.min(Math.max(fraction, 0), 1) * Math.PI;
    if (!angle) return;
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.ellipse(0, -2, 166, 171, 0, Math.PI, Math.PI + (clockwise ? angle : -angle), !clockwise);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
}

// Canvas can't put text on a curve, so each letter is drawn on its own,
// turned to follow the circle. Centered on the top of the circle, or on the
// bottom (reading left to right there too).
function drawCurvedText(ctx, text, radius, bottom) {
    const spacing = 1.5;
    const letters = [...text];
    const widths = letters.map(letter => ctx.measureText(letter).width + spacing);
    const total = widths.reduce((sum, w) => sum + w, 0);
    let along = -total / 2;
    letters.forEach((letter, i) => {
        const angle = (along + widths[i] / 2) / radius;
        along += widths[i];
        ctx.save();
        ctx.rotate(bottom ? -angle : angle);
        ctx.fillText(letter, 0, bottom ? radius : -radius);
        ctx.restore();
    });
}

// "forty" in navy and "thieves" in red, side by side, centered.
function drawLogo(ctx, y) {
    ctx.font = '176px Jomhuria, serif';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const gap = 26;
    const first = ctx.measureText('forty').width;
    const second = ctx.measureText('thieves').width;
    const x = (SIZE - first - gap - second) / 2;
    ctx.fillStyle = COLORS.navy;
    ctx.fillText('forty', x, y);
    ctx.fillStyle = COLORS.red;
    ctx.fillText('thieves', x + first + gap, y);
}

export async function createShareImage({ gamesPlayed, averageScore, winPercent, quoteCount, quoteTotal }) {
    const level = medallionLevel(quoteCount);
    const [paper, medallion] = await Promise.all([
        loadImage('images/background7.jpg'),
        loadImage(`images/medallions/star-medallion_0${level}.svg`),
        // Canvas text doesn't wait for web fonts the way page text does.
        document.fonts.load('176px Jomhuria'),
        document.fonts.load('400 40px "PT Sans Narrow"'),
        document.fonts.load('700 40px "PT Sans Narrow"'),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');

    // Paper, with the same border as the game's panels
    ctx.drawImage(paper, 0, 0, SIZE, SIZE);
    ctx.strokeStyle = '#cac4b7';
    ctx.lineWidth = 20;
    ctx.strokeRect(10, 10, SIZE - 20, SIZE - 20);

    drawLogo(ctx, 134);

    // Medallion and stats
    ctx.save();
    ctx.translate(CENTER.x, CENTER.y);
    const scale = level === 0 ? SCALE_LEVEL_0 : SCALE;
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.ellipse(0, -2, 166, 171, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.empty;
    ctx.fill();
    drawWedge(ctx, averageScore / MAX_SCORE, true, COLORS.scoreWedge);
    drawWedge(ctx, winPercent / 100, false, COLORS.winWedge);

    const width = level === 0 ? 400 : 600;
    ctx.drawImage(medallion, -width / 2, -width / 2, width, width);

    ctx.fillStyle = COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 33px "PT Sans Narrow", sans-serif';
    drawCurvedText(ctx, `average ${Math.round(averageScore)} pts`, 137, false);
    drawCurvedText(ctx, `${winPercent}% wins`, 137, true);

    // Games played, in the star. Smaller once it reaches five digits.
    const games = String(gamesPlayed);
    ctx.font = `700 ${games.length > 4 ? 56 : 72}px "PT Sans Narrow", sans-serif`;
    ctx.fillText(games, 0, -13);
    ctx.font = '400 30px "PT Sans Narrow", sans-serif';
    ctx.fillText(gamesPlayed === 1 ? 'game' : 'games', 0, 36);
    ctx.restore();

    // Quote count and web address
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.brown;
    ctx.font = '400 40px "PT Sans Narrow", sans-serif';
    ctx.fillText(`${quoteCount} of ${quoteTotal} quotes collected`, SIZE / 2, 982);
    ctx.fillStyle = COLORS.navy;
    ctx.font = '700 44px "PT Sans Narrow", sans-serif';
    ctx.fillText(WEB_ADDRESS, SIZE / 2, 1031);

    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('could not make the PNG')), 'image/png');
    });
}
