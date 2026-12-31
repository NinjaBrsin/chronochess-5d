# ChronoChess 5D

A browser-based **5D Multiverse Chess** game with 4-axis movement, dynamic timeline branching, an Iterative Deepening Alpha-Beta AI opponent, and a real-time AI Coach sidebar — powered by **Rust + WebAssembly (WASM)** and **Next.js**.

**Play Live:** [https://ninjabrsin.github.io/chronochess-5d/](https://ninjabrsin.github.io/chronochess-5d/)

---

## Features

- **4-Axis Multiverse Rules (`engine/src/movegen.rs`):**
  - Full spatial `(x, y)`, temporal `(ply)`, and multiversal `(timeline)` move generation for Pawns, Knights, Bishops, Rooks, Queens, and Kings.
  - Cross-timeline and temporal check / checkmate / stalemate detection.
- **Dynamic Timeline Branching & "The Present" (`engine/src/multiverse.rs`):**
  - Moving onto a historical board clones that state onto a brand-new `+T` (White) or `-T` (Black) timeline without overwriting history.
  - Tracks **The Present** (`present_ply`), enforces the active branch-limit rule, and supports full state-snapshot **Undo**.
- **Rust WASM Alpha-Beta AI & Web Worker (`engine/src/ai.rs`, `web/workers/ai.worker.ts`):**
  - Runs off the main UI thread in a dedicated Web Worker.
  - **Game Modes:** `Local 2-Player`, `Casual AI` (Depth 1 with candidate variety), and `Tactical AI` (Depth 3 Iterative Deepening Alpha-Beta with Zobrist transposition table).
- **AI Coach & Multiverse Eval (`web/components/CoachSidebar.tsx`):**
  - Real-time evaluation bar, cross-timeline threat alerts, and Top-3 candidate moves with timeline brackets (`[T0 P6]`, `[T-1→T0 P4]`), hover square highlights, and one-click **Play**.
- **Move-Path Hash, Replay Codes & QR Snapshot Cards (`engine/src/replay.rs`, `web/components/ShareReplayModal.tsx`):**
  - Deterministic 10-character alphanumeric Move-Path Hash (`#7kP9mQ2xB4`) and compact Base62 replay codes (`?g=...`).
  - Save downloadable **QR PNG** snapshot cards, scan with a phone camera, or **Upload QR** images directly in the browser (`qrcode` + `jsqr`).
  - Hybrid **"New Discovery!"** badge (works locally out of the box, with an optional free [Cloudflare Worker + KV](cloudflare/README.md) upgrade for anonymous global tracking).
- **Rules Wiki (ELI5):** Read the beginner-friendly guide in [wiki/Home.md](wiki/Home.md) or hover/click **Wiki / Rules** inside the app.
- **Undo, Redo, Auto-Save & QR Sharing:** Full Undo/Redo support, browser auto-save, and QR/Base62 replay sharing.

---

## Project Structure

```text
.
├── .github/workflows/deploy.yml   # Runs cargo test, wasm-pack, Next.js export & Pages deploy
├── chronochess_context.md         # Architectural & 5D rules specification
├── engine/                        # Rust 5D Chess rules engine & AI crate
│   ├── Cargo.toml
│   └── src/
│       ├── lib.rs                 # wasm-bindgen exports & unit tests
│       ├── board.rs               # Coord5D, Piece, Board2D, Move5D, TimelineInfo
│       ├── movegen.rs             # 4-axis move generation & cross-timeline check detection
│       ├── multiverse.rs          # Timeline branching, Present calculation & undo stack
│       └── ai.rs                  # Heuristic evaluator, Zobrist TT, Alpha-Beta & threat alerts
└── web/                           # Next.js 15 (App Router + Tailwind CSS + TypeScript) frontend
    ├── next.config.ts             # Static export (`output: "export"`) for GitHub Pages
    ├── app/page.tsx               # Main playable 5D multiverse UI
    ├── components/
    │   ├── ChessPiece.tsx         # Original geometric SVG chess pieces
    │   └── CoachSidebar.tsx       # Eval bar, threat alerts, top-3 moves & move log
    ├── types/chess5d.ts           # Shared TypeScript bindings
    ├── workers/ai.worker.ts       # Module Web Worker running WASM AI off the UI thread
    └── wasm/                      # Compiled wasm-pack output
```

---

## Local Development

### Prerequisites
- [Rust](https://rustup.rs/) with `wasm32-unknown-unknown` target
- [wasm-pack](https://rustwasm.github.io/wasm-pack/installer/)
- [Node.js](https://nodejs.org/) v20+

### Build & Run

```bash
# 1. Initialize Rust WASM target (once)
rustup target add wasm32-unknown-unknown

# 2. Run Rust unit tests
cargo test --manifest-path engine/Cargo.toml

# 3. Compile Rust engine to WebAssembly
wasm-pack build engine --target web --out-dir ../web/wasm
rm -f web/wasm/.gitignore

# 4. Install frontend dependencies & start dev server
npm install --prefix web
npm run dev --prefix web
```

Open `http://localhost:3000` in your browser.

---

## Deployment (GitHub Pages)

Pushing to GitHub triggers [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which automatically:
1. Runs `cargo test` on `engine/`
2. Rebuilds `web/wasm/` with `wasm-pack`
3. Runs `GITHUB_PAGES=true npm run build --prefix web` (`output: "export"` into `web/out/`)
4. Publishes `web/out/` to **GitHub Pages**

---

## Open-Source Dependencies

- **Rust:** `wasm-bindgen`, `serde`, `serde-wasm-bindgen`, `rustc-hash` (MIT / Apache-2.0)
- **Web:** `next`, `react`, `react-dom`, `tailwindcss`, `eslint`, `qrcode` (MIT), `typescript`, `jsqr` (Apache-2.0)
- **Assets:** Original inline SVG pieces and original Rust/TypeScript implementation.
