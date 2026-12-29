"use client";

import { useEffect, useState } from "react";

type Piece =
  | "Empty"
  | "WhitePawn"
  | "WhiteKnight"
  | "WhiteBishop"
  | "WhiteRook"
  | "WhiteQueen"
  | "WhiteKing"
  | "BlackPawn"
  | "BlackKnight"
  | "BlackBishop"
  | "BlackRook"
  | "BlackQueen"
  | "BlackKing";

interface Board2D {
  squares: Piece[];
  is_white_turn: boolean;
}

const PIECE_SYMBOLS: Record<Piece, string> = {
  Empty: "",
  WhiteKing: "♔",
  WhiteQueen: "♕",
  WhiteRook: "♖",
  WhiteBishop: "♗",
  WhiteKnight: "♘",
  WhitePawn: "♙",
  BlackKing: "♚",
  BlackQueen: "♛",
  BlackRook: "♜",
  BlackBishop: "♝",
  BlackKnight: "♞",
  BlackPawn: "♟",
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

export default function ChronoChessPage() {
  const [status, setStatus] = useState<string>("Loading Rust WASM engine...");
  const [isError, setIsError] = useState<boolean>(false);
  const [timelines, setTimelines] = useState<number[]>([]);
  const [presentPly, setPresentPly] = useState<number>(0);
  const [boards, setBoards] = useState<Record<string, Board2D>>({});

  useEffect(() => {
    let mounted = true;

    async function loadWasm() {
      try {
        const wasm = await import("../wasm/chess_5d_engine");
        await wasm.default();

        const multiverse = new wasm.Multiverse();
        const activeTimelines = Array.from(multiverse.get_active_timelines());
        const currentPly = multiverse.get_present_ply();

        const loadedBoards: Record<string, Board2D> = {};

        for (const t of activeTimelines) {
          for (let ply = 0; ply <= currentPly; ply++) {
            const boardData = multiverse.get_board_json(t, ply) as Board2D | null;
            if (boardData) {
              loadedBoards[`${t}:${ply}`] = boardData;
            }
          }
        }

        if (mounted) {
          setTimelines(activeTimelines);
          setPresentPly(currentPly);
          setBoards(loadedBoards);
          setIsError(false);
          setStatus("Rust WASM Engine Ready");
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

    loadWasm();
    return () => {
      mounted = false;
    };
  }, []);

  const plies = Array.from({ length: presentPly + 1 }, (_, i) => i);

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-6 font-sans">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">ChronoChess 5D</h1>
          <p className="text-sm text-neutral-400">
            Rust + WebAssembly Multiverse Engine (Step 1 Baseline)
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`px-3 py-1 rounded-full text-xs font-medium border ${
              isError
                ? "bg-amber-950 text-amber-300 border-amber-800"
                : "bg-emerald-950 text-emerald-300 border-emerald-800"
            }`}
          >
            {status}
          </span>
          <span className="px-3 py-1 rounded-full text-xs font-medium bg-neutral-900 text-neutral-300 border border-neutral-700 font-mono">
            Present Ply: P{presentPly}
          </span>
        </div>
      </header>

      <div className="overflow-x-auto pb-8">
        <div className="inline-flex flex-col gap-6">
          {timelines.map((timelineId) => (
            <div key={timelineId} className="flex items-center gap-6">
              <div className="w-28 shrink-0 text-right pr-3 border-r border-neutral-800">
                <div className="text-xs uppercase tracking-wider text-neutral-500">
                  Timeline
                </div>
                <div className="text-lg font-mono font-bold text-indigo-400">
                  {timelineId > 0 ? `+${timelineId}` : timelineId}
                </div>
              </div>

              <div className="flex items-center gap-6">
                {plies.map((ply) => {
                  const board = boards[`${timelineId}:${ply}`];
                  if (!board) {
                    return (
                      <div
                        key={ply}
                        className="w-64 h-64 rounded-lg border border-dashed border-neutral-800 flex items-center justify-center text-xs text-neutral-600"
                      >
                        No Board (P{ply})
                      </div>
                    );
                  }

                  const turnNumber = Math.floor(ply / 2) + 1;

                  return (
                    <div
                      key={ply}
                      className={`p-3 rounded-xl border ${
                        ply === presentPly
                          ? "bg-neutral-900 border-indigo-500/60 shadow-lg shadow-indigo-950/30"
                          : "bg-neutral-900/50 border-neutral-800"
                      }`}
                    >
                      <div className="flex justify-between items-center text-xs mb-2 text-neutral-400 font-mono">
                        <span>
                          Turn {turnNumber} · P{ply}
                        </span>
                        <span>
                          {board.is_white_turn ? "White to move" : "Black to move"}
                        </span>
                      </div>

                      <div className="grid grid-cols-8 w-64 h-64 border border-neutral-700 rounded overflow-hidden select-none">
                        {Array.from({ length: 64 }).map((_, idx) => {
                          const row = Math.floor(idx / 8);
                          const col = idx % 8;
                          const boardY = 7 - row;
                          const piece = board.squares[boardY * 8 + col];
                          const isLight = (boardY + col) % 2 === 1;
                          const isWhitePiece = piece.startsWith("White");

                          return (
                            <div
                              key={idx}
                              title={`${FILES[col]}${boardY + 1}`}
                              className={`flex items-center justify-center text-2xl leading-none ${
                                isLight ? "bg-stone-300" : "bg-stone-600"
                              }`}
                            >
                              <span
                                className={
                                  isWhitePiece
                                    ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                                    : "text-neutral-950"
                                }
                              >
                                {PIECE_SYMBOLS[piece]}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
