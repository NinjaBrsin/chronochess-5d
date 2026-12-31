"use client";

import React from "react";
import type {
  AiAnalysis,
  CandidateMove,
  Coord5D,
  Move5D,
} from "../types/chess5d";

interface MoveLogItem {
  plyLabel: string;
  notation: string;
  branched: boolean;
  byWhite: boolean;
}

interface CoachSidebarProps {
  coachEnabled: boolean;
  coachLoading: boolean;
  analysis: AiAnalysis | null;
  isWhiteTurn: boolean;
  canPlaySuggestedMove: boolean;
  moveLog: MoveLogItem[];
  previewedMove: Move5D | null;
  onSelectSuggestedMove: (mv: Move5D) => void;
  onFocusCoord: (coord: Coord5D) => void;
  onPlaySuggestedMove: (mv: Move5D) => void;
  onHoverMove: (mv: Move5D | null) => void;
  onHoverThreat: (coords: { attacker: Coord5D; king: Coord5D } | null) => void;
}

function formatEvalScore(cp: number): string {
  if (Math.abs(cp) >= 90_000) {
    return cp > 0 ? "+Mate" : "-Mate";
  }
  const pawns = cp / 100;
  return `${pawns >= 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

function evalToWhitePercent(cp: number): number {
  if (Math.abs(cp) >= 90_000) {
    return cp > 0 ? 98 : 2;
  }
  const ratio = 2 / (1 + Math.exp(-cp / 400)) - 1;
  return Math.max(4, Math.min(96, 50 + ratio * 46));
}

function sameMove(a: Move5D | null, b: Move5D): boolean {
  if (!a) return false;
  return (
    a.from.timeline === b.from.timeline &&
    a.from.ply === b.from.ply &&
    a.from.x === b.from.x &&
    a.from.y === b.from.y &&
    a.to.timeline === b.to.timeline &&
    a.to.ply === b.to.ply &&
    a.to.x === b.to.x &&
    a.to.y === b.to.y &&
    (a.promotion ?? null) === (b.promotion ?? null)
  );
}

export function CoachSidebar({
  coachEnabled,
  coachLoading,
  analysis,
  isWhiteTurn,
  canPlaySuggestedMove,
  moveLog,
  previewedMove,
  onSelectSuggestedMove,
  onFocusCoord,
  onPlaySuggestedMove,
  onHoverMove,
  onHoverThreat,
}: CoachSidebarProps) {
  const evalScore = analysis?.eval_score ?? 0;
  const whitePct = evalToWhitePercent(evalScore);

  return (
    <aside
      id="coach-sidebar"
      className="w-full xl:w-[340px] shrink-0 flex flex-col gap-3.5 bg-neutral-900/90 border border-neutral-800 rounded-xl p-4 h-fit xl:sticky xl:top-14 xl:max-h-[calc(100vh-4.5rem)] xl:overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
        <div>
          <h2 className="text-base font-semibold text-neutral-100">
            AI Coach &amp; Multiverse Eval
          </h2>
          <p className="text-xs text-neutral-400">
            {coachEnabled
              ? coachLoading
                ? "Analyzing multiverse branches..."
                : analysis
                ? `Depth ${analysis.depth_reached} · ${analysis.nodes_searched.toLocaleString()} nodes`
                : "Ready"
              : "Coach paused"}
          </p>
        </div>
        <span
          className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border ${
            evalScore > 50
              ? "bg-neutral-100 text-neutral-900 border-neutral-300"
              : evalScore < -50
              ? "bg-neutral-950 text-neutral-100 border-neutral-600"
              : "bg-neutral-800 text-neutral-200 border-neutral-700"
          }`}
        >
          {formatEvalScore(evalScore)}
        </span>
      </div>

      {/* Multiverse Evaluation Bar */}
      <div>
        <div className="flex justify-between text-[11px] font-mono text-neutral-400 mb-1">
          <span>White {whitePct.toFixed(0)}%</span>
          <span>Black {(100 - whitePct).toFixed(0)}%</span>
        </div>
        <div className="w-full h-3 rounded-full bg-neutral-950 border border-neutral-700 overflow-hidden flex">
          <div
            className="h-full bg-gradient-to-r from-neutral-200 to-white transition-all duration-300"
            style={{ width: `${whitePct}%` }}
          />
        </div>
      </div>

      {/* Cross-Timeline Threat Alerts */}
      {coachEnabled && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Cross-Timeline Threat Alerts
          </h3>
          {analysis && analysis.threats.length > 0 ? (
            <div className="space-y-1.5">
              {analysis.threats.map((threat, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onFocusCoord(threat.target_king)}
                  onMouseEnter={() =>
                    onHoverThreat({
                      attacker: threat.attacker,
                      king: threat.target_king,
                    })
                  }
                  onMouseLeave={() => onHoverThreat(null)}
                  className={`touch-manipulation w-full text-left p-2.5 rounded-lg border text-xs leading-relaxed cursor-pointer transition-colors ${
                    threat.is_direct_check
                      ? "bg-rose-950/60 border-rose-700/70 text-rose-200 hover:border-rose-500"
                      : "bg-amber-950/40 border-amber-700/50 text-amber-200 hover:border-amber-500"
                  }`}
                >
                  <span className="font-semibold mr-1.5">
                    {threat.is_direct_check ? "CHECK:" : "ALIGN:"}
                  </span>
                  {threat.description}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs text-neutral-500 bg-neutral-950/60 border border-neutral-800/80 rounded-lg p-2.5">
              No immediate King threats detected across active timelines.
            </div>
          )}
        </section>
      )}

      {/* Top-3 Candidate Moves (Tap to preview & jump, Play button to execute) */}
      {coachEnabled && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Top Candidate Moves ({isWhiteTurn ? "White" : "Black"})
            </h3>
            <span className="text-[10px] text-neutral-500">Tap to inspect</span>
          </div>

          {coachLoading ? (
            <div className="text-xs text-neutral-400 bg-neutral-950/60 border border-neutral-800 rounded-lg p-3 animate-pulse">
              Searching 4-axis tactical variations...
            </div>
          ) : analysis && analysis.best_moves.length > 0 ? (
            <div className="space-y-2">
              {analysis.best_moves.map((cand: CandidateMove, idx: number) => {
                const isPreviewing = sameMove(previewedMove, cand.mv);
                const isCrossBoard =
                  cand.mv.from.timeline !== cand.mv.to.timeline ||
                  cand.mv.from.ply !== cand.mv.to.ply;

                return (
                  <div
                    key={idx}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectSuggestedMove(cand.mv)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectSuggestedMove(cand.mv);
                      }
                    }}
                    onMouseEnter={() => onHoverMove(cand.mv)}
                    onMouseLeave={() => onHoverMove(null)}
                    className={`touch-manipulation p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isPreviewing
                        ? "bg-indigo-950/45 border-indigo-400 shadow-md shadow-indigo-950/40"
                        : "bg-neutral-950/80 border-neutral-800 hover:border-indigo-500/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-700/70 text-[11px] font-mono flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-mono text-xs font-semibold text-neutral-100 truncate">
                          {cand.notation}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-neutral-300 shrink-0">
                        {formatEvalScore(cand.score_cp)}
                      </span>
                    </div>

                    <p className="text-[11px] text-neutral-400 mb-2">
                      {cand.summary}
                    </p>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1">
                        {isPreviewing && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-600/70 text-[10px]">
                            Marked
                          </span>
                        )}
                        {cand.branches_timeline && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-950/80 text-violet-300 border border-violet-700/60 text-[10px]">
                            Branch
                          </span>
                        )}
                        {cand.captures && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-950/80 text-rose-300 border border-rose-700/60 text-[10px]">
                            Capture
                          </span>
                        )}
                        {cand.gives_check && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-700/60 text-[10px]">
                            Check
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCrossBoard && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFocusCoord(cand.mv.to);
                            }}
                            className="touch-manipulation px-2 py-1 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-medium border border-neutral-700 cursor-pointer"
                          >
                            Target
                          </button>
                        )}
                        {canPlaySuggestedMove && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPlaySuggestedMove(cand.mv);
                            }}
                            className="touch-manipulation px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            Play
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-neutral-500 bg-neutral-950/60 border border-neutral-800 rounded-lg p-2.5">
              No legal moves available.
            </div>
          )}
        </section>
      )}

      {/* Move History */}
      <section className="space-y-2 border-t border-neutral-800 pt-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          Multiverse Move Log ({moveLog.length})
        </h3>
        {moveLog.length === 0 ? (
          <p className="text-xs text-neutral-500">
            Click any piece on a highlighted board to begin.
          </p>
        ) : (
          <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
            {moveLog.map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between text-xs font-mono px-2 py-1 rounded bg-neutral-950/70 border border-neutral-800/70"
              >
                <span className="text-neutral-500">
                  {idx + 1}. {item.byWhite ? "W" : "B"} ({item.plyLabel})
                </span>
                <span className="text-neutral-200 flex items-center gap-1.5">
                  {item.notation}
                  {item.branched && (
                    <span className="text-[10px] px-1 rounded bg-violet-950 text-violet-300 border border-violet-700/60">
                      +T
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </aside>
  );
}
