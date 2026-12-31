# 2. How Every Piece Moves in 5D

Normal chess has **2 directions**:
1. **Left / Right** (`a` to `h`)
2. **Up / Down** (`1` to `8`)

ChronoChess 5D adds **2 more directions**:
3. **Backward in Time** (`-2` plies per step—jumping to your *own* earlier turn, like `P6 → P4 → P2`). *Note: You can never jump forward into an unplayed future!*
4. **Across Timelines** (`+1` or `-1` parallel row at the same ply, like hopping from `T0` to `T+1`).

Every piece follows its classic personality across all 4 directions!

---

## Piece-by-Piece Guide

### Rook — "1 Direction at a Time"
- Slides as far as you want along **1** direction:
  - Straight up/down or left/right on the same board, **OR**
  - Straight backward in time (`P6 → P4 → P2` on the same square), **OR**
  - Straight across parallel timelines (`T0 → T+1 → T+2` on the same square & ply).

### Bishop — "2 Directions Together (Diagonals)"
- Slides equally along any **2** directions at once!
  - Normal board diagonal (`+2` right, `+2` up), **OR**
  - `2` squares forward + `2` timelines over, **OR**
  - `1` square left + `1` turn back in time (`-2` plies), **OR**
  - `1` timeline over + `1` turn back in time!

### Queen — "1, 2, 3, or All 4 Directions"
- Moves equally along **any 1, 2, 3, or 4** directions at the same time—the ultimate multiverse sniper!

### King — "1 Baby Step in Any Combination"
- Steps **1 unit** along **1, 2, 3, or 4** directions (on the same board, into an adjacent timeline, or 1 turn back in time), as long as it doesn't land in check.

### Knight — "2 Steps + 1 Step L-Jump"
- Jumps **2 units** in one direction and **1 unit** in a second direction across **any pair** of the 4 directions!
  - Example: `2` squares right + `1` turn back in time (`-2` plies).
  - Example: `2` timelines over + `1` square up.
  - Knights jump right over anything in between, just like regular chess!

### Pawn — "Little Stepper, Multiverse Capturer"
- **Move without capturing:**
  - `1` square forward on the board (`2` squares from starting rank), **OR**
  - `1` step across to a neighboring timeline (`T0 → T+1`), **OR**
  - `1` turn backward in time (`-2` plies).
- **Capture an enemy:**
  - Diagonally forward on the board, **OR**
  - `1` square forward + `1` timeline over, **OR**
  - `1` timeline over + `1` turn backward in time!
- **Promotion:** Reaching rank `8` (White) or `1` (Black) lets you promote to **Queen, Rook, Bishop, or Knight**.
