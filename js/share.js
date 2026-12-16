/*
share.js — the "share your stats" window, and offering it at milestones (see
ROADMAP.md, Phase 2). The picture itself is drawn by shareImage.js.

The window opens from the menu, from the win screen, or by itself after a deal
when the player has reached a new number of games (GAME_MILESTONES) or a new
medallion. It shows the picture with up to four buttons: Share (the device's
own share sheet), Copy image, Copy text and Download. Buttons the browser
can't support are hidden. Share, Copy image and modern clipboard access exist
only on https pages, so on plain http only Copy text and Download appear.

The picture is made as soon as the window opens, not when a button is tapped:
Safari only allows sharing and copying straight after a tap, with nothing slow
in between. The buttons that need the picture stay greyed out until it's ready.

What has already been offered is saved in localStorage under OFFERS_KEY, as
{ games, level }, so each milestone is offered once. A stats reset clears it.

FUNCTIONS
- initShare(): wire up the window's buttons (on load).
- openShare(message): show the window, with a heading.
- closeShare(): hide it; no-op if already closed.
- isShareOpen(): true while the window is showing.
- maybeOfferShare(): open it if there's a new milestone (after a deal).
- resetShareOffers(): forget what has been offered (stats reset).
*/

import { createShareImage, medallionLevel } from './shareImage.js';
import { getLatestStats } from './ui.js';
import { getCollectedQuotes } from './quoteCollection.js';
import { QUOTES } from './quotes.js';

const WEB_URL = 'https://fortythieves.meaddesign.net';
const FILE_NAME = 'forty-thieves-stats.png';
const OFFERS_KEY = 'shareOffers';

// Games played at which sharing is offered; after the last one, every 100.
const GAME_MILESTONES = [5, 10, 25, 50, 75, 100];

let imageFile = null;  // the finished picture, as a File
let previewUrl = null;
let openCount = 0;     // tells a slow picture that its window has been replaced
let openedAt = 0;

const el = id => document.getElementById(id);

function shareStats() {
    return {
        ...getLatestStats(),
        quoteCount: getCollectedQuotes().length,
        quoteTotal: QUOTES.length,
    };
}

function shareText() {
    const s = shareStats();
    return `Forty Thieves: ${s.gamesPlayed} ${s.gamesPlayed === 1 ? 'game' : 'games'}`
        + ` · ${s.winPercent}% wins · avg ${Math.round(s.averageScore)}`
        + ` · ${s.quoteCount} of ${s.quoteTotal} quotes\n${WEB_URL}`;
}

/* ---------- milestones ---------- */

function gameMilestone(games) {
    if (games >= 100) return Math.floor(games / 100) * 100;
    return GAME_MILESTONES.findLast(m => games >= m) ?? 0;
}

function currentMilestones() {
    const { gamesPlayed, quoteCount } = shareStats();
    return { games: gameMilestone(gamesPlayed), level: medallionLevel(quoteCount) };
}

function readOffers() {
    try {
        const saved = JSON.parse(localStorage.getItem(OFFERS_KEY));
        return Number.isFinite(saved?.games) && Number.isFinite(saved?.level) ? saved : null;
    } catch {
        return null;
    }
}

function saveOffers() {
    localStorage.setItem(OFFERS_KEY, JSON.stringify(currentMilestones()));
}

export function resetShareOffers() {
    localStorage.removeItem(OFFERS_KEY);
}

// Something else is already in front of the board. The offer isn't marked as
// made, so it comes up after the next deal instead.
function isBusy() {
    return isShareOpen()
        || document.documentElement.classList.contains('achievements-open')
        || el('menu').classList.contains('open')
        || el('instructions').classList.contains('show')
        || el('confirm-overlay').classList.contains('show')
        || !el('resume').hidden;
}

export function maybeOfferShare() {
    const offered = readOffers();
    // First time here: someone who was already playing before sharing existed
    // starts from where they are, with no backlog of old milestones.
    if (!offered) {
        saveOffers();
        return;
    }
    const now = currentMilestones();
    const newLevel = now.level > offered.level;
    if (!newLevel && now.games <= offered.games) return;
    if (isBusy()) return;
    openShare(newLevel
        ? 'You earned a new medallion!'
        : `You’ve played ${now.games} games!`);
}

/* ---------- the window ---------- */

export function isShareOpen() {
    return !el('share').hidden;
}

function setStatus(message) {
    el('share-status').textContent = message;
}

// Greyed out, and ignored, until the picture is ready.
function setImageReady(ready) {
    ['share-send', 'share-copy-image', 'share-download'].forEach(id => {
        el(id).disabled = !ready;
        el(id).classList.toggle('disabled', !ready);
    });
}

function canShareFiles() {
    try {
        const test = new File([''], FILE_NAME, { type: 'image/png' });
        return !!navigator.share && !!navigator.canShare?.({ files: [test] });
    } catch {
        return false;
    }
}

export async function openShare(message = 'Share your stats') {
    const thisOpen = ++openCount;
    openedAt = performance.now();
    el('share-title').textContent = message;
    el('share').hidden = false;
    el('container').inert = true; // keep the keyboard out of the game behind it
    el('share-panel').focus({ preventScroll: true });
    // However it was opened, the player has now seen this milestone's picture.
    saveOffers();

    imageFile = null;
    setImageReady(false);
    setStatus('');
    el('share-preview').removeAttribute('src');
    try {
        const blob = await createShareImage(shareStats());
        if (thisOpen !== openCount) return;
        imageFile = new File([blob], FILE_NAME, { type: 'image/png' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(blob);
        el('share-preview').src = previewUrl;
        setImageReady(true);
    } catch (error) {
        console.error('share image:', error);
        if (thisOpen === openCount) setStatus('The image couldn’t be made. You can still copy the text.');
    }
}

export function closeShare() {
    if (!isShareOpen()) return;
    openCount++;
    // As on the achievements page: dropped rather than moved by script, which
    // would draw the browser's focus ring after a key press.
    document.activeElement?.blur();
    el('share').hidden = true;
    el('container').inert = false;
}

/* ---------- buttons ---------- */

async function sendShare() {
    if (!imageFile) return;
    try {
        await navigator.share({ files: [imageFile], text: shareText() });
    } catch (error) {
        if (error.name === 'AbortError') return; // the player closed the share sheet
        console.error('share:', error);
        setStatus('Sharing didn’t work here. Try copying or downloading instead.');
    }
}

async function copyImage() {
    if (!imageFile) return;
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageFile })]);
        setStatus('Image copied.');
    } catch (error) {
        console.error('copy image:', error);
        setStatus('The image couldn’t be copied. Try downloading it instead.');
    }
}

// The old way to copy, for plain http pages, which have no navigator.clipboard.
function copyTextFallback(text) {
    const box = document.createElement('textarea');
    box.value = text;
    box.readOnly = true; // no on-screen keyboard
    box.className = 'share-copy-box';
    el('share-panel').append(box);
    box.focus({ preventScroll: true });
    box.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    box.remove();
    if (!copied) throw new Error('copy command refused');
}

async function copyText() {
    const text = shareText();
    try {
        if (navigator.clipboard) await navigator.clipboard.writeText(text);
        else copyTextFallback(text);
        setStatus('Text copied.');
    } catch (error) {
        console.error('copy text:', error);
        setStatus('The text couldn’t be copied.');
    }
}

function download() {
    if (!imageFile) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = FILE_NAME;
    link.click();
}

export function initShare() {
    el('share-send').hidden = !canShareFiles();
    el('share-copy-image').hidden = !(navigator.clipboard?.write && window.ClipboardItem);

    el('share-send').addEventListener('click', sendShare);
    el('share-copy-image').addEventListener('click', copyImage);
    el('share-copy-text').addEventListener('click', copyText);
    el('share-download').addEventListener('click', download);
    el('share-close').addEventListener('click', closeShare);
    // A click on the dimmed area around the panel closes it too. Not straight
    // away: when the window opens by itself after a deal, the player may
    // already be tapping a card.
    el('share').addEventListener('click', e => {
        if (e.target === el('share') && performance.now() - openedAt > 600) closeShare();
    });
}
