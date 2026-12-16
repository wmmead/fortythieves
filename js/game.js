// Import UI update functions for card stacking, layout, and deck counter
import { stackCards, setSectionHeights, createCardElement, blockUserInteraction, unblockUserInteraction, setDeckRefresh, setRefreshToEmpty, restoreDeck, clearBoard, updateUndoButtonText, updateDeckCounter, getContainerById, getClassElements, findCardInContainer, moveCardElement, updateCardPosition, stackDiscard, showError, updateScoreDisplay, showWinScreen, resetMain, updateGameStatsInfo, updateEndGameStats, closeMenu, maybeAutoShowInstructions, updateEmptyDeckState, setNewGameEnabled } from './ui.js';
import { getCardMoveDelta, animateCardMove, animateMoveFrom } from './animation.js';
import { setupEventListeners } from './events.js';
import { createNewGameRecord, updateCurrentGameStats, deleteZeroMoveRecords, getGameStatistics } from './stats.js';
import { playFullDealSound, playUndoSound, playWinSound, playFinishNoWinSound } from './audio.js';
import { awardQuote } from './quoteCollection.js';
import { refreshAchievements } from './achievements.js';
import { maybeOfferShare } from './share.js';

/*
================================================================================
Game Logic Module - Section and Function Index
================================================================================

MODULE-LEVEL VARIABLES & CONSTANTS
----------------------------------
- statsDisplayFlag: Used to determine whether stats shown in the window are from the database or from the calulation
- foundations: NodeList of all foundation containers.
- deckDepleted: Boolean flag indicating if the deck is empty.
- moveHistory: Array tracking all moves made in the game.
- shuffledDeck: Array representing the current shuffled deck.
- selectedCard: Currently selected card (or null).
- score: Current player score.
- undoUsed: True when the single free undo has been spent (re-armed by the next move or draw).
- cardValues: Array of all card identifiers for two decks.

INITIALIZATION & SETUP
----------------------
- initGame(): Set up the initial game state, deal cards, and attach event listeners.
- setSelectedCard(value): Set the currently selected card.
- startNewGame(): Reset the game state, reshuffle, clear the board, and restart UI.

DECK MANAGEMENT
---------------
- shuffleDeck(deck): Shuffle a deck array using the Fisher-Yates algorithm.
- getShuffledDeck(): Return the current shuffled deck array.
- setDeckDepleted(value): Set the deckDepleted flag.
- distributeCards(deck): Deal 40 cards to tableau sections with animation and update layout.
- getNextCardFromDeck(): Draw and return the next card object from the deck.
- handleDeckDepletion(discard): Handle UI and state when the deck is depleted.
- refillDeckFromDiscard(discard, deckArray): Move all cards from discard back into the deck array.

MOVE HANDLING & VALIDATION
--------------------------
- isValidTableauMove(card, targetCard): Validate if a move to a tableau is legal.
- isValidFoundationMove(card, targetCard): Validate if a move to a foundation is legal.
- canAutoComplete(): Simulate foundation-only play; true if it would empty the tableau.
- recordDrawMove(cardId): Record a move from deck to discard in move history.
- recordMove(card, fromContainer, targetContainer): Record a generic card move in move history.
- handleMoveHistory(action, move): Add, undo, or peek at move history.

UNDO & REDO OPERATIONS
----------------------
- undoBoardMove(): Undo the last board move, animate and update UI.
- undoDiscardMove(): Undo the last discard move, restore card to deck.
- consumeUndo(): Spend the single free undo; fails if it was already used.
- canUndo(): Returns true if an undo is currently possible (history, undo available, game not over).

SCORING & GAME PROGRESSION
--------------------------
- handleScoringAndWin(card, fromContainer, targetContainer): Update score for moves and check for win.
- addScore(points): Add points to the score and update display.
- subtractScore(points): Subtract points from the score and update display.
- deductFoundationScore(card): Internal helper to subtract score for foundation undo.
- lastGameData(): gets the data from the last, most current game
- checkWinCondition(): Check if the win condition is met (all foundations end with a King).
- setStatsDisplayFlag(): exported helper function for setting the statsDisplayFlag variable
- getStatsDisplayFlagValue(): exported function for getting the statsDisplayFlag variable.

DECK REFRESH & COST MANAGEMENT
------------------------------
- calcullateDeckRefreshCost() Calculates the refresh cost based on the number of points left available
- getRefreshCost(): Return the current cost to refresh the deck.

================================================================================
*/


/* ============================================================================
   MODULE-LEVEL VARIABLES & CONSTANTS
============================================================================ */

const foundations = getClassElements('foundation');
export let olenMode = false;
let statsDisplayFlag = false;
let gameOver = false;
export let deckDepleted = false;
export const moveHistory = [];
export let shuffledDeck = [];
export let selectedCard = null;
export let score = 0;
// The free undo: only the most recent action can be undone. Once spent, undo
// stays disabled until the player draws a card or moves a card again.
let undoUsed = false;
// Full list of card identifiers for two standard decks (104 cards)
const cardValues = [
    'c1', 'd1', 'h1', 's1', 
    'c2', 'd2', 'h2', 's2', 
    'c3', 'd3', 'h3', 's3', 
    'c4', 'd4', 'h4', 's4', 
    'c5', 'd5', 'h5', 's5',
    'c6', 'd6', 'h6', 's6',
    'c7', 'd7', 'h7', 's7',
    'c8', 'd8', 'h8', 's8',
    'c9', 'd9', 'h9', 's9',
    'c10', 'd10', 'h10', 's10',
    'c11',  'd11',  'h11',  's11',
    'c12',  'd12',  'h12',  's12',
    'c13',  'd13',  'h13',  's13',
    'c1', 'd1', 'h1', 's1', 
    'c2', 'd2', 'h2', 's2', 
    'c3', 'd3', 'h3', 's3', 
    'c4', 'd4', 'h4', 's4', 
    'c5', 'd5', 'h5', 's5',
    'c6', 'd6', 'h6', 's6',
    'c7', 'd7', 'h7', 's7',
    'c8', 'd8', 'h8', 's8',
    'c9', 'd9', 'h9', 's9',
    'c10', 'd10', 'h10', 's10',
    'c11',  'd11',  'h11',  's11',
    'c12',  'd12',  'h12',  's12',
    'c13',  'd13',  'h13',  's13'
];

/* ============================================================================
   INITIALIZATION & SETUP
============================================================================ */
// True while cards are being dealt. The pointer routes into startNewGame() are
// already covered by the interaction blocker, but a keydown listener doesn't
// care about an overlay, so the keyboard shortcut could start a second deal on
// top of a running one. That's worse than the doubled deal sound it announced
// itself with: distributeCards() shift()s cards off shuffledDeck, and
// startNewGame() refills that same array in place, so a second call mid-deal
// leaves the first loop pulling from the refilled deck into a board the second
// call has already cleared — 40 cards split across two interleaved loops.
let dealing = false;

export function isDealing() {
    return dealing;
}

export async function initGame() {
    // Held for the first deal too, so the menu's "new game" button and its
    // keyboard shortcut can't start a second deal on top of this one.
    dealing = true;
    setNewGameEnabled(false);
    // Listeners go on before the deal, not after, so the menu (sound
    // controls, instructions, reset stats) works during the first deal just
    // as it does during later ones. The blocker keeps the board itself
    // untouchable until the cards are down, same as in startNewGame().
    setupEventListeners();
    blockUserInteraction();
    let dealt = false;
    try {
        updateUndoButtonText();
        // Stats go up with the board, before the deal, as in startNewGame(),
        // rather than appearing only once the last card lands.
        deleteZeroMoveRecords();
        // The new record has to exist before the stats are drawn. Stats skip
        // whichever game currentGameId names (the one in progress), and on a
        // fresh load that id still points at the last game of the previous
        // visit, which would leave that game out of the numbers until the next
        // redraw. No moves can happen during the deal, so creating it early
        // is safe.
        createNewGameRecord();
        updateGameStatsInfo();
        await distributeCards(shuffledDeck);
        updateDeckCounter();
        stackDiscard(); // size the (empty) discard zone now that card dimensions are known
        maybeAutoShowInstructions(); // first-visit only: opens 2s after the deal completes
        dealt = true;
    } finally {
        dealing = false;
        setNewGameEnabled(true);
        unblockUserInteraction();
    }
    // Offer to share at a milestone, now that the cards are down.
    if (dealt) maybeOfferShare();
}

export function setSelectedCard(value) {
    selectedCard = value;
}

export async function startNewGame() {
    // Never deal on top of a deal already in progress (see `dealing` above).
    if (dealing) return;
    dealing = true;
    // Close the menu as the deal starts. The blocker below only covers the
    // board, so the menu can be reopened mid-deal for the sound controls,
    // instructions or reset stats; "new game" is greyed out until it's done.
    closeMenu();
    setNewGameEnabled(false);
    // block interaction with the board while the deck is dealt
    blockUserInteraction();
    let dealt = false;
    try {
        resetMain();
        // Clear all tableau sections, foundations, and discard pile
        clearBoard();
        // Shrink the discard background to the empty (one-card) size right away, so it
        // animates down immediately instead of staying full-width through the deal.
        stackDiscard();
        // Create a completely new shuffled deck from the original cardValues
        const newDeck = shuffleDeck(cardValues);
        shuffledDeck.length = 0;
        shuffledDeck.push(...newDeck);
        // Reset deckDepleted flag
        setDeckDepleted(false);
        // Reset deck and discard containers
        const deckDiv = getContainerById('deck') || getContainerById('refresh') || getContainerById('empty');
        restoreDeck(deckDiv)
        // determine what is shown in the stats window
        if(statsDisplayFlag){
            const mostRecentGame = lastGameData();
            updateEndGameStats(mostRecentGame.gamesPlayed, mostRecentGame.gamesWon, mostRecentGame.averageScore);
        } else {
            updateGameStatsInfo();
        }
        setStatsDisplayFlag(false);
        deleteZeroMoveRecords();
        // reset score and undo state to zero
        score = 0;
        moveHistory.length = 0;
        undoUsed = false;
        gameOver = false;
        updateUndoButtonText();
        // update score display
        updateScoreDisplay(score);
        // Deal new cards and reinitialize UI
        await distributeCards(shuffledDeck);
        updateDeckCounter();
        stackDiscard(); // re-size the (now empty) discard zone for the fresh board
        createNewGameRecord();
        // Redrawn now that the new game is the current one: a game abandoned
        // partway was still "current" (and so left out) when the stats were
        // drawn above.
        updateGameStatsInfo();
        dealt = true;
    } finally {
        // In the finally so a failure mid-deal can't leave the board
        // permanently covered by the blocker with the flag stuck on.
        dealing = false;
        setNewGameEnabled(true);
        unblockUserInteraction();
    }
    // Offer to share at a milestone, now that the cards are down.
    if (dealt) maybeOfferShare();
}

/* ============================================================================
   DECK MANAGEMENT
============================================================================ */

// Shuffle the provided deck using Fisher-Yates algorithm and return a new array
export function shuffleDeck(deck) {
    const shuffled = [...deck];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
}

// Initialize the shuffledDeck at module load
shuffledDeck = shuffleDeck(cardValues);

export function getShuffledDeck(){
    return shuffledDeck;
}

export function setDeckDepleted(value) {
    deckDepleted = value;
}

// Deal 40 cards to the tableau sections, updating UI after each card (with animation delay)
export async function distributeCards(deck) {
    playFullDealSound();
    const sections = document.querySelectorAll('section');
    const numSections = sections.length;
    for (let i = 0; i < 40; i++) {
        const cardStr = deck.shift();
        if (!cardStr) {
            // Stop dealing if no more cards
            break;
        }
        const suit = cardStr.charAt(0);
        const value = cardStr.substring(1);
        const sectionIndex = i % numSections;
        sections[sectionIndex].appendChild(createCardElement(suit, value));
        stackCards();
        setSectionHeights();
        await new Promise(resolve => setTimeout(resolve, 200));
    }
}

export function getNextCardFromDeck() {
    const cardStr = shuffledDeck.shift();
    if (!cardStr) return null;
    const suit = cardStr.charAt(0);
    const value = cardStr.substring(1);
    return { suit, value, cardStr };
}

export function handleDeckDepletion(discard) {
    const deckDiv = document.getElementById('deck');
    if (deckDiv) {
        setDeckRefresh(deckDiv);
    }
    setDeckDepleted(true);
    // Edge case: discard is empty
    if (discard.childElementCount === 0) {
        setRefreshToEmpty();
    }
}

export function refillDeckFromDiscard(discard, deckArray) {
    const cards = discard.querySelectorAll('.card');
    // The deck should already be empty when this runs, but keep anything still in
    // it (after the discard cards) rather than silently deleting it from the game.
    const remaining = deckArray.splice(0);
    cards.forEach(card => {
        const suit = card.getAttribute('data-suit');
        const value = card.getAttribute('data-value');
        deckArray.push(suit + value);
        card.remove();
    });
    deckArray.push(...remaining);
}

/* ============================================================================
   MOVE HANDLING & VALIDATION
============================================================================ */
export function isValidTableauMove(card, targetCard) {
    const suit = card.getAttribute('data-suit');
    const value = parseInt(card.getAttribute('data-value'), 10);
    const targetSuit = targetCard.getAttribute('data-suit');
    const targetValue = parseInt(targetCard.getAttribute('data-value'), 10);
    return suit === targetSuit && value === targetValue - 1;
}

export function isValidFoundationMove(card, targetCard) {
    const suit = card.getAttribute('data-suit');
    const value = parseInt(card.getAttribute('data-value'), 10);
    const targetSuit = targetCard.getAttribute('data-suit');
    const targetValue = parseInt(targetCard.getAttribute('data-value'), 10);
    return suit === targetSuit && value === targetValue + 1;
}

/**
 * Could every card still on the tableau reach a foundation, using foundation
 * moves alone? This is what the empty-deck tap is offered on: once the deck and
 * the discard are both gone the only moves that score are tableau -> foundation,
 * so if this is true the game can be played out to a finish with no judgement
 * left to exercise, and if it's false the player still has tableau arranging to
 * do first.
 *
 * Pure simulation over a snapshot — it moves no cards and touches no DOM. Greedy
 * order is safe to decide this with: a foundation move only ever raises a pile's
 * top card and uncovers the card beneath it, so it can never take away a move
 * that was available before, and the foundations aren't assigned to suits, so it
 * never matters which of two equivalent piles a card goes to. If any sequence of
 * foundation moves clears the board, the greedy one does.
 */
export function canAutoComplete() {
    const sections = [...document.querySelectorAll('section')].map(section =>
        [...section.querySelectorAll('.card:not(.temp)')].map(readCard)
    );
    // Each foundation reduced to just its top card (or null when it's empty).
    const piles = [...foundations].map(foundation => {
        const cards = foundation.querySelectorAll('.card:not(.temp)');
        return cards.length ? readCard(cards[cards.length - 1]) : null;
    });

    let moved = true;
    while (moved) {
        moved = false;
        for (const section of sections) {
            const card = section[section.length - 1];
            if (!card) continue;
            const pile = piles.findIndex(top => foundationAccepts(card, top));
            if (pile === -1) continue;
            piles[pile] = section.pop();
            moved = true;
        }
    }
    return sections.every(section => section.length === 0);
}

// A card element reduced to the two values the simulation cares about.
function readCard(card) {
    return {
        suit: card.getAttribute('data-suit'),
        value: parseInt(card.getAttribute('data-value'), 10)
    };
}

// Same rule as isValidFoundationMove, against a plain object instead of an
// element, and with the empty-foundation case (an ace) folded in.
function foundationAccepts(card, top) {
    if (!top) return card.value === 1;
    return card.suit === top.suit && card.value === top.value + 1;
}

export function recordDrawMove(cardId) {
    handleMoveHistory('add', {
        cardId,
        from: 'deck',
        to: 'discard'
    });
    undoUsed = false; // drawing a card re-arms the free undo
    updateUndoButtonText();
}

export function recordMove(card, fromContainer, targetContainer) {
    const move = {
        cardId: card.getAttribute('data-suit') + card.getAttribute('data-value'),
        from: fromContainer.id,
        to: targetContainer.id
    };
    handleMoveHistory('add', move);
    updateCurrentGameStats(score);
    undoUsed = false; // moving a card re-arms the free undo
    updateUndoButtonText();
}

/**
 * Handles move history updates.
 * @param {'add'|'undo'} action - Whether to add a move or undo the last move.
 * @param {Object} [move] - The move object to add (required if action is 'add').
 * @returns {Object|undefined} The undone move if action is 'undo', otherwise undefined.
 */
export function handleMoveHistory(action, move) {
    if (action === 'add' && move) {
        moveHistory.push(move);
    } else if (action === 'undo') {
        const undoneMove = moveHistory.pop();
        return undoneMove;
    } else if (action === 'peek') {
        return moveHistory.length > 0 ? moveHistory[moveHistory.length - 1] : undefined;
    }
}

/* ============================================================================
   UNDO & REDO OPERATIONS
============================================================================ */
export function undoBoardMove() {
    // Validate the move can actually be undone before charging the player
    const lastMove = handleMoveHistory('peek');
    if (!lastMove) return;

    const fromContainer = getContainerById(lastMove.from);
    const toContainer = getContainerById(lastMove.to);
    if (!fromContainer || !toContainer) {
        console.warn('Undo failed: container not found.', lastMove);
        return;
    }

    const card = findCardInContainer(toContainer, lastMove.cardId);
    if (!card) {
        console.warn('Undo failed: card not found in expected container.', lastMove);
        return;
    }

    if (!consumeUndo()) return;
    handleMoveHistory('undo');

    if (toContainer.classList.contains('foundation')) {
        deductFoundationScore(card);
    }

    playUndoSound();

    if (fromContainer.id === 'discard') {
        // Undo back into the discard fan: place the card in its real slot first,
        // then fly it in from its old spot so it lands exactly there (no snap).
        const firstRect = card.getBoundingClientRect();
        moveCardElement(card, fromContainer);
        updateCardPosition(card, fromContainer); // appends + stackDiscard -> final slot
        stackCards();
        setSectionHeights();
        // Playing the discard's last card empties it and turns the deck slot into
        // #empty; putting that card back has to turn it into #refresh again, or the
        // player is left unable to buy the deck back and looking at a slot offering
        // to finish a game that still has a card in the discard.
        const emptyDiv = getContainerById('empty');
        if (emptyDiv) setDeckRefresh(emptyDiv);
        const lastRect = card.getBoundingClientRect();
        animateMoveFrom(card, firstRect.left - lastRect.left, firstRect.top - lastRect.top);
        return;
    }

    const { deltaX, deltaY } = getCardMoveDelta(card, fromContainer);
    animateCardMove(card, deltaX, deltaY, () => {
        moveCardElement(card, fromContainer);
        updateCardPosition(card, fromContainer);
        stackCards();
        setSectionHeights();
        updateEmptyDeckState();
    });
}

export function undoDiscardMove() {
    // Validate the draw can actually be undone before spending the free undo
    const lastMove = handleMoveHistory('peek');
    if (!lastMove) return;

    const discard = getContainerById('discard');
    if (!discard) {
        console.warn('Undo failed: discard pile not found.', lastMove);
        return;
    }
    // The top card in the discard pile should be the one to move back
    const card = findCardInContainer(discard, lastMove.cardId);
    if (!card) {
        console.warn('Undo failed: card not found in discard pile.', lastMove);
        return;
    }

    if (!consumeUndo()) return; // Only proceed if the free undo was available
    handleMoveHistory('undo');
    playUndoSound();
    // Remove card from discard and put it back on top of the deck (data only, not animated)
    discard.removeChild(card);
    shuffledDeck.unshift(lastMove.cardId); // Put card string back on top of deck
    // Re-flow the staggered discard fan now that a card has been pulled back to the deck
    stackDiscard();

    // Un-drawing the deck's last card: drawing it turned the slot into #refresh,
    // so it has to become #deck again. Left as #refresh, the card is back in
    // shuffledDeck but can't be drawn, and tapping reset wipes it out of the deck.
    const refreshDiv = getContainerById('refresh');
    if (refreshDiv) restoreDeck(refreshDiv);
    setDeckDepleted(false);
    updateDeckCounter();
}

// Undo is free, but only the last action can be undone: once spent it stays
// unavailable until the player draws or moves a card again.
function consumeUndo() {
    if (undoUsed) {
        showError('You can only undo your last move. Draw or move a card first.');
        return false; // Indicate failure
    }
    undoUsed = true;
    updateUndoButtonText();
    return true; // Indicate success
}

/* ============================================================================
   SCORING & GAME PROGRESSION
============================================================================ */
export function handleScoringAndWin(card, fromContainer, targetContainer) {
    const isFoundation = targetContainer.classList.contains('foundation');
    const fromIsFoundation = fromContainer.classList.contains('foundation');
    const cardValue = parseInt(card.getAttribute('data-value'), 10);

    // Add to score if card is placed on a foundation
    if (isFoundation) {
        addScore(cardValue);
    }

    // Subtract from score if card is moved FROM a foundation, whether to a
    // tableau section or to the other foundation of the same suit — a
    // foundation-to-foundation move must net zero, not award points again.
    // Adding before subtracting keeps the score from dipping below zero
    // (subtractScore clamps at 0) on a foundation-to-foundation move.
    if (fromIsFoundation) {
        subtractScore(cardValue);
    }

    // Only check for the win once the score for this move is fully settled
    if (isFoundation) {
        checkWinCondition();
    }
}

export function addScore(points) {
    score += points;
    updateScoreDisplay(score);
    updateUndoButtonText();
}

export function subtractScore(points) {
    score -= points;
    if (score < 0) score = 0;
    updateScoreDisplay(score);
    updateUndoButtonText();
}

export function getCurrentScore(score){
    return score;
}

export function setScore(value){
    score = value;
}

function deductFoundationScore(card) {
    const cardValue = parseInt(card.getAttribute('data-value'), 10);
    subtractScore(cardValue);
}

function lastGameData(){
    const currentGameStats = getGameStatistics();
    const numOfGames = currentGameStats.gamesPlayed;
    const updatedGameCount = numOfGames + 1;
    const average = currentGameStats.averageScore;
    const newAverage = (numOfGames * average + score) / (updatedGameCount);
    // Round newAverage to two decimal places
    const roundedAverage = Number(newAverage.toFixed(2));

    const numWins = currentGameStats.gamesWon;
    let newWinCount = numWins;
    if (score == 728) {
        newWinCount++;
    }
    return {
        gamesPlayed: updatedGameCount,
        averageScore: roundedAverage,
        gamesWon: newWinCount
    };
}

function checkWinCondition() {
    for (const foundation of foundations) {
        const cards = foundation.querySelectorAll('.card:not(.temp)');
        if (cards.length === 0) return; // Not enough cards
        const lastCard = cards[cards.length - 1];
        if (parseInt(lastCard.getAttribute('data-value')) !== 13) return; // Not a King
    }
    // All foundations end with a King
    gameOver = true;
    updateUndoButtonText();

    const mostRecentGame = lastGameData();
    updateEndGameStats(mostRecentGame.gamesPlayed, mostRecentGame.gamesWon, mostRecentGame.averageScore);

    let winType;
    let award = null;
    if( score == 728 ){
        winType = 'win';
        // A full-points win earns a quote (new, or one already collected).
        // The achievements page is refreshed to show it next time it opens.
        award = awardQuote();
        refreshAchievements(award.quote.id);
        playWinSound();
    } else {
        winType = 'clear';
        playFinishNoWinSound();
    }
    // changes the message in the win screen based on the type of win
    showWinScreen(winType, award);
    setStatsDisplayFlag(true);
}

export function setStatsDisplayFlag(value){
    statsDisplayFlag = value;
}

export function getStatsDisplayFlagValue(){
    return statsDisplayFlag;
}

/* ============================================================================
   DECK REFRESH & COST MANAGEMENT
============================================================================ */

function calcullateDeckRefreshCost(score) {
  // Subtract the score from the 728 total possible points
  let difference = 728 - score;
  // Multiply the result by 0.25
  let finalValue = Math.ceil(difference * 0.25);
  return finalValue;
}

// True only when there is a move to undo, the free undo hasn't been spent, and the game is still in progress
export function canUndo() {
    return moveHistory.length > 0 && !undoUsed && !gameOver;
}

export function getRefreshCost(){
    const cost = calcullateDeckRefreshCost(score);
    return cost;
}

export function setOlenMode(value) {
    olenMode = value;
}

