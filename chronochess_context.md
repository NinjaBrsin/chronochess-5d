# ChronoChess 5D — Master Project Specification & AI Context Prompt

> **Purpose of this Document:** Feed this complete Markdown specification into Gemini (or any AI coding assistant inside Firebase Studio / Cursor / VS Code) so it has full architectural context, exact game rules, data structures, AI search algorithms, performance optimizations, and starter code to continue building **ChronoChess 5D** without missing details.

---

## 1. Project Overview & Product Vision

- **Official Project Name:** **ChronoChess 5D** (100% original branding)
- **Core Objective:** Build a complete, playable, browser-based **5D Multiverse Chess game** featuring a **dual-difficulty AI opponent** and a **real-time AI Coach / Gameplay Assistant**, hosted directly on **GitHub Pages** (`https://ninjabrsin.github.io/chronochess-5d/`).
- **Web-First Standalone Architecture:** Everything—the 4-axis multiverse rules referee, legal move generator, AI search engine, and interactive multi-timeline UI—runs natively inside the client's web browser via **Rust compiled to WebAssembly (WASM)** + **Next.js**. There is zero reliance on Python servers, GPU training, OCR, or desktop overlays.

### Target Features & Game Modes
1. **Playable 5D Multiverse Sandbox & Local 2-Player:** Interactive grid of boards across `(Timeline, Turn)` coordinates with click-to-select, cross-timeline legal move highlighting, move history, and undo/redo.
2. **Dual-Mode AI Opponent (Rust WASM Engine):**
   - **Mode 1 — Casual / Average Human:** Shallow Alpha-Beta search depth (`depth = 1..2` plies) with slight evaluation noise/randomness among top candidate moves so it plays like an average human and occasionally misses deep cross-timeline traps.
   - **Mode 2 — Tactical / Hard:** Deeper Iterative Deepening Alpha-Beta search (`depth = 3..4` plies, time-budgeted ~1.5–2.5s via Web Worker) utilizing full multiverse threat detection.
3. **Built-in AI Gameplay Assistant ("Coach / Hint Mode"):**
   - Reuses the exact same Rust AI search engine (`get_best_moves(top_n = 3)`) on the human player's turn.
   - Displays a real-time **Multiverse Evaluation Bar**, **Top-3 Candidate Moves** across timelines/turns, **Cross-Timeline Threat Alerts** (highlighting enemy pieces in the past or parallel timelines threatening a King), and plain-English tactical explanations.

### Developer Profile & Environment
- **Developer Workflow:** AI-first code generation; developer focuses on architecture, testing, and integration.
- **IDE:** **GitHub Codespaces** / **Google Antigravity** (local + cloud Git workflow).
- **Deployment Target:** **GitHub Pages** (static Next.js export via `.github/workflows/deploy.yml`).

---

## 2. Intellectual Property & DMCA Safety Guidelines

To prevent any copyright or trademark conflicts with commercial 5D chess titles (such as *5D Chess With Multiverse Time Travel* by Conor Petersen / Thunkspace):
- **Mechanics vs. Expression:** Mathematical rules and multi-axis movement mechanics are not copyrightable, **provided all creative expression is 100% original**.
- **Strict Enforcement Rules:**
  1. **Original Branding:** Always use **ChronoChess 5D** (or similar original naming). Never use trademarked commercial titles, logos, or marketing copy.
  2. **100% Original Code & Assets:** Write every line of Rust and TypeScript from scratch. Never copy, decompile, or reuse sprites, textures, sound effects, or rulebook text from commercial games.
  3. **Open-Source Visuals:** Use standard Unicode chess glyphs (`♔♕♖♗♘♙♚♛♜♝♞♟`), custom geometric SVG pieces, or MIT/CC0-licensed piece sets (e.g., Cburnett SVGs).
  4. **Original UI Layout:** Use a clean, modern dark-mode Tailwind CSS interface with a custom timeline navigator and AI Coach sidebar.

---

## 3. Why Rust + WebAssembly (WASM) Instead of Neural Networks / Stockfish

1. **Why Not Stockfish?** Stockfish uses 64-bit bitboards hardcoded for a single static 8×8 2D board and NNUE weights trained solely on 2D patterns. It cannot represent dynamic timeline branching, historical board states, or parallel checkmates.
2. **Why Not Neural Networks (PyTorch / Colab)?** A 5D multiverse board dynamically spawns new timelines, breaking fixed-tensor neural inputs and requiring 15–40+ hours of multi-session GPU training.
3. **Why Rust + WASM Wins:**
   - **Zero Server Costs:** Vercel serverless functions have strict execution timeouts. Compiling Rust to WASM runs the referee and AI tree search at near-native speed on the player's CPU.
   - **Deterministic Accuracy:** A handcrafted **Heuristic Evaluator + Alpha-Beta Pruning** in Rust handles arbitrary numbers of timelines effortlessly and beats average humans immediately without training data.
   - **Single Source of Truth:** The Rust `engine` crate powers both legal move validation and AI search, guaranteeing the AI and UI never disagree on rules.

---

## 4. Complete Mathematical & Algorithmic Specification for 5D Chess

When implementing Steps 2–5 in `engine/src/lib.rs`, follow these exact multiverse mechanics:

### 4.1 Coordinate System (`Coord5D`)
Every square in the multiverse is uniquely addressed by 4 coordinates (5D = 2 spatial + 1 temporal + 1 multiversal + piece state):
- `timeline: i32` — `0` is the origin timeline. White branches create positive timelines (`+1, +2, ...`), Black branches create negative timelines (`-1, -2, ...`)—or sequential integer IDs tracked per player.
- `turn: u32` — `0`-indexed time slice. Note: Each turn consists of a **White half-turn (ply)** and a **Black half-turn (ply)**, or each board state represents one half-turn `(timeline, ply_index)`. Using `ply: u32` (`0` = White's first move, `1` = Black's first move, `2` = White's second move...) avoids ambiguity!
  - *Convention:* `ply % 2 == 0` -> White to move; `ply % 2 == 1` -> Black to move.

### 4.2 4-Axis Movement Vectors (`(dx, dy, d_timeline, d_ply)`)
A movement vector $\Delta = (\Delta x, \Delta y, \Delta L, \Delta T)$ has **order $k$** equal to the number of non-zero components among $(\Delta x, \Delta y, \Delta L, \Delta T)$:
- **Spatial movement:** $\Delta x \in [-7..7], \Delta y \in [-7..7]$ on the same board ($\Delta L = 0, \Delta T = 0$).
- **Temporal movement:** Stepping backward in time ($\Delta T = -2, -4, -6...$ in half-turns/plies so the destination board belongs to the same player's turn, or landing on an existing historical board of that timeline). *Note: Pieces cannot travel forward into unplayed future turns.*
- **Multiversal movement:** Stepping across parallel active timelines ($\Delta L = \pm 1, \pm 2...$) at the same time coordinate ($\Delta T = 0$).
- **Piece Axis Rules (Standard 5D Movement):**
  - **Rook:** Moves along **1 axis** at a time ($k = 1$, e.g., pure spatial rank/file, pure backward in time, or pure across timelines).
  - **Bishop:** Moves diagonally along **2 axes** simultaneously ($k = 2$, equal step magnitude $|s|$ along any 2 axes, e.g., spatial diagonal, or 1 spatial + 1 temporal, or 1 temporal + 1 timeline).
  - **Queen:** Moves along **1, 2, 3, or 4 axes** simultaneously ($k \in \{1, 2, 3, 4\}$, equal step magnitude $|s|$ along all active axes).
  - **King:** Steps **1 unit** along **1, 2, 3, or 4 axes** simultaneously ($k \in \{1, 2, 3, 4\}, |s| = 1$).
  - **Knight:** Jumps 2 units along one axis and 1 unit along a second axis ($|a| = 2, |b| = 1$, other two axes $= 0$) across any pair of the 4 axes.
  - **Pawn:**
    - Spatial: Moves forward 1 square ($\Delta y = +1$ for White, $-1$ for Black; 2 squares from starting rank) and captures diagonally ($\Delta x = \pm 1, \Delta y = \pm 1$).
    - Multiverse / Temporal: Moves 1 step forward along the timeline axis ($\Delta L = \pm 1$) or backward in time ($\Delta T = -2$) without capturing, and captures diagonally across $(\Delta L = \pm 1, \Delta T = -2)$ or $(\Delta y = \pm 1, \Delta L = \pm 1)$.

### 4.3 Timeline Branching & "The Present" Rule
1. **Non-Branching Move:** Moving a piece to the **latest (tip) board** of an already active timeline updates that timeline by appending a new board at `tip_ply + 1`.
2. **Branching Move (Time Travel / Historical Jump):**
   - If a piece lands on a historical board `(target_timeline, target_ply)` that already has a subsequent board (`target_ply < latest_ply_of_target_timeline`), it **does not overwrite history**.
   - Instead, it **spawns a brand-new timeline** `new_timeline_id`, clones the board state from `(target_timeline, target_ply)` into `(new_timeline_id, target_ply + 1)`, places the arriving piece on its destination square (and removes it from its origin board, advancing the origin timeline to `origin_ply + 1`), and registers `new_timeline_id` as active.
3. **"The Present" & Turn Submission:**
   - **The Present ($T_{	ext{present}}$)** is defined as the minimum `latest_ply` across all **active playable timelines** (excluding inactive/frozen timelines if a player spawns excessive unopposed branches—standard rule: a player cannot create more than `opponent_timelines + 1` active timelines).
   - A player must make a legal move on **every active timeline whose tip board sits at or behind $T_{	ext{present}}$** before passing the turn to the opponent.

### 4.4 Multiverse Check & Checkmate
- **Cross-Timeline Check:** A King on any active tip board is in check if any enemy piece can legally capture it on the next move—whether from the same board, across parallel timelines, or by jumping into that board from the future/past.
- **Checkmate:** If the active player has **no legal sequence of moves** across the required active timelines that leaves all of their Kings out of check, that player loses.

---

## 5. Recommended Tech Stack & Rust Crates

### 5.1 Repository Structure
```text
/
├── .idx/
│   └── dev.nix                    # Firebase Studio Nix environment config
├── chronochess_context.md         # Master project specification (this file)
├── engine/                        # Rust 5D Game Engine & AI (compiled to WASM)
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs                 # WASM bindings & public API
│       ├── board.rs               # Coord5D, Piece, Board2D, Move5D
│       ├── movegen.rs             # 4-axis legal move generator & check detection
│       ├── multiverse.rs          # Timeline branching, Present calculation, undo stack
│       └── ai.rs                  # Heuristic evaluator, Zobrist hashing, Alpha-Beta search
└── web/                           # Next.js (App Router + Tailwind + TypeScript) frontend
    ├── next.config.ts
    ├── package.json
    ├── public/
    │   └── ai-worker.js           # Web Worker to run WASM AI off the main UI thread
    ├── wasm/                      # Compiled wasm-pack output (committed for Vercel)
    └── app/
        └── page.tsx               # Main ChronoChess 5D UI + AI Assistant Sidebar
```

### 5.2 Recommended Rust Crates (`engine/Cargo.toml`)
```toml
[package]
name = "chess_5d_engine"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib", "rlib"]

[dependencies]
wasm-bindgen = "0.2"
serde = { version = "1.0", features = ["derive"] }
serde-wasm-bindgen = "0.6"
rustc-hash = "2.0"

[profile.release]
opt-level = 3
lto = true
codegen-units = 1
```
- **`rustc-hash` (`FxHashMap`):** Significantly faster than `std::collections::HashMap` for integer/coordinate keys `(i32, u32)` and Zobrist transposition tables inside WASM.
- **Web Workers (Frontend):** Run `get_best_moves()` inside a dedicated browser Web Worker so 1–2 second tactical searches never block 60fps UI animations.

---

## 6. AI Engine & Assistant Design (`engine/src/ai.rs`)

### 6.1 Heuristic Evaluation Function
Evaluate a `Multiverse` state from White's perspective (negate for Black):
1. **Material Balance (per active tip board):**
   - Pawn = `100`, Knight = `320`, Bishop = `330`, Rook = `500`, Queen = `900`, King = `20_000`.
2. **Timeline Control Bonus:**
   - `+150` centipawns for each active timeline where the player holds a clear material/positional advantage.
   - Penalty (`-250`) for spawning dead/losing timelines that force extra moves without compensation.
3. **Cross-Timeline King Safety:**
   - Penalty (`-80` per attacker vector) when enemy Queens, Rooks, or Bishops align along open `(timeline, ply)` rays pointing toward a friendly King's coordinates.
4. **Center & Mobility Bonus:**
   - Small bonus (`+10` to `+30`) for central squares `(d4, e4, d5, e5)` on active tip boards.

### 6.2 Search & Difficulty Modes
- **Iterative Deepening Alpha-Beta Search** with **Move Ordering** (captures and timeline-branching checks searched first) and **Transposition Table** (`FxHashMap<u64, TTEntry>`).
- **Exposed WASM API (`#[wasm_bindgen]`):**
  - `get_legal_moves(timeline: i32, ply: u32, x: u8, y: u8) -> JsValue` (returns `Vec<Move5D>` for UI highlighting).
  - `make_move(move_json: JsValue) -> Result<JsValue, JsValue>` (validates, executes, handles branching, updates `present_ply`, returns updated state).
  - `undo_move() -> bool` (pops state snapshot for sandbox exploration).
  - `get_ai_analysis(depth: u8, top_n: usize) -> JsValue` (returns `{ eval_score: i32, best_moves: Vec<CandidateMove>, threats: Vec<ThreatAlert> }`):
    - **Casual Bot:** Calls `get_ai_analysis(1, 3)` and randomly selects among moves within `120` centipawns of the best move.
    - **Hard Bot:** Calls `get_ai_analysis(3, 1)` and plays the top move.
    - **AI Coach Sidebar:** Calls `get_ai_analysis(3, 3)` on the human's turn to display the top 3 suggested moves, evaluation bar, and active cross-timeline check threats.

---

## 7. Verified Environment & Starter Code (Step 1 Baseline)

### 7.1 `.idx/dev.nix`
```nix
{ pkgs, ... }: {
  channel = "stable-24.05";
  packages = [
    pkgs.nodejs_20
    pkgs.rustup
    pkgs.wasm-pack
    pkgs.lld
    pkgs.pkg-config
    pkgs.openssl
  ];
  idx = {
    extensions = [
      "rust-lang.rust-analyzer"
      "bradlc.vscode-tailwindcss"
    ];
    previews = {
      enable = true;
      previews = {
        web = {
          command = ["npm" "run" "dev" "--prefix" "web" "--" "--port" "$PORT" "--webpack"];
          manager = "web";
        };
      };
    };
  };
}
```

### 7.2 Build & Deployment Commands
```bash
# Initialize toolchains (once)
rustup default stable
rustup target add wasm32-unknown-unknown

# Compile Rust engine to WebAssembly for Next.js
wasm-pack build engine --target web --out-dir ../web/wasm
rm -f web/wasm/.gitignore

# Run local dev server
npm run dev --prefix web
```
- **GitHub Pages Deployment:** Push to GitHub; `.github/workflows/deploy.yml` runs `cargo test`, builds `web/wasm/` via `wasm-pack`, runs `GITHUB_PAGES=true npm run build --prefix web` (`output: "export"`), and deploys `web/out/` to GitHub Pages.

---

## 8. Development Roadmap & Next Prompts for Gemini

- [x] **Step 1 — Environment & Hello WASM:** `.idx/dev.nix`, `engine` crate, `web` Next.js scaffold, and initial timeline board renderer.
- [x] **Step 2 — 4-Axis Move Generation (`movegen.rs`):** Implement `Move5D`, spatial/temporal/multiversal stepping & sliding vectors, and cross-timeline check detection.
- [x] **Step 3 — Timeline Branching & Turn Progression (`multiverse.rs`):** Implement `make_move()`, historical board cloning onto new timeline IDs, `present_ply` advancement, and undo stack.
- [x] **Step 4 — Interactive Playable UI (`web/app/page.tsx`):** Add click-to-select piece, highlight valid destination squares across all visible `(timeline, ply)` boards, timeline branch connectors, and game mode selector (2P / Casual AI / Hard AI).
- [x] **Step 5 — AI Engine, Web Worker & Coach Sidebar (`ai.rs` + `ai-worker.js`):** Implement Alpha-Beta search, heuristic evaluator, threat detector, and the live AI Assistant sidebar showing top-3 moves and evaluation score.

### Strict Rules for AI Assistants Continuing This Project
1. **Complete Files Only:** Always provide complete, copy-pasteable files—never use `// TODO` or truncated snippets.
2. **WASM Safety:** Keep all Rust code strictly compatible with `wasm32-unknown-unknown` (no `std::thread` or OS-specific system calls; use JS Web Workers for concurrency).
3. **Originality:** Maintain **ChronoChess 5D** branding and 100% original code/UI.
