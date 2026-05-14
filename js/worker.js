let allWords = [];
let wordLength = 5;

function feedback(guess, answer) {
  const result = Array(wordLength).fill('0');
  const remaining = {};

  for (let i = 0; i < wordLength; i++) {
    if (guess[i] === answer[i]) {
      result[i] = '2';
    } else {
      remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
    }
  }

  for (let i = 0; i < wordLength; i++) {
    if (result[i] === '2') continue;

    const ch = guess[i];
    if (remaining[ch] > 0) {
      result[i] = '1';
      remaining[ch]--;
    }
  }

  return result.join('');
}

const openingWordCache = {};

function bestOpeningWord(words) {
  if (openingWordCache[wordLength]) {
    return openingWordCache[wordLength];
  }

  const positionCounts = Array.from({ length: wordLength }, () => ({}));

  for (const word of words) {
    const seen = new Set();
    for (let i = 0; i < wordLength; i++) {
      const ch = word[i];
      if (!seen.has(ch)) {
        seen.add(ch);
        positionCounts[i][ch] = (positionCounts[i][ch] || 0) + 1;
      }
    }
  }

  const scored = words.map(word => {
    const seen = new Set();
    let score = 0;
    for (let i = 0; i < wordLength; i++) {
      const ch = word[i];
      if (!seen.has(ch)) {
        score += positionCounts[i][ch] || 0;
        seen.add(ch);
      }
    }
    return { score, word };
  });

  scored.sort((a, b) => b.score - a.score);
  openingWordCache[wordLength] = scored[0].word;
  return scored[0].word;
}

function heuristicScore(guess, candidates) {
  const partitions = {};

  for (const word of candidates) {
    const pat = feedback(guess, word);
    partitions[pat] = (partitions[pat] || 0) + 1;
  }

  const total = candidates.length;
  let worst = 0;

  for (const v of Object.values(partitions)) {
    worst = Math.max(worst, v);
  }

  return worst;
}

function entropyScore(guess, candidates) {
  const partitions = {};

  for (const word of candidates) {
    const pat = feedback(guess, word);
    partitions[pat] = (partitions[pat] || 0) + 1;
  }

  const total = candidates.length;
  let entropy = 0;

  for (const v of Object.values(partitions)) {
    const p = v / total;
    if (p > 0) entropy -= p * Math.log2(p);
  }

  return entropy;
}

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function bestGuessDeep(candidates) {
  if (candidates.length === 1) {
    return candidates[0];
  }

  if (candidates.length > 30) {
    return bestGuess(candidates);
  }

  const use3step = candidates.length < 10;

  const candidatesSet = new Set(candidates);

  let guessPool;
  if (candidates.length <= 100) {
    guessPool = candidates;
  } else {
    guessPool = shuffleArray(candidates).slice(0, 100);
  }

  const DICT_SAMPLE = 200;
  if (allWords.length > DICT_SAMPLE) {
    guessPool = guessPool.concat(shuffleArray(allWords).slice(0, DICT_SAMPLE));
  } else {
    guessPool = guessPool.concat(allWords);
  }

  let bestGuessWord = guessPool[0];
  let bestScore = [Infinity, Infinity, Infinity];

  for (const guess of guessPool) {
    const partitions = {};

    for (const word of candidates) {
      const pat = feedback(guess, word);
      if (!partitions[pat]) partitions[pat] = [];
      partitions[pat].push(word);
    }

    const partitionCount = Object.keys(partitions).length;
    let worstRemaining = 0;

    for (const partWords of Object.values(partitions)) {
      if (partWords.length === 1) {
        worstRemaining = Math.max(worstRemaining, 1);
      } else if (use3step) {
        let bestSubRemaining = Infinity;
        const subPool = partWords.length <= 100 ? partWords : shuffleArray(partWords).slice(0, 100);

        for (const subGuess of subPool) {
          const subPartitions = {};
          for (const w of partWords) {
            const pat2 = feedback(subGuess, w);
            if (!subPartitions[pat2]) subPartitions[pat2] = [];
            subPartitions[pat2].push(w);
          }

          let subRemaining = 0;
          for (const subWords of Object.values(subPartitions)) {
            if (subWords.length === 1) {
              subRemaining = Math.max(subRemaining, 1);
            } else {
              const nextBest = bestGuess(subWords);
              const subSubPartitions = {};
              for (const w of subWords) {
                const pat3 = feedback(nextBest, w);
                subSubPartitions[pat3] = (subSubPartitions[pat3] || 0) + 1;
              }
              subRemaining = Math.max(subRemaining, 1 + Math.max(...Object.values(subSubPartitions)));
            }
          }
          bestSubRemaining = Math.min(bestSubRemaining, subRemaining);
        }
        worstRemaining = Math.max(worstRemaining, bestSubRemaining);
      } else {
        const nextBest = bestGuess(partWords);
        const nextPartitions = {};
        for (const w of partWords) {
          const pat2 = feedback(nextBest, w);
          nextPartitions[pat2] = (nextPartitions[pat2] || 0) + 1;
        }
        const nextWorst = Math.max(...Object.values(nextPartitions));
        worstRemaining = Math.max(worstRemaining, 1 + nextWorst);
      }
    }

    const entropy = entropyScore(guess, candidates);
    const score = [-partitionCount, worstRemaining, entropy];

    if (score[0] < bestScore[0] ||
        (score[0] === bestScore[0] && score[1] < bestScore[1]) ||
        (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] > bestScore[2]) ||
        (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] === bestScore[2] && candidatesSet.has(guess) && !candidatesSet.has(bestGuessWord))) {
      bestScore = score;
      bestGuessWord = guess;
    }
  }

  return bestGuessWord;
}

function bestGuess(candidates) {
  if (candidates.length === 1) return candidates[0];

  const EXHAUSTIVE_THRESHOLD = 5000;
  const SAMPLE_SIZE = 300;
  let guessPool;

  if (allWords.length > SAMPLE_SIZE) {
    guessPool = shuffleArray(allWords).slice(0, SAMPLE_SIZE);

    const candidateSample = candidates.length > 50
      ? shuffleArray(candidates).slice(0, 50)
      : candidates;
    guessPool = guessPool.concat(candidateSample);
  } else {
    guessPool = allWords;
  }

  let best = null;
  let bestScore = [Infinity, -Infinity];
  const candidateSet = new Set(candidates);

  for (const guess of guessPool) {
    const worst = heuristicScore(guess, candidates);
    const entropy = entropyScore(guess, candidates);
    const isCandidate = candidateSet.has(guess);

    if (
      worst < bestScore[0] ||
      (worst === bestScore[0] && entropy > bestScore[1]) ||
      (worst === bestScore[0] && entropy === bestScore[1] && isCandidate && best !== null && !candidateSet.has(best))
    ) {
      bestScore = [worst, entropy];
      best = guess;
    }
  }

  return best ?? candidates[0];
}

self.onmessage = function(e) {
  const { type, words, candidates, length } = e.data;

  if (type === 'load_dict') {
    allWords = words;
    if (length) wordLength = length;
    return;
  }

  if (type === 'set_length') {
    wordLength = length;
    return;
  }

  if (type === 'init') {
    if (allWords.length === 0) return;

    const openingWord = bestOpeningWord(allWords);

    self.postMessage({
      type: 'opening_word',
      openingWord: openingWord,
      candidates: allWords
    });
    return;
  }

  if (type === 'submit') {
    const { guess, pattern, candidates } = e.data;

    const filtered = [];
    for (const word of candidates) {
      if (feedback(guess, word) === pattern) {
        filtered.push(word);
      }
    }

    const isSolved = pattern === '2'.repeat(wordLength) || filtered.length === 1;
    const isEmpty = filtered.length === 0;

    let nextGuess = null;
    if (!isEmpty) {
      nextGuess = filtered.length === 1 ? filtered[0] : bestGuessDeep(filtered);
    }

    self.postMessage({
      type: 'result',
      guess: guess,
      pattern: pattern,
      filteredCandidates: filtered,
      nextGuess: nextGuess,
      isSolved: isSolved,
      isEmpty: isEmpty
    });
    return;
  }
};