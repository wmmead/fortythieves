// Import the game initialization function from game.js
import { initGame } from './game.js';
import { closeIntro } from './ui.js';
import { startMusic, initVolumeSlider } from './music.js';
import { initSfxToggle, unlockAudio } from './audio.js';
import { preloadCardImages } from './preload.js';
import { initResumeOverlay } from './resumeOverlay.js';
import { initShortcutHints } from './shortcutHints.js';
import { createBackground } from './background.js';
import { initAchievements } from './achievements.js';
import { initShare } from './share.js';
import { preventDoubleTapZoom } from './noDoubleTapZoom.js';

// iPad: no zooming on a fast double tap, from the intro screen onwards.
preventDoubleTapZoom();

// Animated background. Started at module scope rather than inside
// DOMContentLoaded so the sky is already there behind the intro overlay
// rather than appearing a beat later — a module script runs after parsing,
// so document.body exists by now.
//
// It mounts one fixed, z-index:-1 container that clips its own contents, so
// it can never add a scrollbar and never scrolls away from the board.
// Kept on window so it can be paused or inspected from the console.
window.background = createBackground();

// Wait for the DOM to be fully loaded, then wait for the player to click
// "Play Game" on the intro overlay before starting the game. Gating the deal
// (and the music) behind this click, rather than starting them on page load,
// means they play in response to a user gesture instead of being autoplay-blocked.
window.addEventListener('DOMContentLoaded', () => {
    initSfxToggle(); // live immediately — the intro switch is usable before "Play Game" is clicked
    initVolumeSlider(); // same for the volume slider
    initShortcutHints(); // labels the menu buttons with their keyboard shortcuts
    initAchievements(); // quote viewer on the achievements page
    initShare(); // share window
    const playButton = document.getElementById('play-game');
    if (!playButton) return;

    // Faded out (the same look/behavior as the greyed-out undo button) until
    // every card image has finished loading, so the deal doesn't have to
    // fetch them on demand — that's what caused the per-card loading lag on
    // a cold cache. The click listener isn't attached until then, either.
    playButton.classList.add('disabled');
    preloadCardImages().then(() => {
        playButton.classList.remove('disabled');
        playButton.addEventListener('click', async () => {
            unlockAudio();
            startMusic();
            initResumeOverlay(); // only armed once a game is actually under way
            await closeIntro();
            // Initialize the game, which sets the board and adds event listeners
            await initGame();
        }, { once: true });
    });
});
