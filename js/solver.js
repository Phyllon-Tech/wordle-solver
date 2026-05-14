const wordLengthSelect = document.getElementById('word-length');
const feedbackTilesContainer = document.getElementById('feedback-tiles-container');
const feedbackHintEl = document.getElementById('feedback-hint');
const candidateCountEl = document.getElementById('candidate-count');
const candidatesEl = document.getElementById('candidates');
const submitBtn = document.getElementById('submit-feedback');
const newGameBtn = document.getElementById('new-game');
const undoBtn = document.getElementById('undo-btn');

const boardEl = document.getElementById('board');
const boardToggleCheckbox = document.getElementById('board-toggle-checkbox');

const maxGuesses = 6;
const workerTimeout = 30000;
const candidateToggleThreshold = 25;

const STATE_ORDER = ['absent', 'present', 'correct'];
const STATE_VALUES = { absent: '0', present: '1', correct: '2' };
const STATE_LABELS = { absent: 'Absent', present: 'Present', correct: 'Correct' };

let feedbackStates = [];
let guesses = [];

let worker = null;
let workerInitPromise = null;

async function createWorkerFromFile() {
  const response = await fetch('js/worker.js');
  if (!response.ok) throw new Error(`Failed to load worker (HTTP ${response.status})`);
  const code = await response.text();
  const blob = new Blob([code], { type: 'application/javascript' });
  return new Worker(URL.createObjectURL(blob));
}

function ensureWorker() {
  if (!workerInitPromise) {
    workerInitPromise = createWorkerFromFile().then(w => {
      worker = w;
      setupWorkerHandlers();
    }).catch(err => {
      showError('Failed to load solver engine. Try opening via HTTP server instead of file://', false);
      throw err;
    });
  }
  return workerInitPromise;
}

let wordLength = 5;
let candidates = [];
let suggestedGuess = '';
let isLoading = false;
let isSolved = false;
let currentRow = 0;
let showAllCandidates = false;
let workerTimeoutId = null;
let dictionaryLoaded = false;
let stateHistory = [];
let isFirstLoad = true;
const FRAME_TRACE_CLEANUP_MS = 1300;


const errorBanner = document.getElementById('error-banner');
const errorMessage = document.getElementById('error-message');
const dismissErrorBtn = document.getElementById('dismiss-error');

function showError(message, canDismiss = true) {
  errorMessage.textContent = message;
  errorBanner.classList.remove('hidden');
  dismissErrorBtn.style.display = canDismiss ? 'block' : 'none';
}

function hideError() {
  errorBanner.classList.add('hidden');
}

dismissErrorBtn.addEventListener('click', hideError);

function initBoard() {
  boardEl.innerHTML = '';
  for (let i = 0; i < maxGuesses; i++) {
    const row = document.createElement('div');
    row.className = 'row';
    for (let j = 0; j < wordLength; j++) {
      const wrapper = document.createElement('span');
      wrapper.className = 'tile-trace frame-trace';
      const tile = document.createElement('div');
      tile.className = 'tile frame-fade';
      tile.id = `tile-${i}-${j}`;
      wrapper.appendChild(tile);
      row.appendChild(wrapper);
    }
    boardEl.appendChild(row);
  }
}

function initFeedbackTiles(guessWord) {
  feedbackTilesContainer.innerHTML = '';
  feedbackStates = Array(wordLength).fill('absent');

  for (let i = 0; i < wordLength; i++) {
    const wrapper = document.createElement('span');
    wrapper.className = 'tile-trace frame-trace';
    const tile = document.createElement('div');
    tile.className = 'feedback-tile absent frame-fade';
    tile.textContent = guessWord ? guessWord[i].toUpperCase() : '';
    tile.dataset.index = i;
    tile.setAttribute('role', 'button');
    tile.setAttribute('tabindex', '0');
    tile.setAttribute('aria-label', `Letter position ${i + 1}, click to cycle`);
    tile.addEventListener('click', () => cycleTile(i));
    tile.addEventListener('keydown', (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        cycleTile(i);
      } else if (e.key === 'ArrowLeft' && i > 0) {
        feedbackTilesContainer.children[i - 1].firstElementChild.focus();
      } else if (e.key === 'ArrowRight' && i < wordLength - 1) {
        feedbackTilesContainer.children[i + 1].firstElementChild.focus();
      }
    });

    wrapper.appendChild(tile);
    feedbackTilesContainer.appendChild(wrapper);
  }
}

function cycleTile(index) {
  const currentIndex = STATE_ORDER.indexOf(feedbackStates[index]);
  const nextIndex = (currentIndex + 1) % 3;
  feedbackStates[index] = STATE_ORDER[nextIndex];
  updateTileDisplay(index);
  updateSubmitButton();
}

function updateTileDisplay(index) {
  const tile = feedbackTilesContainer.children[index].firstElementChild;
  tile.className = 'feedback-tile ' + feedbackStates[index] + ' frame-fade';
}

function getCurrentPattern() {
  return feedbackStates.map(s => STATE_VALUES[s]).join('');
}

function updateSubmitButton() {
  submitBtn.disabled = isLoading || !dictionaryLoaded;
}

function updateUndoButton() {
  undoBtn.disabled = stateHistory.length === 0 || isLoading;
}

function saveState() {
  stateHistory.push({
    candidates: [...candidates],
    suggestedGuess: suggestedGuess,
    currentRow: currentRow,
    isSolved: isSolved,
    guesses: [...guesses],
    showAllCandidates: showAllCandidates,
  });
  updateUndoButton();
}

function undoLast() {
  if (stateHistory.length === 0 || isLoading) return;
  hideError();
  const state = stateHistory.pop();

  candidates = state.candidates;
  suggestedGuess = state.suggestedGuess;
  currentRow = state.currentRow;
  isSolved = state.isSolved;
  guesses = state.guesses;
  showAllCandidates = state.showAllCandidates;

  for (let r = currentRow; r < maxGuesses; r++) {
    const row = boardEl.children[r];
    if (!row) break;
    for (const wrapper of row.children) {
      const tile = wrapper.firstElementChild;
      tile.textContent = '';
      tile.className = 'tile frame-fade';
    }
  }

  initFeedbackTiles(suggestedGuess || '');
  updateCandidateCount();
  displayCandidates(candidates);
  updateSubmitButton();
  updateUndoButton();

  if (!isSolved) {
    feedbackHintEl.textContent = 'Click tiles to mark feedback';
  }
}

function updateBoard(guess, pattern) {
  const rowIndex = currentRow;
  if (rowIndex < 0 || rowIndex >= maxGuesses) return;
  for (let i = 0; i < wordLength; i++) {
    const tile = document.getElementById(`tile-${rowIndex}-${i}`);
    if (!tile) continue;
    tile.textContent = guess[i].toUpperCase();
    tile.classList.add('filled');

    const stateClass = pattern[i] === '2' ? 'correct' :
                       pattern[i] === '1' ? 'present' : 'absent';
    tile.classList.add(stateClass);
  }
}

function displayCandidates(words) {
  candidatesEl.innerHTML = '';

  if (words.length <= candidateToggleThreshold || showAllCandidates) {
    words.forEach(w => {
      const span = document.createElement('span');
      span.className = 'candidate';
      span.textContent = w.toUpperCase();
      candidatesEl.appendChild(span);
    });
  } else {
    const count = document.createElement('span');
    count.className = 'candidate-count';
    count.textContent = `${words.length} candidates`;
    candidatesEl.appendChild(count);
  }

  if (words.length > candidateToggleThreshold) {
    const btn = document.createElement('button');
    btn.className = 'toggle-btn';
    btn.textContent = showAllCandidates
      ? `Show less (${words.length} total)`
      : `Show all ${words.length} candidates`;
    btn.addEventListener('click', () => {
      showAllCandidates = !showAllCandidates;
      candidatesEl.classList.toggle('expanded', showAllCandidates);
      displayCandidates(words);
    });
    candidatesEl.appendChild(btn);
  }
}

function updateCandidateCount() {
  candidateCountEl.textContent = candidates.length;
}

function setLoading(loading, message = null) {
  isLoading = loading;
  if (loading) {
    submitBtn.textContent = message || 'Computing...';
    submitBtn.disabled = true;
  } else {
    submitBtn.textContent = 'Submit';
    updateSubmitButton();
  }
  updateUndoButton();
}

function clearWorkerTimeout() {
  if (workerTimeoutId) {
    clearTimeout(workerTimeoutId);
    workerTimeoutId = null;
  }
}

function startWorkerTimeout() {
  clearWorkerTimeout();
  workerTimeoutId = setTimeout(() => {
    setLoading(false);
    showError('Solver took too long. Try a simpler game or reset.', true);
    worker.terminate();
    workerInitPromise = null;
    setTimeout(async () => {
      try {
        const w = await createWorkerFromFile();
        worker = w;
        setupWorkerHandlers();
      } catch (e) {
        showError('Failed to restart solver.', true);
      }
    }, 100);
  }, workerTimeout);
}

function setupWorkerHandlers() {
  worker.onmessage = function(e) {
    clearWorkerTimeout();
    setLoading(false);

    const data = e.data;

    if (data.type === 'opening_word') {
      candidates = data.candidates;
      suggestedGuess = data.openingWord;
      dictionaryLoaded = true;
      initBoard();
      initFeedbackTiles(data.openingWord);
      updateCandidateCount();
      updateSubmitButton();

      if (isFirstLoad) {
        isFirstLoad = false;
        initFrameTrace();
        prepareFrameTraceSurfaces();
        setTimeout(() => {
          requestAnimationFrame(() => {
            document.body.style.visibility = 'visible';
            document.body.classList.add('is-load');
            setTimeout(() => {
              document.body.classList.remove('is-load');
              document.body.classList.add('has-loaded');
            }, FRAME_TRACE_CLEANUP_MS);
          });
        }, 700);
      }
      return;
    }

    if (data.type === 'result') {
      updateGameState({
        guess: data.guess,
        pattern: data.pattern,
        filteredCandidates: data.filteredCandidates,
        nextGuess: data.nextGuess,
        isSolved: data.isSolved,
        isEmpty: data.isEmpty
      });
      return;
    }
  };

  worker.onerror = function(e) {
    clearWorkerTimeout();
    setLoading(false);
    showError('Solver crashed. Please start a new game.', true);
    console.error('Worker error:', e);
  };
}

function initFrameTrace() {
  const controls = document.querySelector('.controls');
  if (!controls) return;
  if (controls.querySelector('.frame-corner--tl')) return;
  const tl = document.createElement('span');
  tl.className = 'frame-corner--tl';
  const br = document.createElement('span');
  br.className = 'frame-corner--br';
  controls.prepend(tl);
  controls.appendChild(br);
}

function prepareFrameTraceSurfaces() {
  const els = document.querySelectorAll('.frame-trace-surface, .frame-panel');

  // Panels have their real styles overridden to transparent by CSS.
  // Temporarily add has-loaded so getComputedStyle reads the real values.
  document.body.classList.add('has-loaded');

  // Force synchronous style recalc + cache
  els.forEach(el => { void el.offsetHeight; });
  els.forEach(cacheFrameTraceSurface);

  document.body.classList.remove('has-loaded');
}

function cacheFrameTraceSurface(el) {
  const cs = getComputedStyle(el);
  el.style.setProperty('--ft-color', cs.color);
  el.style.setProperty('--ft-bg', cs.backgroundColor);
  el.style.setProperty('--ft-bt', cs.borderTopColor);
  el.style.setProperty('--ft-br', cs.borderRightColor);
  el.style.setProperty('--ft-bb', cs.borderBottomColor);
  el.style.setProperty('--ft-bl', cs.borderLeftColor);
  el.style.setProperty(
    '--ft-shadow',
    cs.boxShadow === 'none' ? '0 0 0 0 rgba(0, 0, 0, 0)' : cs.boxShadow
  );
}

function showNoMatch() {
  feedbackHintEl.textContent = 'No matching words found';
}

function showNextGuess(guess) {
  initFeedbackTiles(guess);
}

function updateGameState(data) {
  candidates = data.filteredCandidates;
  suggestedGuess = data.nextGuess;

  updateBoard(data.guess, data.pattern);
  currentRow++;
  updateCandidateCount();

  if (data.isSolved) {
    isSolved = true;
    submitBtn.disabled = true;

    if (data.filteredCandidates.length === 1 && data.nextGuess) {
      if (data.pattern !== '2'.repeat(wordLength)) {
        updateBoard(data.nextGuess, '2'.repeat(wordLength));
        currentRow++;
      }
      initFeedbackTiles(data.nextGuess);
      feedbackStates = Array(wordLength).fill('correct');
      for (let i = 0; i < wordLength; i++) {
        updateTileDisplay(i);
      }
    }
    feedbackHintEl.textContent = 'Solved!';
    candidatesEl.innerHTML = '';
  } else if (data.isEmpty) {
    showNoMatch();
    candidatesEl.innerHTML = '';
  } else {
    showNextGuess(data.nextGuess);
    displayCandidates(candidates);
  }
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    e.preventDefault();
    undoLast();
  }
});

feedbackTilesContainer.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitBtn.click();
  }
});

submitBtn.addEventListener('click', function() {
  if (isSolved) {
    showError('Puzzle already solved. Start a new game.', true);
    return;
  }

  if (guesses.length >= maxGuesses) {
    showError('Max guesses reached. Start a new game.', true);
    return;
  }

  if (!suggestedGuess || !dictionaryLoaded) {
    showError('No suggested guess available. Loading dictionary...', true);
    return;
  }

  if (!suggestedGuess || suggestedGuess.length !== wordLength) {
    showError('Invalid suggested guess. Please start a new game.', true);
    return;
  }

  const pattern = getCurrentPattern();

  saveState();
  guesses.push(suggestedGuess);

  setLoading(true, 'Computing...');
  startWorkerTimeout();

  worker.postMessage({
    type: 'submit',
    guess: suggestedGuess,
    pattern: pattern,
    candidates: candidates
  });
});

function startNewGame() {
  hideError();
  stateHistory = [];
  guesses = [];
  suggestedGuess = '';
  isSolved = false;
  currentRow = 0;
  isLoading = false;
  feedbackHintEl.textContent = 'Click tiles to mark feedback';
  initFeedbackTiles();
  candidatesEl.innerHTML = '';
  showAllCandidates = false;
  dictionaryLoaded = false;
  document.querySelector('.container').dataset.length = wordLength;
  initBoard();
  setLoading(true, 'Loading...');
  loadDictionary();
}

undoBtn.addEventListener('click', undoLast);

boardToggleCheckbox.addEventListener('change', function() {
  boardEl.classList.toggle('visible', this.checked);
});

newGameBtn.addEventListener('click', startNewGame);

wordLengthSelect.addEventListener('change', function() {
  wordLength = parseInt(this.value);
  startNewGame();
});

function loadDictionary() {
  const words = DICTIONARY[wordLength] || [];
  if (words.length === 0) {
    setLoading(false);
    showError(`No words found for length ${wordLength}.`, false);
    candidateCountEl.textContent = '0';
    dictionaryLoaded = false;
    updateSubmitButton();
    return;
  }

  worker.postMessage({ type: 'load_dict', words: words, length: wordLength });
  worker.postMessage({ type: 'set_length', length: wordLength });

  initBoard();
  worker.postMessage({ type: 'init' });
  startWorkerTimeout();

  candidateCountEl.textContent = words.length;
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    await ensureWorker();
    startNewGame();
  } catch (e) {
    // Error already shown by ensureWorker
  }
});

