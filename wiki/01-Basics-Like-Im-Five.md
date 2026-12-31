# 1. The Basics (Explained Like You're Five)

## Chessboards Are Like Comic-Strip Panels

Imagine normal chess is **one photo** of a chessboard.
Every time White or Black makes a move, we don't throw away the old board—we take a **new photo** and put it right next to the old one:

- **P0** = Starting board (White's turn)
- **P1** = After White's 1st move (Black's turn)
- **P2** = After Black's 1st move (White's turn)

Each row of photos from left to right is called a **Timeline**:
- **T0 (Origin)** is the main row you start on.
- **T+1, T+2, ...** are new rows created by **White** jumping into the past.
- **T-1, T-2, ...** are new rows created by **Black** jumping into the past.

## Tip Boards vs. Old Boards

- **Tip Board:** The very last (rightmost) board in a timeline row. This is the **"live"** board where pieces can move next.
- **Historical (Past) Board:** Any older board to the left of the tip. You **cannot** move pieces *from* old boards—they already happened! **However**, you *can* send a piece from a live Tip Board **backward** into an old board!

## What Do the Labels Mean?

- **`T2·P3`**: Turn 2, Ply 3 (each half-move is 1 ply: `0, 1, 2, 3...`). Even plies (`P0, P2, P4`) are **White's turn**. Odd plies (`P1, P3, P5`) are **Black's turn**.
- **`PRESENT`**: The "Catch Up!" line. Any active timeline sitting at the Present needs a move before the turn finishes.
- **`Active` vs `Frozen`**: Active timelines count toward the Present. Frozen timelines are paused (see [Time Travel & The Present](03-Time-Travel-and-Present.md)).
