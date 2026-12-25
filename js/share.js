/*
share.js — the "share your stats" window, and offering it at milestones (see
ROADMAP.md, Phase 2). The picture itself is drawn by shareImage.js.

The window opens from the menu, from the win screen, or by itself after a deal
when the player has reached a new number of games (GAME_MILESTONES) or a new
medallion. It shows the picture with two buttons: Share (the device's own
share sheet, with the picture and a line of text with the web address) and a
copy icon (copies the picture). Either is hidden where the browser can't do
it; with no share sheet, the copy icon gets a label. Both need an https page:
on plain http the window says to hold or right-click the picture instead.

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
let noButtons = false; // neither button works here (plain http, old browsers)

// What's left when a browser can't share or copy: its own menu on the picture.
const FALLBACK_HINT = 'Hold your finger on the picture, or right-click it, to copy or save it.';
let previewUrl = null;
let openCount = 0;     // tells a slow picture that its window has been replaced
let openedAt = 0;

const el = id => document.getElementById(id);

// Also used by the medallion on the achievements page.
export function shareStats() {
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
    ['share-send', 'share-copy'].forEach(id => {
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
    setStatus(noButtons ? FALLBACK_HINT : '');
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
        if (thisOpen === openCount) setStatus('The image couldn’t be made.');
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
        setStatus('Sharing didn’t work here. Try copying the image instead.');
    }
}

async function copyImage() {
    if (!imageFile) return;
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': imageFile })]);
        setStatus('Image copied.');
    } catch (error) {
        console.error('copy image:', error);
        setStatus(`The image couldn’t be copied. ${FALLBACK_HINT}`);
    }
}

export function initShare() {
    const canShare = canShareFiles();
    const canCopy = !!(navigator.clipboard?.write && window.ClipboardItem);
    el('share-send').hidden = !canShare;
    el('share-copy').hidden = !canCopy;
    el('share-copy').classList.toggle('solo', canCopy && !canShare);
    noButtons = !canShare && !canCopy;

    el('share-send').addEventListener('click', sendShare);
    el('share-copy').addEventListener('click', copyImage);
    el('share-close').addEventListener('click', closeShare);
    // As on the achievements page: a mouse click doesn't focus the buttons,
    // so no focus ring is left around them. Tabbing to them still does.
    el('share-buttons').addEventListener('mousedown', e => {
        if (e.target.closest('button')) e.preventDefault();
    });
    // A click on the dimmed area around the panel closes it too. Not straight
    // away: when the window opens by itself after a deal, the player may
    // already be tapping a card.
    el('share').addEventListener('click', e => {
        if (e.target === el('share') && performance.now() - openedAt > 600) closeShare();
    });
}
