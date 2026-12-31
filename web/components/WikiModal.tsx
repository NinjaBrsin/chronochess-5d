"use client";

import React, { useState } from "react";

interface WikiModalProps {
  isOpen: boolean;
  isPinned: boolean;
  onClose: () => void;
  onMouseEnterPanel?: () => void;
  onMouseLeavePanel?: () => void;
}

type WikiTab = "basics" | "pieces" | "branching" | "controls";

const TABS: { id: WikiTab; label: string }[] = [
  { id: "basics", label: "1. Basics (ELI5)" },
  { id: "pieces", label: "2. Piece Moves" },
  { id: "branching", label: "3. Time Travel" },
  { id: "controls", label: "4. Controls & AI" },
];

export function WikiModal({
  isOpen,
  isPinned,
  onClose,
  onMouseEnterPanel,
  onMouseLeavePanel,
}: WikiModalProps) {
  const [activeTab, setActiveTab] = useState<WikiTab>("basics");

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-start justify-center p-3 md:p-6 ${
        isPinned ? "bg-black/70 backdrop-blur-xs" : "pointer-events-none"
      }`}
      onClick={isPinned ? onClose : undefined}
    >
      <div
        role="dialog"
        aria-label="ChronoChess 5D Rules and Wiki"
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={onMouseEnterPanel}
        onMouseLeave={onMouseLeavePanel}
        className="pointer-events-auto mt-10 md:mt-14 w-full max-w-2xl max-h-[82vh] flex flex-col bg-neutral-900 border border-indigo-500/60 rounded-2xl shadow-2xl shadow-black/80 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-neutral-800 bg-neutral-950/90">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm md:text-base font-bold text-neutral-100">
                ChronoChess 5D Wiki (Like I&apos;m Five)
              </h2>
              {!isPinned && (
                <span className="hidden md:inline-block px-2 py-0.5 rounded-full text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-700/60">
                  Hover Preview · Click button to pin
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400">
              Simple rules, 4D piece moves, timeline branching &amp; AI Coach tips
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-manipulation px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-200 border border-neutral-700 cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1.5 px-4 py-2.5 border-b border-neutral-800 bg-neutral-950/50">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`touch-manipulation px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? "bg-indigo-600 text-white"
                  : "bg-neutral-800/80 text-neutral-300 hover:bg-neutral-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="p-4 md:p-5 overflow-y-auto space-y-4 text-xs md:text-sm leading-relaxed text-neutral-200">
          {activeTab === "basics" && (
            <>
              <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-800/50">
                <p className="font-semibold text-indigo-200 mb-1">
                  Think of Chessboards Like Comic-Strip Photos
                </p>
                <p className="text-neutral-300">
                  Normal chess is <strong>1 photo</strong>. In ChronoChess 5D, every move takes a{" "}
                  <strong>new photo</strong> and lines it up to the right:{" "}
                  <code className="px-1 rounded bg-neutral-800">P0 → P1 → P2</code>. That whole row
                  of photos is a <strong>Timeline</strong> (<code className="px-1 rounded bg-neutral-800">T0</code>).
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800">
                  <h3 className="font-semibold text-emerald-300 mb-1">
                    Tip Board (Playable!)
                  </h3>
                  <p className="text-neutral-300 text-xs">
                    The rightmost (newest) board on any row. Boards with a{" "}
                    <span className="text-emerald-300 font-semibold">green border</span> are waiting
                    for your move right now.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800">
                  <h3 className="font-semibold text-violet-300 mb-1">
                    Past Boards (Time Travel Targets)
                  </h3>
                  <p className="text-neutral-300 text-xs">
                    Older boards to the left already happened. You can&apos;t pick pieces up from the
                    past, <strong>but</strong> you can send pieces backward into them!
                  </p>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-neutral-300 list-disc pl-5">
                <li>
                  <strong>T2·P3</strong> means Turn 2, Ply 3. Even plies (<code>P0, P2, P4</code>)
                  are <strong>White&apos;s turn</strong>; odd plies (<code>P1, P3, P5</code>) are{" "}
                  <strong>Black&apos;s turn</strong>.
                </li>
                <li>
                  <strong>T0</strong> is the Origin row. <strong>T+1, T+2</strong> are branches made
                  by White; <strong>T-1, T-2</strong> are branches made by Black.
                </li>
                <li>
                  <strong>Green dot</strong> = safe move, <strong>Red ring</strong> = capture,{" "}
                  <strong className="text-violet-300">Purple dot/ring</strong> = time travel that
                  spawns a brand-new timeline!
                </li>
              </ul>
            </>
          )}

          {activeTab === "pieces" && (
            <>
              <p className="text-neutral-300">
                Normal chess has <strong>2 directions</strong> (Left/Right and Up/Down). 5D adds{" "}
                <strong>2 more directions</strong>: <strong>Backward in Time</strong> (<code>-2</code>{" "}
                plies per step, always to your own earlier turns) and{" "}
                <strong>Across Timelines</strong> (hopping between <code>T0</code>,{" "}
                <code>T+1</code>, <code>T-1</code>).
              </p>

              <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">Rook — 1 Direction</div>
                  <p className="text-neutral-400">
                    Slides straight along <strong>1 axis</strong>: rank/file on a board, straight
                    back in time (<code>P6→P4→P2</code>), or straight across timelines (<code>T0→T+1</code>).
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">Bishop — 2 Directions</div>
                  <p className="text-neutral-400">
                    Slides diagonally across any <strong>2 axes</strong> equally (e.g., 2 squares
                    forward + 2 timelines over, or 1 square left + 1 turn back in time).
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">Queen — 1 to 4 Directions</div>
                  <p className="text-neutral-400">
                    Slides equally along <strong>1, 2, 3, or all 4</strong> axes at once—the
                    strongest multiverse attacker!
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">King — 1 Baby Step</div>
                  <p className="text-neutral-400">
                    Moves <strong>1 unit</strong> along any <strong>1, 2, 3, or 4</strong> axes, as
                    long as it doesn&apos;t walk into check.
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">Knight — 2 + 1 L-Jump</div>
                  <p className="text-neutral-400">
                    Jumps <strong>2 units</strong> on one axis + <strong>1 unit</strong> on any other
                    axis (even <code>2</code> squares right + <code>1</code> turn back in time!).
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950/80 border border-neutral-800">
                  <div className="font-semibold text-neutral-100 mb-1">Pawn — Multiverse Stepper</div>
                  <p className="text-neutral-400">
                    Walks 1 square forward (2 on first move), 1 timeline over, or 1 turn back in
                    time. Captures diagonally forward, forward+timeline, or timeline+back-in-time.
                  </p>
                </div>
              </div>
            </>
          )}

          {activeTab === "branching" && (
            <>
              <div className="p-3 rounded-xl bg-violet-950/35 border border-violet-700/50">
                <h3 className="font-semibold text-violet-200 mb-1">
                  Why Time Travel Creates a New Timeline
                </h3>
                <p className="text-neutral-300 text-xs">
                  You <strong>never erase history</strong>! If you jump a piece from <code>P4</code>{" "}
                  back to an old board <code>P2</code>, the board you left moves ahead to{" "}
                  <code>P5</code> (missing that piece), and a <strong>copy</strong> of{" "}
                  <code>P2</code> is cloned onto a brand-new timeline row (<code>T+1</code> or{" "}
                  <code>T-1</code>) at <code>P3</code> with your arriving piece!
                </p>
              </div>

              <div className="space-y-2 text-xs text-neutral-300">
                <p>
                  <strong className="text-indigo-300">The PRESENT Line:</strong> Think of{" "}
                  <code>PRESENT</code> like the slowest runner in a relay race—it&apos;s the
                  lowest tip ply among all <strong>Active</strong> timelines. Every active board
                  sitting at the Present must be played before your turn fully passes!
                </p>
                <p>
                  <strong className="text-amber-300">Frozen Timelines:</strong> To stop players from
                  spamming infinite empty branches, you can only keep{" "}
                  <code>(opponent&apos;s branches + 1)</code> active branches. Extra branches get
                  marked <strong>Frozen</strong> until your opponent creates a branch too.
                </p>
                <p>
                  <strong className="text-rose-300">Cross-Timeline Check &amp; Mate:</strong> An
                  enemy piece can check your King from the same board, from a parallel timeline, or
                  shooting backward from a future tip board. If you can&apos;t keep all your Kings
                  safe by the end of your turn, it&apos;s <strong>Checkmate</strong>!
                </p>
              </div>
            </>
          )}

          {activeTab === "controls" && (
            <div className="space-y-3 text-xs text-neutral-300">
              <div className="p-3 rounded-xl bg-neutral-950/70 border border-neutral-800">
                <h3 className="font-semibold text-neutral-100 mb-1">
                  Tap-to-Preview AI Coach Hints
                </h3>
                <p>
                  Every suggested move shows its timeline in brackets (like{" "}
                  <code>Qe4xe5 [T-1 P8]</code> or <code>c3→c3 [T-1→T0 P4]</code>).{" "}
                  <strong>Tap any suggested move card</strong> (or the bottom hint bar on mobile) to{" "}
                  <strong>jump straight to that board and highlight the move</strong>. Nothing moves
                  until you tap <strong>Play</strong>!
                </p>
              </div>

              <ul className="space-y-1.5 list-disc pl-5">
                <li>
                  <strong>Undo &amp; Redo:</strong> Step backward and forward through timelines
                  anytime to try different branches.
                </li>
                <li>
                  <strong>Focus T...·P... Pills:</strong> Tap any green Focus chip in the status bar
                  to snap straight to a playable board on mobile or desktop.
                </li>
                <li>
                  <strong>Auto-Save &amp; QR / Load:</strong> Games auto-save in your browser. Use{" "}
                  <strong>QR / Load</strong> to save or share a scannable QR code / replay link!
                </li>
              </ul>

              <div className="pt-1">
                <a
                  href="https://github.com/NinjaBrsin/chronochess-5d/tree/codespace-cautious-space-invention-xrqqjjg76767f6qq4/wiki"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-indigo-400 hover:text-indigo-300 underline"
                >
                  Open Full Markdown Wiki on GitHub →
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
