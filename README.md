# Wordle Solver

A client-side Wordle solver supporting word lengths 4–7. Built by [Phyllon Tech](https://phyllon.tech).

## How it works

The solver uses a combination of strategies to find optimal guesses:

- **Position-frequency scoring** for the opening word — picks the word whose letters appear most often in their respective positions across the dictionary
- **Minimax with entropy tie-breaking** for intermediate guesses — minimizes the worst-case remaining candidates and uses information gain as a secondary metric
- **Multi-step lookahead** when few candidates remain — simulates 2–3 moves ahead to minimize worst-case depth

All computation runs in a **Web Worker** so the UI stays responsive.

## Usage

Run a local HTTP server (opening `index.html` directly via `file://` won't work because the solver fetches a Web Worker via `fetch`):

```sh
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in a browser.

1. Select your word length (4–7).
3. The solver suggests the best opening word.
4. After each guess, click the feedback tiles to mark each letter as **absent** (gray), **present** (yellow), or **correct** (green), then click **Submit**.
5. Repeat until solved.

## Project structure

- `index.html` — app shell with particle-field background
- `solver.js` — UI logic and inline worker code
- `worker.js` — standalone solver worker (unused; solver.js inlines its own worker)
- `dictionary.js` — word lists keyed by length
- `style.css` — layout and typography
- `phyllon.css` — Phyllon brand theme (frame traces, glow panels, particle effects)
