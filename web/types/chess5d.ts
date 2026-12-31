export type Piece =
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

export interface Coord5D {
  timeline: number;
  ply: number;
  x: number;
  y: number;
}

export interface Move5D {
  from: Coord5D;
  to: Coord5D;
  promotion?: Piece | null;
}

export interface Board2D {
  squares: Piece[];
  is_white_turn: boolean;
}

export interface TimelineInfo {
  id: number;
  start_ply: number;
  tip_ply: number;
  created_by_white: boolean;
  active: boolean;
}

export type GameStatus = "Ongoing" | "Check" | "Checkmate" | "Stalemate";

export interface MoveOutcome {
  branched: boolean;
  present_ply: number;
  active_timelines: number[];
  all_timelines: number[];
  is_white_turn: boolean;
  in_check: boolean;
  game_status: GameStatus;
  path_hash: string;
}

export interface StateSummary {
  present_ply: number;
  active_timelines: number[];
  all_timelines: number[];
  is_white_turn: boolean;
  in_check: boolean;
  game_status: GameStatus;
  path_hash: string;
  replay_code: string;
}

export interface CandidateMove {
  mv: Move5D;
  score_cp: number;
  captures?: Piece | null;
  branches_timeline: boolean;
  gives_check: boolean;
  notation: string;
  summary: string;
}

export interface ThreatAlert {
  attacker: Coord5D;
  attacker_piece: Piece;
  target_king: Coord5D;
  is_direct_check: boolean;
  description: string;
}

export interface AiAnalysis {
  eval_score: number;
  best_moves: CandidateMove[];
  threats: ThreatAlert[];
  nodes_searched: number;
  depth_reached: number;
}

export type GameMode = "2p" | "casual" | "hard";

export interface WasmMultiverseInstance {
  free(): void;
  get_active_timelines(): Int32Array;
  get_all_timelines(): Int32Array;
  get_present_ply(): number;
  is_white_turn(): boolean;
  is_in_check(for_white: boolean): boolean;
  get_timeline_info_json(timeline: number): TimelineInfo | null;
  get_board_json(timeline: number, ply: number): Board2D | null;
  get_legal_moves(timeline: number, ply: number, x: number, y: number): Move5D[];
  get_all_legal_moves(): Move5D[];
  make_move(move_json: Move5D): MoveOutcome;
  undo_move(): boolean;
  redo_move(): boolean;
  can_undo(): boolean;
  can_redo(): boolean;
  get_state_summary_json(): StateSummary;
  get_ai_analysis(depth: number, top_n: number): AiAnalysis;
  get_path_hash(): string;
  get_replay_code(): string;
  load_replay_code(code: string): Move5D[];
}

export interface WorkerAnalyzeRequest {
  requestId: number;
  moves: Move5D[];
  depth: number;
  topN: number;
}

export interface WorkerAnalyzeResponse {
  requestId: number;
  analysis?: AiAnalysis;
  error?: string;
}
