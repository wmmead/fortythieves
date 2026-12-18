/*
shareImage.js — draws the picture of the player's stats that they can share
(see ROADMAP.md, Phases 2 and 3). Only drawing here; the share window and its
buttons are in share.js.

The picture is a 1080×1080 PNG, layered from Bill's design: the starry
background (images/share/background.jpg), the medallion with the stats inside
it (the same two wedges as the in-game graphic, statsGraph.js), the quote
count and web address curving around it, then the thief
(images/share/thief.png) and the title in front. It's drawn on a <canvas>,
so there is no library and nothing is fetched from another site.

The medallion gets more elaborate as the player collects quotes (LEVELS).
Every level has the same stats circle in the middle, with that level's
medallion ring around it. LAYOUT holds the positions, and LEVEL_LAYOUT can
change any of them for one level.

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

/* ---------- layout ----------
   Measured from Bill's second design (December 17, 2026): a bigger
   medallion filling most of the picture, a smaller thief over its upper
   left, and the title on one line across the top. Everything is in pixels of the
   1080×1080 picture, except the scales, which are pixels per medallion unit.

   The stats circle in the middle is always star-medallion-center.svg at
   centerScale. Only the outer ring of each level's medallion shows (at
   ringScale, the same size within a pixel); the stats circle is drawn on
   top and hides its middle.

   The curved text sits textGap pixels outside the medallion's outer edge
   (RING_EDGE), measured to the nearest part of the letters.

   LEVEL_LAYOUT can move or resize anything for one level: give only what
   changes, for example 3: { textGap: 8 }. */
const LAYOUT = {
    center: { x: 576, y: 589 },
    centerScale: 1.574,
    ringScale: 1.567,
    // Curved text: angles in clock hours (2 = two o'clock)
    textGap: 5,
    // Starts here, running clockwise. Much before 12:45 it runs into the title.
    quotesStartHour: 0.75,
    addressStartHour: 9,     // starts here, running counterclockwise
    curvedFont: '400 44px "PT Sans Narrow", sans-serif',
    curvedColor: '#fff',
    // Title: the left and top (forty) or bottom (thieves) of the letters
    forty: { left: 332, top: 25, width: 207 },
    thieves: { left: 551, bottom: 100, width: 299 },
};
const LEVEL_LAYOUT = {
    0: {},
};

// How far each medallion reaches from its center (to the tips of any
// scallops), in its own units: the SVGs are 600 across. Measured from the
// files; re-measure if a medallion is redrawn.
const RING_EDGE = [284.9, 284.9, 284.9, 282.1, 284.9, 289.7, 291.5, 290.6];

const COLORS = {
    navy: '#0d1532',
    red: '#c40c02',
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

// Clock hours to an angle in radians, clockwise from 12 o'clock.
const hour = h => h * Math.PI / 6;

// Canvas can't put text on a curve, so each letter is drawn on its own,
// turned to follow the circle. Clockwise text sits on the outside of the
// circle (tops of the letters outward, as at the top of a clock);
// counterclockwise text reads upright along the bottom (tops inward).
// align 'center' centers the text on angle; 'start' begins it there.
function drawCircleText(ctx, text, radius, angle, { clockwise = true, align = 'center', spacing = 1.5 } = {}) {
    const letters = [...text];
    const widths = letters.map(letter => ctx.measureText(letter).width + spacing);
    const total = widths.reduce((sum, w) => sum + w, 0);
    let along = align === 'center' ? -total / 2 : 0;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    letters.forEach((letter, i) => {
        const offset = (along + widths[i] / 2) / radius;
        along += widths[i];
        ctx.save();
        if (clockwise) {
            ctx.rotate(angle + offset);
            ctx.fillText(letter, 0, -radius);
        } else {
            ctx.rotate(angle - offset - Math.PI);
            ctx.fillText(letter, 0, radius);
        }
        ctx.restore();
    });
    ctx.restore();
}

// One word of the title, sized and placed by its letters' outline (not the
// font's line box), to match Bill's artwork: box is { left, width } plus
// top or bottom.
function drawTitleWord(ctx, word, box, color) {
    ctx.font = '100px Jomhuria, serif';
    let m = ctx.measureText(word);
    const size = 100 * box.width / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
    ctx.font = `${size}px Jomhuria, serif`;
    m = ctx.measureText(word);
    const x = box.left + m.actualBoundingBoxLeft;
    const y = box.top !== undefined
        ? box.top + m.actualBoundingBoxAscent
        : box.bottom - m.actualBoundingBoxDescent;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(word, x, y);
}

export async function createShareImage({ gamesPlayed, averageScore, winPercent, quoteCount, quoteTotal }) {
    const level = medallionLevel(quoteCount);
    const layout = { ...LAYOUT, ...LEVEL_LAYOUT[level] };
    const [background, thief, center, ring] = await Promise.all([
        loadImage('images/share/background.jpg'),
        loadImage('images/share/thief.png'),
        loadImage('images/medallions/star-medallion-center.svg'),
        loadImage(`images/medallions/star-medallion_0${level}.svg`),
        // Canvas text doesn't wait for web fonts the way page text does.
        document.fonts.load('100px Jomhuria'),
        document.fonts.load('400 44px "PT Sans Narrow"'),
        document.fonts.load('700 34px "PT Sans Narrow"'),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');

    ctx.drawImage(background, 0, 0, SIZE, SIZE);

    ctx.save();
    ctx.translate(layout.center.x, layout.center.y);

    // The level's medallion, under everything else
    const ringWidth = 600 * layout.ringScale;
    ctx.drawImage(ring, -ringWidth / 2, -ringWidth / 2, ringWidth, ringWidth);

    // The stats circle: wedges, then the level 0 medallion on top
    ctx.save();
    ctx.scale(layout.centerScale, layout.centerScale);
    ctx.beginPath();
    ctx.ellipse(0, -2, 166, 171, 0, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.empty;
    ctx.fill();
    drawWedge(ctx, averageScore / MAX_SCORE, true, COLORS.scoreWedge);
    drawWedge(ctx, winPercent / 100, false, COLORS.winWedge);
    ctx.drawImage(center, -200, -200, 400, 400);

    ctx.fillStyle = COLORS.white;
    ctx.font = '700 33px "PT Sans Narrow", sans-serif';
    drawCircleText(ctx, `average ${Math.round(averageScore)} pts`, 137, hour(0));
    drawCircleText(ctx, `${winPercent}% wins`, 137, hour(6), { clockwise: false });

    // Games played, in the star. Smaller once it reaches five digits.
    const games = String(gamesPlayed);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${games.length > 4 ? 56 : 72}px "PT Sans Narrow", sans-serif`;
    ctx.fillText(games, 0, -13);
    ctx.font = '400 30px "PT Sans Narrow", sans-serif';
    ctx.fillText(gamesPlayed === 1 ? 'game' : 'games', 0, 36);
    ctx.restore();

    // Quote count around the upper right, web address along the bottom
    // Each is drawn with the middle of its letters on a circle, so that
    // circle is moved out by however far the letters reach toward the
    // medallion: below the middle for the quote count (its letters stand
    // outward), above it for the address (its letters stand inward).
    ctx.fillStyle = layout.curvedColor;
    ctx.font = layout.curvedFont;
    ctx.textBaseline = 'middle';
    const edge = RING_EDGE[level] * layout.ringScale + layout.textGap;
    const quotes = `${quoteCount} of ${quoteTotal} quotes collected`;
    drawCircleText(ctx, quotes, edge + ctx.measureText(quotes).actualBoundingBoxDescent,
        hour(layout.quotesStartHour), { align: 'start' });
    drawCircleText(ctx, WEB_ADDRESS, edge + ctx.measureText(WEB_ADDRESS).actualBoundingBoxAscent,
        hour(layout.addressStartHour), { clockwise: false, align: 'start' });
    ctx.restore();

    // The thief in front of the medallion, then the title
    ctx.drawImage(thief, 0, 0, SIZE, SIZE);
    drawTitleWord(ctx, 'forty', layout.forty, COLORS.navy);
    drawTitleWord(ctx, 'thieves', layout.thieves, COLORS.red);

    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('could not make the PNG')), 'image/png');
    });
}
