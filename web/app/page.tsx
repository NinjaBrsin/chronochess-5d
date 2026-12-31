"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChessPiece } from "../components/ChessPiece";
import { CoachSidebar } from "../components/CoachSidebar";
import { ShareReplayModal } from "../components/ShareReplayModal";
import { WikiModal } from "../components/WikiModal";
import {
  checkAndRegisterDiscovery,
  resolveShareInput,
  type DiscoveryResult,
} from "../lib/discovery";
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
const AUTOSAVE_KEY = "chronochess_autosave_v1";

interface AutoSaveState {
  replayCode: string;
  gameMode: GameMode;
  humanIsWhite: boolean;
  coachEnabled: boolean;
}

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
  const boardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const timelineRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const wikiCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedRef = useRef<boolean>(false);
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
    path_hash: "0000000000",
    replay_code: "",
  });
  const [timelineInfos, setTimelineInfos] = useState<Record<number, TimelineInfo>>({});
  const [boards, setBoards] = useState<Record<string, Board2D>>({});
  const [maxPly, setMaxPly] = useState<number>(0);

  const [selectedCoord, setSelectedCoord] = useState<Coord5D | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move5D[]>([]);
  const [pendingPromotions, setPendingPromotions] = useState<Move5D[] | null>(null);

  const [moveHistory, setMoveHistory] = useState<Move5D[]>([]);
  const [moveLog, setMoveLog] = useState<MoveLogItem[]>([]);
  const [redoHistory, setRedoHistory] = useState<Move5D[]>([]);
  const [redoLog, setRedoLog] = useState<MoveLogItem[]>([]);

  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [coachLoading, setCoachLoading] = useState<boolean>(false);
  const [coachAnalysis, setCoachAnalysis] = useState<AiAnalysis | null>(null);

  const [hoveredMove, setHoveredMove] = useState<Move5D | null>(null);
  const [previewedMove, setPreviewedMove] = useState<Move5D | null>(null);
  const [hoveredThreat, setHoveredThreat] = useState<{
    attacker: Coord5D;
    king: Coord5D;
  } | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [wikiOpen, setWikiOpen] = useState<boolean>(false);
  const [wikiPinned, setWikiPinned] = useState<boolean>(false);
  const [mobileTipsOnly, setMobileTipsOnly] = useState<boolean>(false);
  const [discoveryBadge, setDiscoveryBadge] = useState<DiscoveryResult | null>(
    null
  );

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

  const buildMoveLogFromMoves = useCallback(
    (wasm: WasmModule, moves: Move5D[]): MoveLogItem[] => {
      const log: MoveLogItem[] = [];
      const temp = new wasm.Multiverse();
      try {
        for (const mv of moves) {
          const originBoard = temp.get_board_json(mv.from.timeline, mv.from.ply);
          const movingPiece =
            originBoard?.squares[mv.from.y * 8 + mv.from.x] ?? "Empty";
          const outcome = temp.make_move(mv);
          log.push({
            plyLabel: `T${formatTimelineId(mv.from.timeline)} P${mv.from.ply}`,
            notation: formatMoveShort(mv, movingPiece),
            branched: outcome.branched,
            byWhite: movingPiece.startsWith("White"),
          });
        }
      } finally {
        temp.free();
      }
      return log;
    },
    []
  );

  const applyReplayInput = useCallback(
    async (rawInput: string) => {
      const engine = multiverseRef.current;
      const wasm = wasmRef.current;
      if (!engine || !wasm) {
        throw new Error("WASM engine is still loading.");
      }

      const { replayCode } = await resolveShareInput(rawInput);
      const decodedMoves = engine.load_replay_code(replayCode);
      const nextLog = buildMoveLogFromMoves(wasm, decodedMoves);

      // Pause bot automation when loading an arbitrary snapshot so the player inspects/plays freely
      setGameMode("2p");
      setMoveHistory(decodedMoves);
      setMoveLog(nextLog);
      setRedoHistory([]);
      setRedoLog([]);
      setCoachAnalysis(null);
      setDiscoveryBadge(null);
      setHoveredMove(null);
      setPreviewedMove(null);
      setHoveredThreat(null);
      syncFromEngine();
    },
    [buildMoveLogFromMoves, syncFromEngine]
  );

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

        // 1. Auto-load ?g= or ?h= from QR scan / shared URL (takes priority over autosave)
        let loadedFromUrl = false;
        if (typeof window !== "undefined" && window.location.search) {
          const params = new URLSearchParams(window.location.search);
          if (params.has("g") || params.has("h")) {
            try {
              await applyReplayInput(window.location.search);
              loadedFromUrl = true;
            } catch (loadErr) {
              console.warn("Could not load shared game from URL:", loadErr);
            }
          }
        }

        // 2. Otherwise restore previous game & settings from localStorage
        if (!loadedFromUrl && typeof window !== "undefined") {
          try {
            const rawSaved = window.localStorage.getItem(AUTOSAVE_KEY);
            if (rawSaved) {
              const saved = JSON.parse(rawSaved) as Partial<AutoSaveState>;
              if (
                saved.gameMode === "2p" ||
                saved.gameMode === "casual" ||
                saved.gameMode === "hard"
              ) {
                setGameMode(saved.gameMode);
              }
              if (typeof saved.humanIsWhite === "boolean") {
                setHumanIsWhite(saved.humanIsWhite);
              }
              if (typeof saved.coachEnabled === "boolean") {
                setCoachEnabled(saved.coachEnabled);
              }
              if (
                typeof saved.replayCode === "string" &&
                saved.replayCode.length > 0 &&
                multiverseRef.current
              ) {
                const decodedMoves = multiverseRef.current.load_replay_code(
                  saved.replayCode
                );
                const nextLog = buildMoveLogFromMoves(wasm, decodedMoves);
                setMoveHistory(decodedMoves);
                setMoveLog(nextLog);
                syncFromEngine();
              }
            }
          } catch (restoreErr) {
            console.warn("Could not restore autosaved game:", restoreErr);
            try {
              window.localStorage.removeItem(AUTOSAVE_KEY);
            } catch {
              // Ignore storage error
            }
          }
        }

        hydratedRef.current = true;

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
      hydratedRef.current = false;
      workerRef.current?.terminate();
      workerRef.current = null;
      multiverseRef.current?.free();
      multiverseRef.current = null;
    };
  }, [applyReplayInput, buildMoveLogFromMoves, syncFromEngine]);

  // Persist current game state & settings across page refreshes
  useEffect(() => {
    if (!hydratedRef.current || typeof window === "undefined") return;
    try {
      const payload: AutoSaveState = {
        replayCode: summary.replay_code,
        gameMode,
        humanIsWhite,
        coachEnabled,
      };
      window.localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [summary.replay_code, gameMode, humanIsWhite, coachEnabled]);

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
        setRedoHistory([]);
        setRedoLog([]);
        setHoveredMove(null);
        setPreviewedMove(null);
        syncFromEngine();

        const nextSummary = engine.get_state_summary_json();
        checkAndRegisterDiscovery(
          nextSummary.path_hash,
          nextSummary.replay_code
        )
          .then((res) => {
            if (res.isNew) {
              setDiscoveryBadge(res);
            } else {
              setDiscoveryBadge(null);
            }
          })
          .catch(() => {
            // Non-blocking discovery check
          });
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
      const removedMoves = moveHistory.slice(moveHistory.length - popped);
      const removedLogs = moveLog.slice(moveLog.length - popped);
      setMoveHistory((prev) => prev.slice(0, prev.length - popped));
      setMoveLog((prev) => prev.slice(0, prev.length - popped));
      setRedoHistory((prev) => [...prev, ...removedMoves.reverse()]);
      setRedoLog((prev) => [...prev, ...removedLogs.reverse()]);
      setPreviewedMove(null);
      setDiscoveryBadge(null);
      syncFromEngine();
    }
  };

  const handleRedo = () => {
    const engine = multiverseRef.current;
    if (!engine || redoHistory.length === 0 || aiThinking) return;

    let restored = 0;
    if (engine.redo_move()) {
      restored += 1;
      if (
        gameMode !== "2p" &&
        engine.is_white_turn() !== humanIsWhite &&
        redoHistory.length > 1 &&
        engine.redo_move()
      ) {
        restored += 1;
      }
    }

    if (restored > 0) {
      const restoredMoves = redoHistory
        .slice(redoHistory.length - restored)
        .reverse();
      const restoredLogs = redoLog
        .slice(redoLog.length - restored)
        .reverse();
      setRedoHistory((prev) => prev.slice(0, prev.length - restored));
      setRedoLog((prev) => prev.slice(0, prev.length - restored));
      setMoveHistory((prev) => [...prev, ...restoredMoves]);
      setMoveLog((prev) => [...prev, ...restoredLogs]);
      setPreviewedMove(null);
      setDiscoveryBadge(null);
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
    setRedoHistory([]);
    setRedoLog([]);
    setCoachAnalysis(null);
    setDiscoveryBadge(null);
    setHoveredMove(null);
    setPreviewedMove(null);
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

  // Auto-scroll horizontally to keep the newest Present/tip board in view
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTo({
        left: el.scrollWidth,
        behavior: "smooth",
      });
    }
    for (const rowEl of timelineRowRefs.current.values()) {
      rowEl.scrollTo({
        left: rowEl.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [maxPly, moveHistory.length, summary.all_timelines.length]);

  const playableTips = useMemo(() => {
    const tips: { timeline: number; ply: number }[] = [];
    for (const tid of summary.all_timelines) {
      const info = timelineInfos[tid];
      if (!info) continue;
      const b = boards[`${tid}:${info.tip_ply}`];
      if (b && b.is_white_turn === summary.is_white_turn) {
        tips.push({ timeline: tid, ply: info.tip_ply });
      }
    }
    return tips;
  }, [summary.all_timelines, summary.is_white_turn, timelineInfos, boards]);

  const scrollToBoard = useCallback((timeline: number, ply: number) => {
    const target = boardElsRef.current.get(`${timeline}:${ply}`);
    if (target) {
      target.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, []);

  const handleSelectSuggestedMove = useCallback(
    (mv: Move5D) => {
      setPreviewedMove(mv);
      setMobileTipsOnly(false);
      // Wait for DOM commit if switching out of Tip-Only mode
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          scrollToBoard(mv.from.timeline, mv.from.ply);
        });
      });
    },
    [scrollToBoard]
  );

  const handleFocusCoord = useCallback(
    (coord: Coord5D) => {
      setMobileTipsOnly(false);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          scrollToBoard(coord.timeline, coord.ply);
        });
      });
    },
    [scrollToBoard]
  );

  const cancelWikiClose = useCallback(() => {
    if (wikiCloseTimerRef.current) {
      clearTimeout(wikiCloseTimerRef.current);
      wikiCloseTimerRef.current = null;
    }
  }, []);

  const handleWikiMouseEnter = useCallback(() => {
    cancelWikiClose();
    setWikiOpen(true);
  }, [cancelWikiClose]);

  const handleWikiMouseLeave = useCallback(() => {
    if (wikiPinned) return;
    cancelWikiClose();
    wikiCloseTimerRef.current = setTimeout(() => {
      setWikiOpen(false);
    }, 180);
  }, [cancelWikiClose, wikiPinned]);

  const handleWikiToggleClick = useCallback(() => {
    cancelWikiClose();
    if (wikiOpen && wikiPinned) {
      setWikiPinned(false);
      setWikiOpen(false);
    } else {
      setWikiPinned(true);
      setWikiOpen(true);
    }
  }, [cancelWikiClose, wikiOpen, wikiPinned]);

  const handleWikiClose = useCallback(() => {
    cancelWikiClose();
    setWikiPinned(false);
    setWikiOpen(false);
  }, [cancelWikiClose]);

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

  const topCandidate = coachAnalysis?.best_moves?.[0] ?? null;
  const activeMarkedMove = hoveredMove ?? previewedMove;

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 px-3 py-4 md:p-6 pb-32 xl:pb-6 font-sans overflow-x-clip">
      {/* Top Control Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 pb-3.5 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl md:text-2xl font-bold tracking-tight">ChronoChess 5D</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] md:text-xs font-medium border ${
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

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Game Mode */}
          <select
            aria-label="Game Mode"
            value={gameMode}
            onChange={(e) => setGameMode(e.target.value as GameMode)}
            className="touch-manipulation bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 sm:py-1.5 text-xs font-medium text-neutral-100 focus:outline-none focus:border-indigo-500"
          >
            <option value="casual">vs Casual AI (D1)</option>
            <option value="hard">vs Tactical AI (D3)</option>
            <option value="2p">Local 2-Player</option>
          </select>

          {/* Human Side */}
          {gameMode !== "2p" && (
            <select
              aria-label="Play As"
              value={humanIsWhite ? "white" : "black"}
              onChange={(e) => setHumanIsWhite(e.target.value === "white")}
              className="touch-manipulation bg-neutral-900 border border-neutral-700 rounded-lg px-2.5 py-2 sm:py-1.5 text-xs font-medium text-neutral-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="white">Play White</option>
              <option value="black">Play Black</option>
            </select>
          )}

          {/* Coach Toggle */}
          <button
            type="button"
            onClick={() => setCoachEnabled((v) => !v)}
            className={`touch-manipulation px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              coachEnabled
                ? "bg-indigo-950 text-indigo-200 border-indigo-600/70"
                : "bg-neutral-900 text-neutral-400 border-neutral-700"
            }`}
          >
            Coach: {coachEnabled ? "ON" : "OFF"}
          </button>

          <div className="flex flex-wrap gap-2 col-span-2 sm:col-span-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={moveHistory.length === 0 || aiThinking}
              className="touch-manipulation flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 border border-neutral-700 transition-colors cursor-pointer"
            >
              Undo
            </button>

            <button
              type="button"
              onClick={handleRedo}
              disabled={redoHistory.length === 0 || aiThinking}
              className="touch-manipulation flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 border border-neutral-700 transition-colors cursor-pointer"
            >
              Redo
            </button>

            <button
              type="button"
              onClick={handleNewGame}
              disabled={aiThinking}
              className="touch-manipulation flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 disabled:opacity-40 border border-neutral-600 transition-colors cursor-pointer"
            >
              New
            </button>

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="touch-manipulation flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
            >
              QR / Load
            </button>

            <button
              type="button"
              onMouseEnter={handleWikiMouseEnter}
              onMouseLeave={handleWikiMouseLeave}
              onClick={handleWikiToggleClick}
              className={`touch-manipulation flex-1 sm:flex-none px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                wikiOpen
                  ? "bg-indigo-950 text-indigo-200 border-indigo-500"
                  : "bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border-neutral-700"
              }`}
            >
              Wiki / Rules
            </button>
          </div>
        </div>
      </header>

      {/* Status Strip & Quick-Jump Pills */}
      <div className="flex flex-wrap items-center gap-2 mb-4 md:sticky md:top-0 md:z-20 md:bg-neutral-950/95 md:backdrop-blur-sm md:py-2 md:-mx-2 md:px-2 md:border-b md:border-neutral-900">
        <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-neutral-900 text-neutral-200 border border-neutral-700">
          Present: P{summary.present_ply}
        </span>
        <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-neutral-900 text-neutral-200 border border-neutral-700">
          Turn: {summary.is_white_turn ? "White" : "Black"}
          {aiThinking ? " (AI...)" : ""}
        </span>
        <span className="px-2.5 py-1 rounded-full text-xs font-mono bg-neutral-900 text-indigo-300 border border-neutral-700">
          Active: {summary.active_timelines.map(formatTimelineId).join(", ")}
        </span>
        <button
          type="button"
          onClick={() => setShareModalOpen(true)}
          title="Open QR Snapshot & Replay Code"
          className="touch-manipulation px-2.5 py-1 rounded-full text-xs font-mono bg-neutral-900 hover:bg-neutral-800 text-sky-300 border border-sky-800/70 cursor-pointer transition-colors"
        >
          #{summary.path_hash}
        </button>

        {discoveryBadge && discoveryBadge.hash === summary.path_hash && (
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-950/90 text-amber-200 border border-amber-500/70 animate-pulse">
            ★ {discoveryBadge.scope === "global" ? "World First Discovery!" : "New Discovery!"}
          </span>
        )}

        {!isGameOver &&
          playableTips.map((tip) => (
            <button
              key={`jump-${tip.timeline}-${tip.ply}`}
              type="button"
              onClick={() => {
                setMobileTipsOnly(false);
                requestAnimationFrame(() => scrollToBoard(tip.timeline, tip.ply));
              }}
              className="touch-manipulation px-2.5 py-1 rounded-full text-xs font-mono bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-200 border border-emerald-700/70 cursor-pointer transition-colors"
            >
              Focus T{formatTimelineId(tip.timeline)}·P{tip.ply}
            </button>
          ))}

        <button
          type="button"
          onClick={() => setMobileTipsOnly((v) => !v)}
          className={`md:hidden touch-manipulation px-2.5 py-1 rounded-full text-xs font-mono border cursor-pointer transition-colors ${
            mobileTipsOnly
              ? "bg-indigo-950 text-indigo-200 border-indigo-600"
              : "bg-neutral-900 text-neutral-300 border-neutral-700"
          }`}
        >
          {mobileTipsOnly ? "Show All Plies" : "Tip Boards Only"}
        </button>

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
          className="flex-1 min-w-0 w-full md:overflow-x-auto pb-2"
        >
          <div className="flex flex-col gap-5 md:inline-flex md:gap-4">
            {displayTimelines.map((timelineId) => {
              const info = timelineInfos[timelineId];
              const isActive = info?.active ?? false;

              return (
                <div
                  key={timelineId}
                  className="flex flex-col md:flex-row md:items-stretch gap-2 md:gap-4"
                >
                  {/* Mobile Compact Timeline Header */}
                  <div className="flex md:hidden items-center justify-between px-3 py-1.5 rounded-lg bg-neutral-900/90 border border-neutral-800">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-neutral-500">
                        {timelineId === 0 ? "Origin" : "Branch"}
                      </span>
                      <span
                        className={`text-sm font-mono font-bold ${
                          timelineId === 0
                            ? "text-indigo-400"
                            : timelineId > 0
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }`}
                      >
                        T{formatTimelineId(timelineId)}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-neutral-400">
                      {isActive ? "Active" : "Frozen"} · Tip P{info?.tip_ply ?? 0}
                    </span>
                  </div>

                  {/* Desktop Sticky Timeline Label */}
                  <div className="hidden md:flex md:sticky md:left-0 md:z-10 md:w-24 shrink-0 flex-col justify-center text-right pr-3 py-2 bg-neutral-950/95 backdrop-blur-sm border-r border-neutral-800">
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

                  {/* Boards along Ply Axis (snap-scrollable on mobile, only real boards on mobile) */}
                  <div
                    ref={(el) => {
                      if (el) {
                        timelineRowRefs.current.set(timelineId, el);
                      } else {
                        timelineRowRefs.current.delete(timelineId);
                      }
                    }}
                    className="flex items-center gap-3 md:gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory md:snap-none pb-2 md:pb-0 pr-2"
                  >
                    {plies.map((ply) => {
                      const board = boards[`${timelineId}:${ply}`];
                      if (!board) {
                        const beforeBranch = info && ply < info.start_ply;
                        return (
                          <div
                            key={ply}
                            className="hidden md:flex w-[246px] h-[272px] shrink-0 items-center justify-center"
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
                      const isBranchOrigin =
                        timelineId !== 0 && info?.start_ply === ply;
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

                      const hasMarkedHint =
                        activeMarkedMove !== null &&
                        ((activeMarkedMove.from.timeline === timelineId &&
                          activeMarkedMove.from.ply === ply) ||
                          (activeMarkedMove.to.timeline === timelineId &&
                            activeMarkedMove.to.ply === ply));

                      const hideOnMobileTipMode = mobileTipsOnly && !isTip;

                      return (
                        <div
                          key={ply}
                          ref={(el) => {
                            const key = `${timelineId}:${ply}`;
                            if (el) {
                              boardElsRef.current.set(key, el);
                            } else {
                              boardElsRef.current.delete(key);
                            }
                          }}
                          className={`${
                            hideOnMobileTipMode ? "hidden md:flex" : "flex"
                          } relative w-[min(86vw,296px)] md:w-[246px] md:h-[272px] p-2.5 rounded-xl border shrink-0 snap-center flex-col justify-between gap-2 md:gap-0 transition-all ${
                            hasMarkedHint
                              ? "bg-neutral-900 border-sky-400 shadow-lg shadow-sky-950/50"
                              : isPresent
                              ? "bg-neutral-900 border-indigo-500/80 shadow-lg shadow-indigo-950/40"
                              : isPlayableTip
                              ? "bg-neutral-900/90 border-emerald-500/60"
                              : hasBranchTarget
                              ? "bg-neutral-900/80 border-violet-500/70"
                              : "bg-neutral-900/45 border-neutral-800"
                          }`}
                        >
                          <div className="flex justify-between items-center h-5 text-[11px] text-neutral-400 font-mono">
                            <span className="flex items-center gap-1">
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
                              {hasMarkedHint && (
                                <span className="px-1.5 py-0 rounded bg-sky-950 text-sky-300 border border-sky-600/70 text-[10px] leading-4">
                                  HINT
                                </span>
                              )}
                              {!isPresent && !hasMarkedHint && isBranchOrigin && (
                                <span className="md:hidden px-1.5 py-0 rounded bg-neutral-800 text-neutral-300 border border-neutral-700 text-[10px] leading-4">
                                  START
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

                          <div className="grid grid-cols-8 grid-rows-8 w-full aspect-square md:w-56 md:h-56 border border-neutral-700 rounded overflow-hidden select-none">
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

                              const isMarkedFromSq =
                                activeMarkedMove !== null &&
                                coordKey(activeMarkedMove.from) === sqKey;
                              const isMarkedToSq =
                                activeMarkedMove !== null &&
                                coordKey(activeMarkedMove.to) === sqKey;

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
                                  className={`touch-manipulation relative aspect-square flex items-center justify-center w-full h-full focus:outline-none ${
                                    isSelected
                                      ? "bg-amber-400/75"
                                      : isCheckedKing
                                      ? "bg-rose-600/80"
                                      : isThreatSq
                                      ? "bg-rose-500/60"
                                      : isMarkedFromSq
                                      ? "bg-sky-500/75 ring-2 ring-inset ring-sky-200"
                                      : isMarkedToSq
                                      ? "bg-indigo-500/75 ring-2 ring-inset ring-indigo-200"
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
                                    className="w-[78%] h-[78%]"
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
          previewedMove={previewedMove}
          onSelectSuggestedMove={handleSelectSuggestedMove}
          onFocusCoord={handleFocusCoord}
          onPlaySuggestedMove={executeMove}
          onHoverMove={setHoveredMove}
          onHoverThreat={setHoveredThreat}
        />
      </div>

      {/* Mobile Sticky Bottom Quick-Bar */}
      <div className="xl:hidden fixed bottom-0 inset-x-0 z-30 bg-neutral-950/95 backdrop-blur-md border-t border-neutral-800 px-3 py-2 space-y-1.5">
        {/* Row 1: Eval + Tappable Hint Preview + Play Button */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="px-2 py-0.5 rounded bg-neutral-900 border border-neutral-700 text-xs font-mono font-semibold shrink-0">
              {coachAnalysis
                ? `${coachAnalysis.eval_score >= 0 ? "+" : ""}${(
                    coachAnalysis.eval_score / 100
                  ).toFixed(1)}`
                : "0.0"}
            </span>
            {coachEnabled && topCandidate ? (
              <button
                type="button"
                onClick={() => handleSelectSuggestedMove(topCandidate.mv)}
                className="touch-manipulation text-left text-xs font-mono text-sky-300 hover:text-sky-200 underline decoration-sky-700 truncate cursor-pointer"
                title="Tap to jump to board and mark move"
              >
                {topCandidate.notation}
              </button>
            ) : (
              <span className="text-xs text-neutral-400 truncate">
                {summary.is_white_turn ? "White" : "Black"} · P{summary.present_ply}
              </span>
            )}
          </div>

          {coachEnabled &&
            topCandidate &&
            isHumanTurn &&
            !isGameOver &&
            !aiThinking && (
              <button
                type="button"
                onClick={() => executeMove(previewedMove ?? topCandidate.mv)}
                className="touch-manipulation px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shrink-0 cursor-pointer"
              >
                Play
              </button>
            )}
        </div>

        {/* Row 2: Undo, Redo, QR, Coach, Wiki */}
        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={moveHistory.length === 0 || aiThinking}
            className="touch-manipulation py-1.5 rounded-lg bg-neutral-900 border border-neutral-700 disabled:opacity-40 text-xs font-medium cursor-pointer"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoHistory.length === 0 || aiThinking}
            className="touch-manipulation py-1.5 rounded-lg bg-neutral-900 border border-neutral-700 disabled:opacity-40 text-xs font-medium cursor-pointer"
          >
            Redo
          </button>
          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="touch-manipulation py-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-xs font-medium cursor-pointer"
          >
            QR
          </button>
          <button
            type="button"
            onClick={() =>
              document
                .getElementById("coach-sidebar")
                ?.scrollIntoView({ behavior: "smooth", block: "start" })
            }
            className="touch-manipulation py-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-xs font-medium cursor-pointer"
          >
            Coach
          </button>
          <button
            type="button"
            onClick={handleWikiToggleClick}
            className="touch-manipulation py-1.5 rounded-lg bg-indigo-950/90 border border-indigo-700/70 text-indigo-200 text-xs font-medium cursor-pointer"
          >
            Wiki
          </button>
        </div>
      </div>

      {/* Hover / Click ELI5 Rules Wiki Modal */}
      <WikiModal
        isOpen={wikiOpen}
        isPinned={wikiPinned}
        onClose={handleWikiClose}
        onMouseEnterPanel={cancelWikiClose}
        onMouseLeavePanel={handleWikiMouseLeave}
      />

      {/* Share, Replay & QR Snapshot Modal */}
      <ShareReplayModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        pathHash={summary.path_hash}
        replayCode={summary.replay_code}
        presentPly={summary.present_ply}
        timelineCount={summary.all_timelines.length}
        moveCount={moveHistory.length}
        onLoadInput={applyReplayInput}
      />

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
