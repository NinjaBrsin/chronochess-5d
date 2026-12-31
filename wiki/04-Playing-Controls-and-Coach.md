# 4. Playing Controls, AI Coach & QR Sharing

## Game Modes
- **vs Casual AI (D1):** Plays 1 ply ahead with slight variety—great for learning 5D tactics.
- **vs Tactical AI (D3):** Uses Iterative Deepening Alpha-Beta search (up to 3 plies) in a background Web Worker.
- **Local 2-Player:** Play side-by-side on the same screen or explore custom multiverse lines.
- **Play White / Play Black:** Pick which side you control against the AI.

---

## How to Move Pieces
1. Find any board with a **green/emerald border** (or tap a **`Focus T...·P...`** pill at the top to jump straight to it).
2. Tap one of your pieces:
   - **Green dot** = Quiet move
   - **Red border** = Capture
   - **Purple dot/ring (`BRANCH`)** = Time-travel move that spawns a new timeline!
3. Tap a highlighted destination square to play the move.

---

## AI Coach & Tap-to-Preview Hints
- **Multiverse Eval Bar:** Shows who is ahead (`+` = White, `-` = Black).
- **Cross-Timeline Threat Alerts:** Warns you if an enemy piece is attacking or lining up on one of your Kings across timelines/time. Hover or tap to highlight it!
- **Top Candidate Moves (with `[T... P...]` brackets):**
  - **Tap any suggested move card** (or the hint bar on mobile) to **jump straight to that timeline/board and highlight the move**—it won't move your piece until you tap **`Play`**!

---

## Undo, Redo & Auto-Save
- **Undo / Redo:** Step backward and forward through moves anytime to experiment with branches. (Making a new move clears the Redo stack.)
- **Auto-Save:** Your current game and settings save automatically in your browser's `localStorage`.

---

## QR Save, Replay Links & Discovery `#Hash`
- Click **`QR / Load`** (or **`QR`** on mobile) to share your exact multiverse path as a compressed Base62 replay URL or scannable QR code image, or paste/scan someone else's code to load their game!
- Every unique move path gets a deterministic **`#PathHash`** badge.
