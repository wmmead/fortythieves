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
Every medallion has the same outer ring, which holds the average score and
win %, and the same star in the middle for the games played; the ring between
them is what changes. LAYOUT holds the positions, and LEVEL_LAYOUT can change
any of them for one level.

FUNCTIONS
- medallionLevel(quoteCount): which medallion (0-8) that many quotes earns.
- nextMedallionAt(quoteCount): how many quotes earn the next medallion, or
  undefined once they have the last one.
- createShareImage(stats): draw the picture; resolves to a PNG Blob. stats is
  { gamesPlayed, averageScore, winPercent, quoteCount, quoteTotal }.
  Pass { onPage: true } as well for the achievements page's version, which
  has a see-through background, a smaller medallion and no curved text.
*/

// The fewest quotes needed for each medallion. Change these to move a level;
// the first is images/medallions/medallion-01.svg, the last medallion-09.svg.
const LEVELS = [0, 5, 10, 15, 20, 25, 30, 35, 40];

const SIZE = 1080;
const MAX_SCORE = 728;
const WEB_ADDRESS = 'fortythieves.meaddesign.net';

/* ---------- layout ----------
   Measured from Bill's second design (December 17, 2026): a bigger
   medallion filling most of the picture, a smaller thief over its upper
   left, and the title on one line across the top. Everything is in pixels of the
   1080×1080 picture, except medallionScale, which is pixels per medallion
   unit (the SVGs are 600 across).

   The curved text sits textGap pixels outside the medallion's outer edge,
   measured to the nearest part of the letters.

   LEVEL_LAYOUT can move or resize anything for one level: give only what
   changes, for example 3: { textGap: 8 }. */
const LAYOUT = {
    center: { x: 576, y: 589 },
    medallionScale: 1.59,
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

// The achievements page's version: the thief and title at the same size, with
// the medallion about 25% smaller, moved up to stay tucked behind the thief and
// centered on the page. The picture is cut off a little below it: if PAGE_HEIGHT
// changes, change #achievements-medallion's aspect-ratio in styles.css too.
const PAGE_LAYOUT = {
    center: { x: 540, y: 520 },
    medallionScale: 1.20,
};
const PAGE_HEIGHT = 925;

// The parts of the medallion the code draws on, in the SVGs' own units. All
// nine files share these; re-measure if they're redrawn.
const MEDALLION = {
    center: { x: 299.54, y: 298.65 },
    edge: 287,                        // the outside of the outer line
    statsRing: { inner: 210, outer: 280 }, // tucked under the lines either side
    statsText: 245.5,                 // the middle of the stats ring
    gapRing: 207,                     // these two fill gaps: see drawStatsRing
    starRing: 111,
    // How far the lines that split the ring in half sit above the center
    leftBar: 4.21,
    rightBar: 6.21,
};

const COLORS = {
    navy: '#0d1532',
    red: '#c40c02',
    empty: '#6458a3',     // the part of each half circle not filled in
    scoreWedge: '#0a133b',
    winWedge: '#d3140a',
    white: '#fff',
    gap: '#f3e5d5',
    starRing: '#242425',
};

export function medallionLevel(quoteCount) {
    return LEVELS.findLastIndex(min => quoteCount >= min);
}

export function nextMedallionAt(quoteCount) {
    return LEVELS.find(min => min > quoteCount);
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`could not load ${src}`));
        img.src = src;
    });
}

// The outer ring's two half circles, each filling from the left: the average
// score over the top, the win % under the bottom. Both start and end behind
// the medallion's own dividing lines, which aren't quite level with its center.
// Drawn before the medallion, whose lines cover the edges.
function drawStatsRing(ctx, scoreFraction, winFraction) {
    const { statsRing: { inner, outer }, statsText, gapRing, starRing, leftBar, rightBar } = MEDALLION;
    const left = Math.PI + Math.asin(leftBar / statsText);
    const right = Math.PI * 2 - Math.asin(rightBar / statsText);
    const fill = (from, to, clockwise, color) => {
        ctx.beginPath();
        ctx.arc(0, 0, outer, from, to, !clockwise);
        ctx.arc(0, 0, inner, to, from, clockwise);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    };
    const part = fraction => Math.min(Math.max(fraction, 0), 1);

    // The medallions have two thin see-through gaps: one just inside the stats
    // ring, and a hairline under the dark circle around the star.
    const disc = (radius, color) => {
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    };
    disc(gapRing, COLORS.gap);
    disc(starRing, COLORS.starRing);

    fill(0, Math.PI * 2, true, COLORS.empty);
    if (part(scoreFraction)) {
        fill(left, left + (right - left) * part(scoreFraction), true, COLORS.scoreWedge);
    }
    if (part(winFraction)) {
        const bottomHalf = Math.PI * 2 - (right - left);
        fill(left, left - bottomHalf * part(winFraction), false, COLORS.winWedge);
    }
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

export async function createShareImage({ gamesPlayed, averageScore, winPercent, quoteCount, quoteTotal }, { onPage = false } = {}) {
    const level = medallionLevel(quoteCount);
    const layout = { ...LAYOUT, ...LEVEL_LAYOUT[level], ...(onPage && PAGE_LAYOUT) };
    const [background, thief, medallion] = await Promise.all([
        onPage ? null : loadImage('images/share/background.jpg'),
        loadImage('images/share/thief.png'),
        loadImage(`images/medallions/medallion-0${level + 1}.svg`),
        // Canvas text doesn't wait for web fonts the way page text does.
        document.fonts.load('100px Jomhuria'),
        document.fonts.load('400 44px "PT Sans Narrow"'),
        document.fonts.load('700 34px "PT Sans Narrow"'),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = onPage ? PAGE_HEIGHT : SIZE;
    const ctx = canvas.getContext('2d');

    if (background) ctx.drawImage(background, 0, 0, SIZE, SIZE);

    ctx.save();
    ctx.translate(layout.center.x, layout.center.y);

    // The stats ring, then the level's medallion on top
    ctx.save();
    ctx.scale(layout.medallionScale, layout.medallionScale);
    drawStatsRing(ctx, averageScore / MAX_SCORE, winPercent / 100);
    ctx.drawImage(medallion, -MEDALLION.center.x, -MEDALLION.center.y, 600, 600);

    ctx.fillStyle = COLORS.white;
    ctx.font = '700 42px "PT Sans Narrow", sans-serif';
    drawCircleText(ctx, `average ${Math.round(averageScore)} pts`, MEDALLION.statsText, hour(0));
    drawCircleText(ctx, `${winPercent}% wins`, MEDALLION.statsText, hour(6), { clockwise: false });

    // Games played, in the star. Smaller once it reaches five digits.
    const games = String(gamesPlayed);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${games.length > 4 ? 56 : 72}px "PT Sans Narrow", sans-serif`;
    ctx.fillText(games, 0, -13);
    ctx.font = '400 30px "PT Sans Narrow", sans-serif';
    ctx.fillText(gamesPlayed === 1 ? 'game' : 'games', 0, 36);
    ctx.restore();

    if (!onPage) {
        // Quote count around the upper right, web address along the bottom
        // Each is drawn with the middle of its letters on a circle, so that
        // circle is moved out by however far the letters reach toward the
        // medallion: below the middle for the quote count (its letters stand
        // outward), above it for the address (its letters stand inward).
        ctx.fillStyle = layout.curvedColor;
        ctx.font = layout.curvedFont;
        ctx.textBaseline = 'middle';
        const edge = MEDALLION.edge * layout.medallionScale + layout.textGap;
        const quotes = `${quoteCount} of ${quoteTotal} quotes collected`;
        drawCircleText(ctx, quotes, edge + ctx.measureText(quotes).actualBoundingBoxDescent,
            hour(layout.quotesStartHour), { align: 'start' });
        drawCircleText(ctx, WEB_ADDRESS, edge + ctx.measureText(WEB_ADDRESS).actualBoundingBoxAscent,
            hour(layout.addressStartHour), { clockwise: false, align: 'start' });
    }
    ctx.restore();

    // The thief in front of the medallion, then the title
    ctx.drawImage(thief, 0, 0, SIZE, SIZE);
    drawTitleWord(ctx, 'forty', layout.forty, COLORS.navy);
    drawTitleWord(ctx, 'thieves', layout.thieves, COLORS.red);

    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('could not make the PNG')), 'image/png');
    });
}
