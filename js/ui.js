import { renderSource } from './achievements.js';
import { shuffledDeck, setSelectedCard, isValidTableauMove, isValidFoundationMove, getRefreshCost, olenMode, canUndo, canAutoComplete } from './game.js';
import { shakeElement } from './animation.js';
import { getGameStatistics } from './stats.js';
import { renderStatsGraph } from './statsGraph.js';
import { playErrorSound } from './audio.js';
/* global gsap */ // gsap is loaded as a global via the <script> tag in index.html

/*
================================================================================
UI Utility Module - Function Index and Descriptions
================================================================================

SECTION: DOM UTILITIES
----------------------
- getContainerById(id): Return DOM element by its ID.
- getClassElements(elClass): Return all elements with the specified class.
- moveCardElement(card, targetContainer): Move a card DOM element to a new container.
- createCardElement(suit, value): Create a card DOM element with the given suit and value.
- findCardInContainer(container, cardId): Find a card in a container by cardId.
- clearBoard(): Remove all cards from tableau, foundations, and discard pile.
- restoreDeck(elementId): Reset a given element to be the deck.
- handleEmptyDeckAndDiscard(deckArray, discard): Update deck display if both deck and discard are empty.
- setRefreshToEmpty(): Set the refresh deck area to an empty state.
- updateEmptyDeckState(): Mark the empty deck slot .auto-complete or .continue-player.
- setDeckRefresh(deckDiv): Set the deck as refreshable and update its cost.
- updateRefreshCost(): Rewrite the reset button's cost label from the current score.

SECTION: LAYOUT MANAGER
-----------------------
- setSectionHeights(): Dynamically set tableau section heights based on width and card count.
- updateCardPosition(card, container): Update card position based on its container (e.g., discard pile).
- setHeightOffset(element): Calculate a vertical offset in pixels for an element.
- stackCards(): Visually stack cards in tableau sections with staggered offsets.
- stackDiscard(): Lay out the discard pile as a staggered fan (horizontal desktop / vertical mobile).
- placeCardInDiscard(card): Place a card in the discard pile and set its position.

SECTION: VISUAL FEEDBACK
------------------------
- clearSelection(): Deselect all selected/candidate cards and remove highlights.
- deselectCards(): Remove selection and candidate classes from cards.
- highlightCandidateCard(card): Mark a card as a candidate for a move.
- highlightTableauTargets(card, sourceElement): Highlight valid tableau targets for a card.
- highlightFoundationTargets(card, foundations): Highlight valid foundation targets for a card.
- createTempCandidate(parentElement): Create and append a temporary candidate card.
- showError(message): takes a message and shows the error message then hides it after 3 seconds.
- hideErrorMessage(element): private function, hides the error message.
- switchClassAfterTransition(element, theClass): private function, resets the class after message is hidden

SECTION: GAME DISPLAY
---------------------
- updateDeckCounter(): Show or update the deck's remaining card counter.
- updateUndoButtonText(): Update the undo button label and enabled/disabled state.
- updateScoreDisplay(score): Update the displayed score.
- updateGameStatsInfo(): Redraws the header stats graphic from saved stats.
- updateEndGameStats(): Redraws the header stats graphic at the end of a game, including that game.
- resetGameStatsInfo(): Redraws the header stats graphic at zero after a stats reset.

SECTION: SCREEN MANAGER
-----------------------
- showWinScreen(): Display the win overlay.
- hideWinOverlay(): Hide the win overlay.
- blockUserInteraction(): Block user interaction with an invisible overlay.
- unblockUserInteraction(): Remove the interaction blocking overlay.
- handleDOMAfterMove(card, candidate, fromContainer, targetContainer): Update the DOM after a move, including card placement, selection clearing, and layout adjustments.
- openConfirmDialog(): Show the reset-stats confirmation dialog (shakes it, like showError).
- closeConfirmDialog(): Hide the reset-stats confirmation dialog.

================================================================================
*/

/* --------- DOM UTILITIES ----------- */

export function getContainerById(id) {
    return document.getElementById(id);
}

export function getClassElements(elClass){
    return document.querySelectorAll(`.${elClass}`);
}

export function moveCardElement(card, targetContainer) {
    targetContainer.appendChild(card);
}

export function createCardElement(suit, value) {
    const windowWidth = window.innerWidth;
    let directoryName = 'cards';
    if(windowWidth < 850){
        directoryName = 'cards-small';
    }
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('data-suit', suit);
    card.setAttribute('data-value', value);
    card.style.backgroundImage = `url('${directoryName}/${suit}${value}.png')`;
    return card;
}

export function findCardInContainer(container, cardId) {
    const [suit, ...valueArr] = cardId;
    const value = valueArr.join('');
    const cards = container.querySelectorAll(`.card[data-suit="${suit}"][data-value="${value}"]`);
    for (let i = cards.length - 1; i >= 0; i--) {
        if (cards[i].parentElement === container) return cards[i];
    }
    return null;
}

export function clearBoard(){
    document.querySelectorAll('section, .foundation, #discard').forEach(container => {
        while (container.firstChild) {
            container.removeChild(container.firstChild);
        }
    });
}

export function restoreDeck(elementId) {
    if (elementId) {
        elementId.id = 'deck';
        elementId.classList.remove('auto-complete', 'continue-player');
        elementId.textContent = '';
    }
}

export function handleEmptyDeckAndDiscard(deckArray, discard) {
    if (deckArray.length === 0 && discard.childElementCount === 0) {
        const deckDiv = document.getElementById('deck');
        if (deckDiv) {
            deckDiv.id = 'empty';
            deckDiv.textContent = '';
            updateEmptyDeckState();
        }
    }
}

export function setRefreshToEmpty(){
    const refreshDiv = document.getElementById('refresh');
        if (refreshDiv) {
            refreshDiv.id = 'empty';
            refreshDiv.textContent = '';
            updateEmptyDeckState();
        }
}

/**
 * The empty deck slot is a button, not just a placeholder: tapping it plays the
 * rest of the game out automatically, but only when that can actually finish the
 * board. Which of the two it is right now is carried as a class so the stylesheet
 * can show a different graphic for each state:
 *
 *   .auto-complete    — every remaining card can reach a foundation; tap to finish
 *   .continue-player  — some cards are still out of order; keep arranging by hand
 *
 * Cheap enough (a snapshot and a greedy simulation over at most 40 cards) to just
 * re-run after every move rather than trying to work out when it could have changed.
 */
export function updateEmptyDeckState() {
    const emptyDiv = document.getElementById('empty');
    if (!emptyDiv) return;
    const ready = canAutoComplete();
    emptyDiv.classList.toggle('auto-complete', ready);
    emptyDiv.classList.toggle('continue-player', !ready);
}

export function setDeckRefresh(deckDiv){
    deckDiv.id = 'refresh';
    deckDiv.classList.remove('auto-complete', 'continue-player');
    updateRefreshCost();
}

// The refresh cost depends on the score, so the reset button's label has to be
// rewritten whenever the score changes (cards moved to or from the foundations,
// or an undo of either). Does nothing unless the reset button is showing.
export function updateRefreshCost() {
    const refreshDiv = document.getElementById('refresh');
    if (!refreshDiv) return;
    refreshDiv.innerHTML = `<span>reset<br>(${getRefreshCost()} pts)</span>`;
}

export function updateCardImageDirectory(oldDir, newDir) {
  // Select all card elements
  const cards = document.querySelectorAll('.card');
  cards.forEach(card => {
    const style = card.getAttribute('style');
    if (style && style.includes(`url("` + oldDir + `/`)) {
      // Replace the directory name in the background-image url
      const newStyle = style.replace(
        `url("` + oldDir + `/`,
        `url("` + newDir + `/`
      );
      card.setAttribute('style', newStyle);
    }
  });
}

/* --------- LAYOUT MANAGER ----------- */

// Dynamically set the height of each tableau section based on its width and number of cards
export function setSectionHeights() {
    // Batch all layout reads before any writes so the browser only reflows once
    const sections = document.querySelectorAll('section');
    const heights = [];
    sections.forEach(section => {
        const sectionWidth = section.offsetWidth;
        const numCards = section.querySelectorAll('.card:not(.temp)').length;
        let height = sectionWidth * 1.452; // Base height for one card
        height += numCards * (sectionWidth * 0.3); // Add extra height for stacked cards
        heights.push(height);
    });
    sections.forEach((section, i) => {
        section.style.height = `${heights[i]}px`;
    });
}

export function updateCardPosition(card, container) {
    if (container.id === 'discard') {
        // Card returned to the discard pile (undo of a play). Re-flow the fan.
        stackDiscard();
    }
}

// Calculate a vertical offset (in pixels) based on the width of a given element
export function setHeightOffset(element) {
    const thisElement = document.querySelector(element);
    const elementWidth = thisElement.offsetWidth;
    const offsetPx = elementWidth * 0.05;
    return offsetPx;
}

// Visually stack cards in each tableau section with a staggered vertical offset
export function stackCards() {
    const stacks = document.querySelectorAll('section');
    // Measure a tableau card, not just the first card on the page: once a
    // foundation holds a card, that comes first, and on phones foundation
    // cards are bigger (4 columns instead of 5), which spread the stacks too
    // far and ran them out of their sections.
    const cardEl = document.querySelector('#tableau-container .card');
    if (!cardEl) return;
    const cardHeight = cardEl.offsetHeight;
    const staggerCards = cardHeight / 4;
    // Same for every card, so compute it once instead of per card (it forces a layout read)
    const heightOffset = setHeightOffset('#tableau-container section');
    stacks.forEach(stack => {
        const cards = stack.querySelectorAll('.card:not(.temp)');
        cards.forEach((card, i) => {
            card.style.top = `${(i * staggerCards) + heightOffset}px`;
        });
    });
}

// Fraction of a card that stays visible per slot in the staggered discard fan.
// ~0.25 yields room for about 30 cards across a full-width desktop layout.
const DISCARD_SLIVER = 0.25;

/**
 * Lay out the discard pile as a staggered fan so played cards stay visible.
 * Cards are positioned purely by their DOM index (the pile is strict LIFO, so
 * DOM order always equals play order). When the pile exceeds the capacity that
 * fits the available space, the oldest cards pile up at the first slot while the
 * newest `capacity` cards fan out; the last card is always fully exposed and is
 * the only one that paints on top (highest z-index) and is playable.
 * Horizontal (left offset) on desktop, vertical (top offset) on mobile.
 */
export function stackDiscard() {
    const discard = document.getElementById('discard');
    if (!discard) return;

    // Reference card size from a real tableau card (fallback to a section's width).
    let cardWidth, cardHeight;
    const sample = document.querySelector('section .card');
    const sampleSection = document.querySelector('#tableau-container section');
    if (sample) {
        cardWidth = sample.offsetWidth;
        cardHeight = sample.offsetHeight;
    } else {
        if (!sampleSection) return;
        cardWidth = sampleSection.offsetWidth * 0.9;
        cardHeight = cardWidth * 726 / 500;
    }

    // Match the tableau's inset: cards in a section sit at top/left 5% of the
    // section width, so the discard zone pads its fan by the same pixel amount.
    const pad = (sampleSection ? sampleSection.offsetWidth : cardWidth / 0.9) * 0.05;

    const vertical = window.matchMedia('(max-width: 490px)').matches;
    const cards = discard.querySelectorAll('.card');
    const total = cards.length;

    const cardSize = vertical ? cardHeight : cardWidth;
    // Vertical (mobile): the fan starts just below the deck (which shares the strip)
    // and runs down to the bottom of the #container, but never past the viewport
    // bottom. Horizontal (desktop) spans the element's width.
    let containerLength, fanTop = 0;
    if (vertical) {
        const discardTop = discard.getBoundingClientRect().top;
        const deckEl = document.getElementById('deck')
            || document.getElementById('refresh')
            || document.getElementById('empty');
        if (deckEl) {
            fanTop = Math.max(0, deckEl.getBoundingClientRect().bottom - discardTop + pad);
        }
        // Line the fan's background up with the second row of foundations,
        // which starts in the column beside it, unless that would overlap the
        // deck (and the deck's shadow).
        const secondRow = document.getElementById('f5');
        if (secondRow) {
            fanTop = Math.max(fanTop, secondRow.getBoundingClientRect().top - discardTop);
        }
        const container = document.getElementById('container');
        const bottomLimit = container
            ? Math.min(container.getBoundingClientRect().bottom, window.innerHeight)
            : window.innerHeight;
        containerLength = bottomLimit - discardTop - fanTop;
    } else {
        containerLength = discard.offsetWidth;
    }
    const stagger = cardSize * DISCARD_SLIVER;
    // Leave room for padding on both ends so the fan never touches the edges.
    const travel = Math.max(0, containerLength - cardSize - 2 * pad);
    const capacity = Math.max(1, Math.floor(travel / stagger) + 1);
    const overflow = Math.max(0, total - capacity);

    // Cross-axis inset: center the vertical fan in the strip; pad-align horizontally.
    const crossInset = vertical
        ? Math.max(pad, (discard.offsetWidth - cardWidth) / 2)
        : pad;

    cards.forEach((card, i) => {
        const slot = Math.max(0, i - overflow);
        const offset = (pad + slot * stagger) + 'px';
        card.style.width = cardWidth + 'px';
        card.style.height = cardHeight + 'px';
        card.style.left = vertical ? crossInset + 'px' : offset;
        card.style.top = vertical ? (fanTop + pad + slot * stagger) + 'px' : pad + 'px';
        card.style.zIndex = i + 1; // above the ::before background (z-index 0)
    });

    // Grow the translucent background (::before) to hug the fan plus padding on
    // every side. An empty pile still shows a single card-sized slot. The CSS
    // transition animates the size change, mirroring the tableau sections.
    const lastSlot = total > 0 ? Math.max(0, total - 1 - overflow) : 0;
    const fanLength = lastSlot * stagger + cardSize;
    if (vertical) {
        discard.style.height = ''; // let the grid control height; fan overflows below
        discard.style.setProperty('--fan-top', fanTop + 'px');
        discard.style.setProperty('--fan-w', cardWidth + 2 * pad + 'px');
        discard.style.setProperty('--fan-h', fanLength + 2 * pad + 'px');
    } else {
        discard.style.setProperty('--fan-top', '0px');
        discard.style.setProperty('--fan-w', fanLength + 2 * pad + 'px');
        discard.style.setProperty('--fan-h', cardHeight + 2 * pad + 'px');
        // Reserve the grid row: one card tall plus padding on top and bottom.
        discard.style.height = cardHeight + 2 * pad + 'px';
    }
}

export function placeCardInDiscard(card) {
    const discard = document.getElementById('discard');
    discard.appendChild(card);
    stackDiscard();
}

/* --------- VISUAL FEEDBACK ----------- */

// Deselects any selected or candidate cards and removes temporary highlights
export function clearSelection() {
    document.querySelectorAll('.card.selected').forEach(card => {
        card.classList.remove('selected');
        gsap.set(card, { scale: 1 });
    });
    document.querySelectorAll('.card.candidate').forEach(card => {
        card.classList.remove('candidate');
    });
    document.querySelectorAll('.card.temp').forEach(card => {
        card.remove();
    });
    setSelectedCard(null);
}

export function deselectCards() {
    document.querySelectorAll('.card.selected, .card.candidate').forEach(card => {
        card.classList.remove('selected', 'candidate');
        card.style.removeProperty("transform");
    });
}

export function highlightCandidateCard(card) {
    card.classList.add('candidate');
}

export function highlightTableauTargets(card, sourceElement) {
    const sections = document.querySelectorAll('section');
    sections.forEach(section => {
        if (section === sourceElement) return;
        const cards = section.querySelectorAll('.card:not(.temp)');
        if (cards.length === 0) {
            createTempCandidate(section);
        } else {
            const lastCard = cards[cards.length - 1];
            if (isValidTableauMove(card, lastCard)) {
                highlightCandidateCard(lastCard);
            }
        }
    });
}

export function highlightFoundationTargets(card, foundations) {
    const value = parseInt(card.getAttribute('data-value'), 10);
    foundations.forEach(foundation => {
        const cards = foundation.querySelectorAll('.card:not(.temp)');
        if (cards.length === 0) {
            if (value === 1) {
                createTempCandidate(foundation);
            }
        } else {
            const lastCard = cards[cards.length - 1];
            if (isValidFoundationMove(card, lastCard)) {
                highlightCandidateCard(lastCard);
            }
        }
    });
}

export function createTempCandidate(parentElement) {
    const tempCard = document.createElement('div');
    tempCard.className = 'card candidate temp';
    parentElement.appendChild(tempCard);
    return tempCard;
}

export function showError(message){
    const messageContainer = document.querySelector('#error-message');
    messageContainer.textContent = message;
    messageContainer.className = 'show';
    playErrorSound();
    shakeElement(messageContainer);
    setTimeout(function(){
        hideErrorMessage(messageContainer);
    }, 3000);
}

function hideErrorMessage(element){
    element.className = 'hide';
    switchClassAfterTransition(element, 'hide');
}

function switchClassAfterTransition(element, theClass) {
  element.addEventListener('transitionend', function(){
    element.className = theClass;
  }, {once: true});
}

/* --------- GAME DISPLAY ----------- */

// Display or update the counter showing the number of cards left in the deck
export function updateDeckCounter() {
    const deckCounter = document.getElementById('deck-counter');
    const deckDiv = document.getElementById('deck');
    if (!deckDiv) return;

    if (!deckCounter) {
        // Create the counter if it doesn't exist
        const counter = document.createElement('div');
        counter.id = 'deck-counter';
        const deckCount = document.createTextNode(shuffledDeck.length);
        counter.appendChild(deckCount);
        deckDiv.appendChild(counter);
    } else {
        deckCounter.textContent = shuffledDeck.length;
    }
}

export function updateUndoButtonText() {
    const undoBtn = document.getElementById('undo');
    if (undoBtn) {
        // The button may carry a keyboard-shortcut span (js/shortcutHints.js),
        // in which case its wording lives in .btn-label — writing the whole
        // button's textContent here would throw the hint away with it.
        const label = undoBtn.querySelector('.btn-label');
        if (label) {
            label.textContent = 'undo last move';
        } else {
            undoBtn.textContent = 'undo last move';
        }
        undoBtn.classList.toggle('disabled', !canUndo());
    }
}
export function updateScoreDisplay(score) {
    document.getElementById('score').textContent = score;
    updateRefreshCost();
}

// Most recent stats rendered to the graph; used by the win screen on small viewports
let latestStats = { averageScore: 0, winPercent: 0, gamesPlayed: 0 };

// The same numbers for the share picture (js/share.js).
export function getLatestStats() {
    return latestStats;
}

function refreshStatsGraph(gamesPlayed, averageScore, gamesWon) {
    const winPercent = gamesPlayed > 0 ? Math.round((gamesWon / gamesPlayed) * 100) : 0;
    latestStats = { averageScore, winPercent, gamesPlayed };
    renderStatsGraph(document.getElementById('statsgraph'), latestStats, 'hdr-');
}

// The stats graphic in the header is the only place stats are shown now; the
// text copy that used to sit in the menu was removed as a duplicate.
export function updateGameStatsInfo(){
    const currentGameStats = getGameStatistics();
    refreshStatsGraph(currentGameStats.gamesPlayed, currentGameStats.averageScore, currentGameStats.gamesWon);
}

export function updateEndGameStats(numOfGames, numWins, average){
    refreshStatsGraph(numOfGames, average, numWins);
}

export function resetGameStatsInfo(){
    refreshStatsGraph(0, 0, 0);
}

/* --------- SCREEN MANAGER ----------- */

// Shows the win overlay by updating the win div's class.
// Shows the end-of-game message where the tableau was. Two kinds:
// - 'win' (all 728 points): the quote earned (award from awardQuote(),
//   { quote, isNew }), labelled as a new achievement only if it's new.
// - 'clear' (foundations built, points lost): just the message.
// Both use the same layout: heading across the top, then the quote (if any)
// with the achievements and new game buttons beside it.
export function showWinScreen( winType, award = null ) {
    const tableau = document.querySelector('#tableau-container');
    tableau.className = 'win-container';

    const win = document.createElement('div');
    win.id = 'win';
    win.className = 'pop';

    const heading = document.createElement('h2');
    if (winType === 'clear') {
        heading.textContent = 'You built the foundations, but the thieves stole some of your points.';
    } else if (award && !award.isNew) {
        heading.textContent = 'You won and captured all the points. This quote is already in your collection.';
    } else {
        heading.textContent = 'You won and captured all the points. New achievement unlocked!';
    }

    const body = document.createElement('div');
    body.className = 'win-body';
    if (award) {
        const figure = document.createElement('figure');
        figure.className = 'win-quote';
        const text = document.createElement('blockquote');
        text.textContent = `\u201C${award.quote.text}\u201D`;
        const source = document.createElement('figcaption');
        renderSource(source, award.quote); // "— Author, source"
        figure.append(text, source);
        body.append(figure);
    }
    // Achievements, share and new game, side by side. The achievements button
    // is handled with the menu's achievements item in events.js.
    const buttons = document.createElement('div');
    buttons.className = 'win-buttons';
    const achievements = document.createElement('a');
    achievements.href = '#';
    achievements.className = 'achievements-link action-bttn center-text';
    achievements.textContent = 'achievements';
    const newGame = document.createElement('a');
    newGame.href = '#';
    newGame.className = 'newgame action-bttn center-text';
    newGame.textContent = 'new game';
    // Opens the share window (events.js), like the menu's item.
    const share = document.createElement('a');
    share.href = '#';
    share.className = 'share-link action-bttn center-text';
    share.textContent = 'share your stats';
    buttons.append(achievements, share, newGame);
    body.append(buttons);

    win.append(heading, body);
    tableau.replaceChildren(win);

    // On small screens the header stats graphic is hidden, so show it in the win screen instead
    if (window.matchMedia('(max-width: 660px)').matches) {
        const graphDiv = document.createElement('div');
        graphDiv.id = 'win-statsgraph';
        document.getElementById('win').appendChild(graphDiv);
        renderStatsGraph(graphDiv, latestStats, 'win-');
    }
}

export function resetMain(){
    const tableau = document.querySelector('#tableau-container');
    tableau.removeAttribute('class');
    tableau.innerHTML = `<section id="s1"></section>
            <section id="s2"></section>
            <section id="s3"></section>
            <section id="s4"></section>
            <section id="s5"></section>
            <section id="s6"></section>
            <section id="s7"></section>
            <section id="s8"></section>
            <section id="s9"></section>
            <section id="s10"></section>`;
}

// Call this before dealing. Styled in styles.css (#interaction-blocker): it
// covers the board but sits below the menu, the instructions popup and the
// confirm dialog, so those stay usable mid-deal.
export function blockUserInteraction() {
    let blocker = document.getElementById('interaction-blocker');
    if (!blocker) {
        blocker = document.createElement('div');
        blocker.id = 'interaction-blocker';
        document.body.appendChild(blocker);
    }
}

// Greys out the menu's "new game" button while a deal is running. Clicking it
// is already ignored then (see isDealing() in events.js); this makes that
// visible. Scoped to #menu so the win screen's .newgame buttons are untouched.
export function setNewGameEnabled(enabled) {
    document.querySelectorAll('#menu .newgame').forEach(btn => {
        btn.classList.toggle('disabled', !enabled);
        btn.setAttribute('aria-disabled', String(!enabled));
    });
}

export function unblockUserInteraction() {
    const blocker = document.getElementById('interaction-blocker');
    //if (blocker) blocker.style.display = 'none';
    if (blocker){
        document.querySelector('body').removeChild(blocker);
    }
}

export function handleDOMAfterMove(card, candidate, fromContainer, targetContainer) {
    // Handle discard pile and refresh deck
    const leavingDiscard = fromContainer.id === 'discard';
    if (leavingDiscard) {
        const discard = document.getElementById('discard');
        if (discard.childElementCount === 1) {
            const deckDiv = document.getElementById('refresh');
            if (deckDiv) {
                deckDiv.id = 'empty';
                deckDiv.textContent = '';
            }
        }
    }

    targetContainer.appendChild(card);

    // Clear the discard fan's inline sizing so the card resumes normal styling in its new home.
    if (leavingDiscard) {
        card.style.width = '';
        card.style.height = '';
        card.style.left = '';
        card.style.top = '';
        card.style.zIndex = '';
    }

    const isFoundation = targetContainer.classList.contains('foundation');
    const isDiscard = targetContainer.id === 'discard';
    if (isFoundation || isDiscard) {
        card.style.top = setHeightOffset('.foundation') + 'px';
    }

    clearSelection();
    stackCards();
    setSectionHeights();
    if (leavingDiscard) {
        stackDiscard();
    }

    if (candidate.classList.contains('temp')) {
        candidate.remove();
    }

    // Every move can change whether the board is finishable, so refresh the
    // empty deck slot's state. No-ops until the deck and discard are both gone.
    updateEmptyDeckState();
}

export function toggleMenu() {
    const menu = document.querySelector('#menu');
    if(menu.className == 'open'){
        menu.className = 'close';
    } else {
        menu.className = 'open';
    }
}

export function closeMenu() {
    const menu = document.querySelector('#menu');
    menu.className = 'close';
}

// Reset-stats confirmation dialog: same box styling as showError's message,
// but persistent (no auto-hide) with OK/Cancel buttons handled by the caller.
export function openConfirmDialog() {
    const overlay = document.getElementById('confirm-overlay');
    const dialog = document.getElementById('confirm-dialog');
    if (!overlay || !dialog) return;
    overlay.classList.add('show');
    playErrorSound();
    shakeElement(dialog);
}

export function closeConfirmDialog() {
    const overlay = document.getElementById('confirm-overlay');
    if (overlay) overlay.classList.remove('show');
}

// localStorage flag recording that the player has seen the how-to-play instructions.
const INSTRUCTIONS_SEEN_KEY = 'instructionsSeen';

export function openInstructions() {
    const el = document.getElementById('instructions');
    if (!el) return;
    el.style.display = 'flex'; // header + scrolling body column; see #instructions in styles.css
    void el.offsetWidth; // force a reflow so the opacity transition runs from 0
    el.classList.add('show');
}

export function closeInstructions() {
    const el = document.getElementById('instructions');
    if (!el || !el.classList.contains('show')) return; // ignore if not open
    el.classList.remove('show');
    // Let the opacity fade-out play before hiding; skip the hide if it was reopened mid-fade.
    el.addEventListener('transitionend', () => {
        if (!el.classList.contains('show')) el.style.display = 'none';
    }, { once: true });
    // Remember the player has seen the instructions so they don't auto-open again.
    localStorage.setItem(INSTRUCTIONS_SEEN_KEY, 'true');
}

// First visit only: auto-open the instructions a couple of seconds after the deal
// finishes. Once the player closes them (which sets the flag), this never fires again.
export function maybeAutoShowInstructions() {
    if (localStorage.getItem(INSTRUCTIONS_SEEN_KEY)) return;
    setTimeout(openInstructions, 2000);
}

// Fades out the pre-game intro overlay (.fadeout, 500ms) and reveals the game
// container once the fade finishes. Resolves so the caller can then deal the
// tableau — the deal is gated behind this user click so the first sound effect
// isn't blocked by the browser's autoplay policy.
export function closeIntro() {
    return new Promise((resolve) => {
        const intro = document.getElementById('intro');
        const container = document.getElementById('container');
        if (!intro || !container) {
            resolve();
            return;
        }
        intro.addEventListener('transitionend', () => {
            intro.style.display = 'none';
            container.classList.remove('pre-game');
            resolve();
        }, { once: true });
        intro.classList.add('fadeout');
    });
}

export function olenModeDisplay(){
    if(olenMode){
        document.querySelector('#olenmode').textContent = "Olen mode";
    } else {
        document.querySelector('#olenmode').textContent = "";
    }
}