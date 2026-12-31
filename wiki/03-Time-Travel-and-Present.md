# 3. Time Travel, Branching & The Present

## Why Does Time Travel Create a New Timeline?

Imagine you send your Knight from `P4` back to `P2` to rescue a piece.
If the game erased `P3` and `P4`, your old moves would vanish! Instead, ChronoChess 5D **never overwrites history**:

1. On the **board you left (`P4`)**, your Knight disappears and that timeline moves forward to `P5`.
2. On the **old board you landed on (`P2`)**, a **copy** is cloned into a brand-new timeline (`T+1` or `T-1`) at `P3` with your Knight sitting on its new square!

- Moving to another timeline's **Tip Board** (the newest board on that row) does **not** create a new branch—it simply advances both timelines by 1 ply.
- Moving to any **older (non-tip) board** creates a **purple `BRANCH`**!

---

## What Is "The Present"?

Think of **The Present** (`PRESENT` badge) as the slowest runner in a relay race.
- `present_ply` is the **smallest tip ply** among all **Active** timelines.
- Suppose `T0` is at `P6` (Black's turn), and you just created `T+1` at `P3` (Black's turn). Now `present_ply = 3`, so **Black** plays on `T+1` until timelines catch up!
- If two active timelines are both waiting on **your** turn at `present_ply`, you move on one (which stays at `present_ply` for the other), then move on the second—after that, `present_ply` moves forward and it's your opponent's turn!

---

## Why Do Extra Timelines Become "Frozen"?

To prevent a player from endlessly spamming harmless timelines to avoid losing, a player can only keep **`(opponent's branches + 1)` active branches** at a time.
- If White makes 2 branches (`T+1`, `T+2`) while Black has `0` branches, `T+2` becomes **Frozen** (it won't hold back `PRESENT`).
- As soon as Black creates `T-1`, White's `T+2` unfreezes and becomes **Active** again!

---

## Check & Checkmate Across the Multiverse

- **Check:** Enemy pieces can check your King from the **same board**, from a **parallel timeline**, or **backward in time** from a future tip board!
- **Checkmate:** When your turn ends, **none** of your Kings on any tip board are allowed to remain in check. If you have no legal move sequence to save all your Kings, it's **Checkmate**!
- **Stalemate:** Not in check, but zero legal moves = **Draw**.
