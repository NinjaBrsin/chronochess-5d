"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChessPiece } from "../components/ChessPiece";
import { CoachSidebar } from "../components/CoachSidebar";
import type {
  AiAnalysis,
  Board2D,
  Coord5D,
  GameMode,
  Move5D,
  Piece,
  StateSummary,
  TimelineInfo,
  WasmMultiverseInstance,
  WorkerAnalyzeResponse,
} from "../types/chess5d";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

interface WasmModule {
  default: () => Promise<unknown>;
  Multiverse: new () => WasmMultiverseInstance;
}

interface MoveLogItem {
  plyLabel: string;
  notation: string;
  branched: boolean;
  byWhite: boolean;
}

function coordKey(c: Coord5D): string {
  return `${c.timeline}:${c.ply}:${c.x}:${c.y}`;
}

function formatTimelineId(t: number): string {
  return t > 0 ? `+${t}` : `${t}`;
}

function formatSquare(x: number, y: number): string {
  return `${FILES[x] ?? "?"}${y + 1}`;
}

function formatMoveShort(mv: Move5D, piece: Piece): string {
  const kind = piece.slice(5);
  const prefix =
    kind === "Pawn"
      ? ""
      : kind === "Knight"
      ? "N"
      : kind[0] ?? "";
  const cross =
    mv.from.timeline !== mv.to.timeline || mv.from.ply !== mv.to.ply
      ? ` [T${formatTimelineId(mv.to.timeline)} P${mv.to.ply}]`
      : "";
  const promo = mv.promotion ? `=${mv.promotion.slice(5)[0]}` : "";
  return `${prefix}${formatSquare(mv.from.x, mv.from.y)}→${formatSquare(
    mv.to.x,
    mv.to.y
  )}${promo}${cross}`;
}

export default function ChronoChessPage() {
  const wasmRef = useRef<WasmModule | null>(null);
  const multiverseRef = useRef<WasmMultiverseInstance | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef<number>(0);
  const pendingResolversRef = useRef<
    Map<
      number,
      {
        resolve: (analysis: AiAnalysis) => void;
        reject: (err: Error) => void;
      }
    >
  >(new Map());

  const [status, setStatus] = useState<string>("Loading Rust WASM engine...");
  const [isError, setIsError] = useState<boolean>(false);

  const [gameMode, setGameMode] = useState<GameMode>("casual");
  const [humanIsWhite, setHumanIsWhite] = useState<boolean>(true);
  const [coachEnabled, setCoachEnabled] = useState<boolean>(true);

  const [summary, setSummary] = useState<StateSummary>({
    present_ply: 0,
    active_timelines: [0],
    all_timelines: [0],
    is_white_turn: true,
    in_check: false,
    game_status: "Ongoing",
  });
  const [timelineInfos, setTimelineInfos] = useState<Record<number, TimelineInfo>>({});
  const [boards, setBoards] = useState<Record<string, Board2D>>({});
  const [maxPly, setMaxPly] = useState<number>(0);

  const [selectedCoord, setSelectedCoord] = useState<Coord5D | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move5D[]>([]);
  const [pendingPromotions, setPendingPromotions] = useState<Move5D[] | null>(null);

  const [moveHistory, setMoveHistory] = useState<Move5D[]>([]);
  const [moveLog, setMoveLog] = useState<MoveLogItem[]>([]);

  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [coachLoading, setCoachLoading] = useState<boolean>(false);
  const [coachAnalysis, setCoachAnalysis] = useState<AiAnalysis | null>(null);

  const [hoveredMove, setHoveredMove] = useState<Move5D | null>(null);
  const [hoveredThreat, setHoveredThreat] = useState<{
    attacker: Coord5D;
    king: Coord5D;
  } | null>(null);

  const syncFromEngine = useCallback(() => {
    const mv = multiverseRef.current;
    if (!mv) return;

    const nextSummary = mv.get_state_summary_json();
    const infos: Record<number, TimelineInfo> = {};
    const loadedBoards: Record<string, Board2D> = {};
    let highestPly = nextSummary.present_ply;

    for (const tid of nextSummary.all_timelines) {
      const info = mv.get_timeline_info_json(tid);
      if (!info) continue;
      infos[tid] = info;
      if (info.tip_ply > highestPly) {
        highestPly = info.tip_ply;
      }
      for (let ply = info.start_ply; ply <= info.tip_ply; ply++) {
        const b = mv.get_board_json(tid, ply);
        if (b) {
          loadedBoards[`${tid}:${ply}`] = b;
        }
      }
    }

    setSummary(nextSummary);
    setTimelineInfos(infos);
    setBoards(loadedBoards);
    setMaxPly(highestPly);
    setSelectedCoord(null);
    setLegalMoves([]);
    setPendingPromotions(null);
  }, []);

  // Initialize WASM engine and Web Worker
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const wasm = (await import(
          "../wasm/chess_5d_engine"
        )) as unknown as WasmModule;
        await wasm.default();

        if (!mounted) return;
        wasmRef.current = wasm;
        multiverseRef.current = new wasm.Multiverse();
        syncFromEngine();
        setIsError(false);
        setStatus("Rust WASM Engine Ready");

        try {
          const worker = new Worker(
            new URL("../workers/ai.worker.ts", import.meta.url),
            { type: "module" }
          );
          worker.onmessage = (event: MessageEvent<WorkerAnalyzeResponse>) => {
            const { requestId, analysis, error } = event.data;
            const pending = pendingResolversRef.current.get(requestId);
            if (!pending) return;
            pendingResolversRef.current.delete(requestId);
            if (error || !analysis) {
              pending.reject(new Error(error ?? "Worker returned empty analysis"));
            } else {
              pending.resolve(analysis);
            }
          };
          workerRef.current = worker;
        } catch (workerErr) {
          console.warn("Web Worker unavailable, using async fallback:", workerErr);
        }
      } catch (err) {
        console.error("Failed to initialize WASM:", err);
        if (mounted) {
          setIsError(true);
          setStatus(
            "WASM bundle not found. Run: wasm-pack build engine --target web --out-dir ../web/wasm"
          );
        }
      }
    }

    init();

    return () => {
      mounted = false;
      workerRef.current?.terminate();
      workerRef.current = null;
      multiverseRef.current?.free();
      multiverseRef.current = null;
    };
  }, [syncFromEngine]);

  const runAnalysis = useCallback(
    (moves: Move5D[], depth: number, topN: number): Promise<AiAnalysis> => {
      const worker = workerRef.current;
      if (worker) {
        const requestId = ++requestIdRef.current;
        return new Promise<AiAnalysis>((resolve, reject) => {
          pendingResolversRef.current.set(requestId, { resolve, reject });
          worker.postMessage({ requestId, moves, depth, topN });
        }).catch(() => {
          // Graceful fallback on main thread if worker fails (e.g., restricted origin)
          const mv = multiverseRef.current;
          if (!mv) throw new Error("WASM engine not ready");
          return mv.get_ai_analysis(depth, topN);
        });
      }

      return new Promise<AiAnalysis>((resolve, reject) => {
        setTimeout(() => {
          try {
            const mv = multiverseRef.current;
            if (!mv) {
              reject(new Error("WASM engine not ready"));
              return;
            }
            resolve(mv.get_ai_analysis(depth, topN));
          } catch (err) {
            reject(err instanceof Error ? err : new Error(String(err)));
          }
        }, 15);
      });
    },
    []
  );

  const executeMove = useCallback(
    (mv: Move5D) => {
      const engine = multiverseRef.current;
      if (!engine) return;

      const originBoard = boards[`${mv.from.timeline}:${mv.from.ply}`];
      const movingPiece =
        originBoard?.squares[mv.from.y * 8 + mv.from.x] ?? "Empty";

      try {
        const outcome = engine.make_move(mv);
        setMoveHistory((prev) => [...prev, mv]);
        setMoveLog((prev) => [
          ...prev,
          {
            plyLabel: `T${formatTimelineId(mv.from.timeline)} P${mv.from.ply}`,
            notation: formatMoveShort(mv, movingPiece),
            branched: outcome.branched,
            byWhite: movingPiece.startsWith("White"),
          },
        ]);
        setHoveredMove(null);
        syncFromEngine();
      } catch (err) {
        console.error("Move rejected:", err);
      }
    },
    [boards, syncFromEngine]
  );

  const isGameOver =
    summary.game_status === "Checkmate" || summary.game_status === "Stalemate";
  const isHumanTurn =
    gameMode === "2p" || summary.is_white_turn === humanIsWhite;

  // Trigger AI opponent move automatically when it is the bot's turn
  useEffect(() => {
    if (isError || isGameOver || isHumanTurn || !multiverseRef.current) {
      return;
    }

    let cancelled = false;
    setAiThinking(true);

    const depth = gameMode === "casual" ? 1 : 3;
    const topN = gameMode === "casual" ? 3 : 1;

    runAnalysis(moveHistory, depth, topN)
      .then(async (analysis) => {
        if (cancelled || analysis.best_moves.length === 0) return;

        let chosen = analysis.best_moves[0].mv;
        if (gameMode === "casual" && analysis.best_moves.length > 1) {
          const bestCp = analysis.best_moves[0].score_cp;
          const pool = analysis.best_moves.filter(
            (c) => Math.abs(c.score_cp - bestCp) <= 120
          );
          const pick = pool[Math.floor(Math.random() * pool.length)];
          if (pick) chosen = pick.mv;
        }

        // Brief visual pause so the player sees the move transition cleanly
        await new Promise((resolve) => setTimeout(resolve, 180));
        if (!cancelled) {
          executeMove(chosen);
        }
      })
      .catch((err) => {
        console.error("AI search error:", err);
      })
      .finally(() => {
        if (!cancelled) setAiThinking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isError,
    isGameOver,
    isHumanTurn,
    gameMode,
    moveHistory,
    runAnalysis,
    executeMove,
  ]);

  // Run AI Coach analysis on human turns when enabled
  useEffect(() => {
    if (
      isError ||
      !coachEnabled ||
      !isHumanTurn ||
      !multiverseRef.current
    ) {
      return;
    }

    let cancelled = false;
    setCoachLoading(true);

    runAnalysis(moveHistory, 3, 3)
      .then((analysis) => {
        if (!cancelled) {
          setCoachAnalysis(analysis);
        }
      })
      .catch((err) => {
        console.error("Coach analysis error:", err);
      })
      .finally(() => {
        if (!cancelled) setCoachLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isError, coachEnabled, isHumanTurn, moveHistory, runAnalysis]);

  const handleUndo = () => {
    const engine = multiverseRef.current;
    if (!engine || moveHistory.length === 0 || aiThinking) return;

    let popped = 0;
    if (engine.undo_move()) {
      popped += 1;
      // In AI mode, undo back to the human's turn if possible
      if (
        gameMode !== "2p" &&
        engine.is_white_turn() !== humanIsWhite &&
        engine.undo_move()
      ) {
        popped += 1;
      }
    }

    if (popped > 0) {
      setMoveHistory((prev) => prev.slice(0, prev.length - popped));
      setMoveLog((prev) => prev.slice(0, prev.length - popped));
      syncFromEngine();
    }
  };

  const handleNewGame = () => {
    const wasm = wasmRef.current;
    if (!wasm || aiThinking) return;

    multiverseRef.current?.free();
    multiverseRef.current = new wasm.Multiverse();
    setMoveHistory([]);
    setMoveLog([]);
    setCoachAnalysis(null);
    setHoveredMove(null);
    setHoveredThreat(null);
    syncFromEngine();
  };

  const legalTargetMap = useMemo(() => {
    const map = new Map<string, Move5D[]>();
    for (const mv of legalMoves) {
      const k = coordKey(mv.to);
      const list = map.get(k);
      if (list) {
        list.push(mv);
      } else {
        map.set(k, [mv]);
      }
    }
    return map;
  }, [legalMoves]);

  const handleSquareClick = (
    timeline: number,
    ply: number,
    x: number,
    y: number
  ) => {
    if (isGameOver || !isHumanTurn || aiThinking) return;

    const clickedCoord: Coord5D = { timeline, ply, x, y };
    const clickedKey = coordKey(clickedCoord);

    // 1. If clicking a legal target square, execute (or ask for promotion)
    const matchingMoves = legalTargetMap.get(clickedKey);
    if (matchingMoves && matchingMoves.length > 0) {
      if (matchingMoves.length === 1) {
        executeMove(matchingMoves[0]);
      } else {
        setPendingPromotions(matchingMoves);
      }
      return;
    }

    // 2. Deselect if clicking the currently selected square
    if (selectedCoord && coordKey(selectedCoord) === clickedKey) {
      setSelectedCoord(null);
      setLegalMoves([]);
      return;
    }

    // 3. Otherwise try selecting a friendly piece on a playable tip board
    const info = timelineInfos[timeline];
    const board = boards[`${timeline}:${ply}`];
    if (!info || !board || info.tip_ply !== ply) {
      setSelectedCoord(null);
      setLegalMoves([]);
      return;
    }

    const piece = board.squares[y * 8 + x];
    const isFriendly = summary.is_white_turn
      ? piece.startsWith("White")
      : piece.startsWith("Black");

    if (!isFriendly || board.is_white_turn !== summary.is_white_turn) {
      setSelectedCoord(null);
      setLegalMoves([]);
      return;
    }

    const engine = multiverseRef.current;
    if (!engine) return;

    const moves = engine.get_legal_moves(timeline, ply, x, y);
    setSelectedCoord(clickedCoord);
    setLegalMoves(moves);
  };

  // Auto-scroll horizontally to keep the newest Present board in view
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({
      left: el.scrollWidth,
      behavior: "smooth",
    });
  }, [maxPly, moveHistory.length]);

  // Display positive timelines above Origin (0) and negative timelines below Origin (0)
  const displayTimelines = useMemo(() => {
    return [...summary.all_timelines].sort((a, b) => b - a);
  }, [summary.all_timelines]);

  const plies = useMemo(
    () => Array.from({ length: maxPly + 1 }, (_, i) => i),
    [maxPly]
  );

  const lastMove =
    moveHistory.length > 0 ? moveHistory[moveHistory.length - 1] : null;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-6 font-sans">
      {/* Top Control Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight">ChronoChess 5D</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                isError
                  ? "bg-amber-950 text-amber-300 border-amber-800"
                  : "bg-emerald-950 text-emerald-300 border-emerald-800"
              }`}
            >
              {status}
            </span>
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            4-Axis Multiverse Rules · Timeline Branching · Rust WASM Alpha-Beta AI
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Game Mode */}
          <select
            aria-label="Game Mode"
            value={gameMode}
            onChange={(e) => setGameMode(e.target.value as GameMode)}
            className="bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-100 focus:outline-none focus:border-indigo-500"
          >
            <option value="casual">vs Casual AI (Depth 1)</option>
            <option value="hard">vs Tactical AI (Depth 3)</option>
            <option value="2p">Local 2-Player</option>
          </select>

          {/* Human Side */}
          {gameMode !== "2p" && (
            <select
              aria-label="Play As"
              value={humanIsWhite ? "white" : "black"}
              onChange={(e) => setHumanIsWhite(e.target.value === "white")}
              className="bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="white">Play as White</option>
              <option value="black">Play as Black</option>
            </select>
          )}

          {/* Coach Toggle */}
          <button
            type="button"
            onClick={() => setCoachEnabled((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              coachEnabled
                ? "bg-indigo-950 text-indigo-200 border-indigo-600/70"
                : "bg-neutral-900 text-neutral-400 border-neutral-700"
            }`}
          >
            AI Coach: {coachEnabled ? "ON" : "OFF"}
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={moveHistory.length === 0 || aiThinking}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 border border-neutral-700 transition-colors cursor-pointer"
          >
            Undo
          </button>

          <button
            type="button"
            onClick={handleNewGame}
            disabled={aiThinking}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 border border-neutral-600 transition-colors cursor-pointer"
          >
            New Game
          </button>
        </div>
      </header>

      {/* Status Strip */}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <span className="px-3 py-1 rounded-full text-xs font-mono bg-neutral-900 text-neutral-200 border border-neutral-700">
          Present: P{summary.present_ply}
        </span>
        <span className="px-3 py-1 rounded-full text-xs font-mono bg-neutral-900 text-neutral-200 border border-neutral-700">
          Turn: {summary.is_white_turn ? "White" : "Black"}
          {aiThinking ? " (AI thinking...)" : ""}
        </span>
        <span className="px-3 py-1 rounded-full text-xs font-mono bg-neutral-900 text-indigo-300 border border-neutral-700">
          Active Timelines:{" "}
          {summary.active_timelines.map(formatTimelineId).join(", ")}
        </span>

        {summary.game_status === "Check" && (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-950 text-rose-200 border border-rose-700">
            CHECK!
          </span>
        )}
        {summary.game_status === "Checkmate" && (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-900 text-white border border-rose-500">
            CHECKMATE — {summary.is_white_turn ? "Black" : "White"} Wins!
          </span>
        )}
        {summary.game_status === "Stalemate" && (
          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-900 text-amber-100 border border-amber-500">
            STALEMATE — Draw
          </span>
        )}
      </div>

      {/* Main Layout: Multiverse Grid + Coach Sidebar */}
      <div className="flex flex-col xl:flex-row gap-5 items-start">
        <div
          ref={scrollContainerRef}
          className="flex-1 min-w-0 w-full overflow-x-auto pb-3"
        >
          <div className="inline-flex flex-col gap-4">
            {displayTimelines.map((timelineId) => {
              const info = timelineInfos[timelineId];
              const isActive = info?.active ?? false;

              return (
                <div key={timelineId} className="flex items-stretch gap-4">
                  {/* Sticky Timeline Label */}
                  <div className="sticky left-0 z-10 w-24 shrink-0 flex flex-col justify-center text-right pr-3 py-2 bg-neutral-950/95 backdrop-blur-sm border-r border-neutral-800">
                    <div className="text-[10px] uppercase tracking-wider text-neutral-500">
                      {timelineId === 0 ? "Origin" : "Branch"}
                    </div>
                    <div
                      className={`text-lg font-mono font-bold leading-tight ${
                        timelineId === 0
                          ? "text-indigo-400"
                          : timelineId > 0
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }`}
                    >
                      T{formatTimelineId(timelineId)}
                    </div>
                    <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                      {isActive ? "Active" : "Frozen"} · P{info?.tip_ply ?? 0}
                    </div>
                  </div>

                  {/* Boards along Ply Axis */}
                  <div className="flex items-center gap-3.5 pr-2">
                    {plies.map((ply) => {
                      const board = boards[`${timelineId}:${ply}`];
                      if (!board) {
                        const beforeBranch = info && ply < info.start_ply;
                        return (
                          <div
                            key={ply}
                            className="w-[246px] h-[272px] shrink-0 flex items-center justify-center"
                          >
                            {beforeBranch ? (
                              <div className="w-full flex items-center justify-center px-2">
                                <div className="w-full h-0.5 bg-neutral-800/80 rounded-full" />
                              </div>
                            ) : (
                              <div className="w-full h-full rounded-xl border border-dashed border-neutral-800/70 bg-neutral-900/20 flex items-center justify-center text-xs text-neutral-700 font-mono">
                                P{ply}
                              </div>
                            )}
                          </div>
                        );
                      }

                      const isTip = info?.tip_ply === ply;
                      const isPresent = isActive && ply === summary.present_ply;
                      const isPlayableTip =
                        isTip &&
                        board.is_white_turn === summary.is_white_turn &&
                        !isGameOver &&
                        isHumanTurn &&
                        !aiThinking;
                      const turnNumber = Math.floor(ply / 2) + 1;

                      // Check if this historical board holds a branching move target
                      const hasBranchTarget =
                        !isTip &&
                        legalMoves.some(
                          (m) => m.to.timeline === timelineId && m.to.ply === ply
                        );

                      return (
                        <div
                          key={ply}
                          className={`relative w-[246px] h-[272px] p-2.5 rounded-xl border shrink-0 flex flex-col justify-between transition-all ${
                            isPresent
                              ? "bg-neutral-900 border-indigo-500/80 shadow-lg shadow-indigo-950/40"
                              : isPlayableTip
                              ? "bg-neutral-900/90 border-emerald-500/60"
                              : hasBranchTarget
                              ? "bg-neutral-900/80 border-violet-500/70"
                              : "bg-neutral-900/45 border-neutral-800"
                          }`}
                        >
                          <div className="flex justify-between items-center h-5 text-[11px] text-neutral-400 font-mono">
                            <span className="flex items-center gap-1.5">
                              <span>
                                T{turnNumber}·P{ply}
                              </span>
                              {isPresent && (
                                <span className="px-1.5 py-0 rounded bg-indigo-950 text-indigo-300 border border-indigo-700/60 text-[10px] leading-4">
                                  PRESENT
                                </span>
                              )}
                              {hasBranchTarget && (
                                <span className="px-1.5 py-0 rounded bg-violet-950 text-violet-300 border border-violet-700/60 text-[10px] leading-4">
                                  BRANCH
                                </span>
                              )}
                            </span>
                            <span
                              className={
                                isPlayableTip
                                  ? "text-emerald-300 font-semibold"
                                  : ""
                              }
                            >
                              {board.is_white_turn ? "White" : "Black"}
                            </span>
                          </div>

                          <div className="grid grid-cols-8 grid-rows-8 w-56 h-56 border border-neutral-700 rounded overflow-hidden select-none">
                            {Array.from({ length: 64 }).map((_, idx) => {
                              const row = Math.floor(idx / 8);
                              const col = idx % 8;
                              const boardY = 7 - row;
                              const sqCoord: Coord5D = {
                                timeline: timelineId,
                                ply,
                                x: col,
                                y: boardY,
                              };
                              const sqKey = coordKey(sqCoord);
                              const piece = board.squares[boardY * 8 + col];
                              const isLight = (boardY + col) % 2 === 1;

                              const isSelected =
                                selectedCoord !== null &&
                                coordKey(selectedCoord) === sqKey;
                              const legalTargets = legalTargetMap.get(sqKey);
                              const isLegalDest =
                                legalTargets !== undefined &&
                                legalTargets.length > 0;
                              const isCapture =
                                isLegalDest && piece !== "Empty";
                              const isBranchDest =
                                isLegalDest && !isTip;

                              const isLastMoveSq =
                                lastMove !== null &&
                                (coordKey(lastMove.from) === sqKey ||
                                  coordKey(lastMove.to) === sqKey);

                              const isHoveredCoachSq =
                                hoveredMove !== null &&
                                (coordKey(hoveredMove.from) === sqKey ||
                                  coordKey(hoveredMove.to) === sqKey);

                              const isThreatSq =
                                hoveredThreat !== null &&
                                (coordKey(hoveredThreat.attacker) === sqKey ||
                                  coordKey(hoveredThreat.king) === sqKey);

                              const isCheckedKing =
                                summary.in_check &&
                                isTip &&
                                ((summary.is_white_turn &&
                                  piece === "WhiteKing") ||
                                  (!summary.is_white_turn &&
                                    piece === "BlackKing"));

                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() =>
                                    handleSquareClick(
                                      timelineId,
                                      ply,
                                      col,
                                      boardY
                                    )
                                  }
                                  title={`T${formatTimelineId(
                                    timelineId
                                  )} P${ply} ${formatSquare(col, boardY)}`}
                                  className={`relative aspect-square flex items-center justify-center w-full h-full focus:outline-none ${
                                    isSelected
                                      ? "bg-amber-400/75"
                                      : isCheckedKing
                                      ? "bg-rose-600/80"
                                      : isThreatSq
                                      ? "bg-rose-500/60"
                                      : isHoveredCoachSq
                                      ? "bg-indigo-500/65"
                                      : isLastMoveSq
                                      ? isLight
                                        ? "bg-amber-200/80"
                                        : "bg-amber-700/70"
                                      : isLight
                                      ? "bg-stone-300"
                                      : "bg-stone-600"
                                  } ${
                                    isLegalDest || isPlayableTip
                                      ? "cursor-pointer"
                                      : "cursor-default"
                                  }`}
                                >
                                  <ChessPiece
                                    piece={piece}
                                    className="w-[22px] h-[22px]"
                                  />

                                  {isLegalDest && !isCapture && (
                                    <span
                                      className={`absolute w-2.5 h-2.5 rounded-full pointer-events-none ${
                                        isBranchDest
                                          ? "bg-violet-500 ring-2 ring-violet-200"
                                          : "bg-emerald-500/85"
                                      }`}
                                    />
                                  )}

                                  {isCapture && (
                                    <span
                                      className={`absolute inset-0.5 rounded-sm border-2 pointer-events-none ${
                                        isBranchDest
                                          ? "border-violet-400"
                                          : "border-rose-500"
                                      }`}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* AI Coach & Move Log Sidebar */}
        <CoachSidebar
          coachEnabled={coachEnabled}
          coachLoading={coachLoading}
          analysis={coachAnalysis}
          isWhiteTurn={summary.is_white_turn}
          canPlaySuggestedMove={isHumanTurn && !isGameOver && !aiThinking}
          moveLog={moveLog}
          onPlaySuggestedMove={executeMove}
          onHoverMove={setHoveredMove}
          onHoverThreat={setHoveredThreat}
        />
      </div>

      {/* Pawn Promotion Modal */}
      {pendingPromotions && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-700 rounded-2xl p-5 max-w-xs w-full space-y-3 shadow-2xl">
            <h3 className="text-sm font-semibold text-neutral-100">
              Choose Promotion Piece
            </h3>
            <div className="grid grid-cols-4 gap-2">
              {pendingPromotions.map((mv, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => executeMove(mv)}
                  className="p-3 rounded-xl bg-neutral-800 hover:bg-indigo-600 border border-neutral-700 flex flex-col items-center gap-1 cursor-pointer transition-colors"
                >
                  <ChessPiece
                    piece={mv.promotion ?? "Empty"}
                    className="w-8 h-8"
                  />
                  <span className="text-[11px] font-mono text-neutral-200">
                    {mv.promotion?.slice(5)}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotions(null)}
              className="w-full py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
