use crate::board::{Board2D, Coord5D, GameStatus, Move5D, Piece, PieceKind};
use crate::movegen::{is_coord_attacked, piece_attacks_coord};
use crate::multiverse::MultiverseState;
use rustc_hash::FxHashMap;
use serde::{Deserialize, Serialize};

const MAX_SEARCH_NODES: usize = 25_000;
const MATE_SCORE: i32 = 100_000;

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct CandidateMove {
    pub mv: Move5D,
    pub score_cp: i32,
    pub captures: Option<Piece>,
    pub branches_timeline: bool,
    pub gives_check: bool,
    pub notation: String,
    pub summary: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct ThreatAlert {
    pub attacker: Coord5D,
    pub attacker_piece: Piece,
    pub target_king: Coord5D,
    pub is_direct_check: bool,
    pub description: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct AiAnalysis {
    pub eval_score: i32,
    pub best_moves: Vec<CandidateMove>,
    pub threats: Vec<ThreatAlert>,
    pub nodes_searched: u32,
    pub depth_reached: u8,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Bound {
    Exact,
    Lower,
    Upper,
}

#[derive(Clone, Copy)]
struct TTEntry {
    depth: u8,
    score: i32,
    bound: Bound,
    best_move: Option<Move5D>,
}

struct SearchCtx {
    tt: FxHashMap<u64, TTEntry>,
    nodes: usize,
    node_limit: usize,
    aborted: bool,
}

impl SearchCtx {
    fn new(node_limit: usize) -> Self {
        Self {
            tt: FxHashMap::default(),
            nodes: 0,
            node_limit,
            aborted: false,
        }
    }
}

pub fn piece_value(kind: PieceKind) -> i32 {
    match kind {
        PieceKind::Pawn => 100,
        PieceKind::Knight => 320,
        PieceKind::Bishop => 330,
        PieceKind::Rook => 500,
        PieceKind::Queen => 900,
        PieceKind::King => 20_000,
    }
}

fn piece_name(kind: PieceKind) -> &'static str {
    match kind {
        PieceKind::Pawn => "Pawn",
        PieceKind::Knight => "Knight",
        PieceKind::Bishop => "Bishop",
        PieceKind::Rook => "Rook",
        PieceKind::Queen => "Queen",
        PieceKind::King => "King",
    }
}

fn piece_letter(kind: PieceKind) -> &'static str {
    match kind {
        PieceKind::Pawn => "",
        PieceKind::Knight => "N",
        PieceKind::Bishop => "B",
        PieceKind::Rook => "R",
        PieceKind::Queen => "Q",
        PieceKind::King => "K",
    }
}

fn format_square(x: u8, y: u8) -> String {
    let file = (b'a' + x.min(7)) as char;
    let rank = y + 1;
    format!("{file}{rank}")
}

fn format_timeline(t: i32) -> String {
    if t > 0 {
        format!("+{t}")
    } else {
        format!("{t}")
    }
}

fn splitmix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e3779b97f4a7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
    x ^ (x >> 31)
}

fn hash_state(state: &MultiverseState) -> u64 {
    let mut h = splitmix64((state.present_ply as u64) ^ 0x517cc1b727220a95);
    for &tid in &state.all_timeline_ids() {
        if let Some(info) = state.timelines.get(&tid) {
            let tip_ply = info.tip_ply;
            h ^= splitmix64(((tid as i64 as u64) << 16) ^ (tip_ply as u64) ^ (info.active as u64));
            if let Some(board) = state.boards.get(&(tid, tip_ply)) {
                for (sq_idx, &piece) in board.squares.iter().enumerate() {
                    if !piece.is_empty() {
                        let key = ((tid as i64 as u64) << 24)
                            ^ ((tip_ply as u64) << 12)
                            ^ ((sq_idx as u64) << 4)
                            ^ (piece as u64);
                        h ^= splitmix64(key);
                    }
                }
            }
        }
    }
    h
}

/// Evaluates `board` from White's perspective in centipawns.
fn evaluate_board_white(board: &Board2D) -> i32 {
    let mut score = 0i32;

    for y in 0..8u8 {
        for x in 0..8u8 {
            let piece = board.squares[(y as usize) * 8 + (x as usize)];
            let Some(kind) = piece.kind() else {
                continue;
            };
            let mut val = piece_value(kind);

            // Center control bonus
            if (x == 3 || x == 4) && (y == 3 || y == 4) {
                val += 24;
            } else if (2..=5).contains(&x) && (2..=5).contains(&y) {
                val += 8;
            }

            // Pawn advancement bonus
            if kind == PieceKind::Pawn {
                let advance = if piece.is_white() {
                    y as i32 - 1
                } else {
                    6 - y as i32
                };
                val += advance * 8;
            }

            if piece.is_white() {
                score += val;
            } else {
                score -= val;
            }
        }
    }

    score
}

/// Evaluates the entire multiverse from White's perspective in centipawns.
pub fn evaluate_state_white(state: &MultiverseState) -> i32 {
    let mut score = 0i32;

    for &tid in &state.all_timeline_ids() {
        let Some(info) = state.timelines.get(&tid) else {
            continue;
        };
        let Some(board) = state.boards.get(&(tid, info.tip_ply)) else {
            continue;
        };
        let board_score = evaluate_board_white(board);
        score += board_score;

        if info.active {
            if board_score > 120 {
                score += 150;
            } else if board_score < -120 {
                score -= 150;
            }
        } else {
            // Penalty for frozen/excessive branches that lag behind without compensation
            if info.created_by_white && board_score <= 150 {
                score -= 250;
            } else if !info.created_by_white && board_score >= -150 {
                score += 250;
            }
        }

        // Cross-timeline & local King safety penalty
        for (kx, ky) in board.find_kings(true) {
            let kc = Coord5D {
                timeline: tid,
                ply: info.tip_ply,
                x: kx,
                y: ky,
            };
            if is_coord_attacked(state, kc, false) {
                score -= 80;
            }
        }
        for (kx, ky) in board.find_kings(false) {
            let kc = Coord5D {
                timeline: tid,
                ply: info.tip_ply,
                x: kx,
                y: ky,
            };
            if is_coord_attacked(state, kc, true) {
                score += 80;
            }
        }
    }

    score
}

fn evaluate_for_side_to_move(state: &MultiverseState) -> i32 {
    let white_score = evaluate_state_white(state);
    if state.is_white_turn() {
        white_score
    } else {
        -white_score
    }
}

fn move_order_score(state: &MultiverseState, mv: Move5D, tt_best: Option<Move5D>) -> i32 {
    if Some(mv) == tt_best {
        return 1_000_000;
    }

    let mut score = 0i32;

    if let Some(dest_board) = state.boards.get(&(mv.to.timeline, mv.to.ply)) {
        if let Some(victim) = dest_board.get(mv.to.x, mv.to.y) {
            if let Some(vk) = victim.kind() {
                let attacker_val = state
                    .boards
                    .get(&(mv.from.timeline, mv.from.ply))
                    .and_then(|b| b.get(mv.from.x, mv.from.y))
                    .and_then(|p| p.kind())
                    .map(piece_value)
                    .unwrap_or(100);
                score += 10_000 + piece_value(vk) * 10 - attacker_val;
            }
        }
    }

    if let Some(promo) = mv.promotion {
        if let Some(pk) = promo.kind() {
            score += 8_000 + piece_value(pk);
        }
    }

    // Prioritize cross-timeline / temporal jumps moderately for tactical discovery
    if mv.to.timeline != mv.from.timeline || mv.to.ply != mv.from.ply {
        score += 300;
    }

    if (mv.to.x == 3 || mv.to.x == 4) && (mv.to.y == 3 || mv.to.y == 4) {
        score += 30;
    }

    score
}

fn alpha_beta(
    state: &MultiverseState,
    depth: u8,
    mut alpha: i32,
    mut beta: i32,
    ply_from_root: i32,
    ctx: &mut SearchCtx,
) -> i32 {
    ctx.nodes += 1;
    if ctx.nodes >= ctx.node_limit {
        ctx.aborted = true;
        return evaluate_for_side_to_move(state);
    }

    let hash = hash_state(state);
    let alpha_orig = alpha;
    let mut tt_best = None;

    if let Some(entry) = ctx.tt.get(&hash) {
        tt_best = entry.best_move;
        if entry.depth >= depth {
            match entry.bound {
                Bound::Exact => return entry.score,
                Bound::Lower => alpha = alpha.max(entry.score),
                Bound::Upper => beta = beta.min(entry.score),
            }
            if alpha >= beta {
                return entry.score;
            }
        }
    }

    let mut moves = state.all_legal_moves();
    if moves.is_empty() {
        return if state.is_in_check(state.is_white_turn()) {
            -MATE_SCORE + ply_from_root
        } else {
            0
        };
    }

    if depth == 0 {
        return evaluate_for_side_to_move(state);
    }

    moves.sort_by_cached_key(|&m| -move_order_score(state, m, tt_best));

    let moving_white = state.is_white_turn();
    let mut best_score = i32::MIN + 1;
    let mut best_move = None;

    for mv in moves {
        let mut next = state.clone();
        if next.make_move(mv).is_err() {
            continue;
        }

        // In 5D chess, a player with multiple active timelines at Present may move twice in a row.
        let same_player_continues = next.is_white_turn() == moving_white;
        let child_score = if same_player_continues {
            alpha_beta(&next, depth - 1, alpha, beta, ply_from_root + 1, ctx)
        } else {
            -alpha_beta(&next, depth - 1, -beta, -alpha, ply_from_root + 1, ctx)
        };

        if ctx.aborted {
            return best_score.max(evaluate_for_side_to_move(state));
        }

        if child_score > best_score {
            best_score = child_score;
            best_move = Some(mv);
        }
        if child_score > alpha {
            alpha = child_score;
        }
        if alpha >= beta {
            break;
        }
    }

    let bound = if best_score <= alpha_orig {
        Bound::Upper
    } else if best_score >= beta {
        Bound::Lower
    } else {
        Bound::Exact
    };

    ctx.tt.insert(
        hash,
        TTEntry {
            depth,
            score: best_score,
            bound,
            best_move,
        },
    );

    best_score
}

pub fn detect_threats(state: &MultiverseState) -> Vec<ThreatAlert> {
    let mut threats = Vec::new();
    let defender_white = state.is_white_turn();

    let mut friendly_kings = Vec::new();
    for &tid in &state.all_timeline_ids() {
        let Some(info) = state.timelines.get(&tid) else {
            continue;
        };
        let Some(board) = state.boards.get(&(tid, info.tip_ply)) else {
            continue;
        };
        for (kx, ky) in board.find_kings(defender_white) {
            friendly_kings.push(Coord5D {
                timeline: tid,
                ply: info.tip_ply,
                x: kx,
                y: ky,
            });
        }
    }

    if friendly_kings.is_empty() {
        return threats;
    }

    // Direct checks + cross-timeline / temporal ray threats
    for &atk_tid in &state.all_timeline_ids() {
        let Some(info) = state.timelines.get(&atk_tid) else {
            continue;
        };
        let atk_ply = info.tip_ply;
        let Some(board) = state.boards.get(&(atk_tid, atk_ply)) else {
            continue;
        };

        for y in 0..8u8 {
            for x in 0..8u8 {
                let piece = board.squares[(y as usize) * 8 + (x as usize)];
                if !piece.is_color(!defender_white) {
                    continue;
                }
                let Some(kind) = piece.kind() else {
                    continue;
                };
                let atk_coord = Coord5D {
                    timeline: atk_tid,
                    ply: atk_ply,
                    x,
                    y,
                };

                for &king_coord in &friendly_kings {
                    if atk_ply < king_coord.ply || (atk_ply - king_coord.ply) % 2 != 0 {
                        continue;
                    }

                    let is_direct = piece_attacks_coord(state, atk_coord, piece, king_coord);
                    if is_direct {
                        let scope = if atk_tid != king_coord.timeline && atk_ply != king_coord.ply {
                            "cross-timeline + temporal check"
                        } else if atk_tid != king_coord.timeline {
                            "cross-timeline check"
                        } else if atk_ply != king_coord.ply {
                            "temporal check"
                        } else {
                            "direct check"
                        };
                        threats.push(ThreatAlert {
                            attacker: atk_coord,
                            attacker_piece: piece,
                            target_king: king_coord,
                            is_direct_check: true,
                            description: format!(
                                "{} on T{} P{} {} threatens King on T{} P{} {} ({})",
                                piece_name(kind),
                                format_timeline(atk_tid),
                                atk_ply,
                                format_square(x, y),
                                format_timeline(king_coord.timeline),
                                king_coord.ply,
                                format_square(king_coord.x, king_coord.y),
                                scope
                            ),
                        });
                    } else if matches!(kind, PieceKind::Queen | PieceKind::Rook | PieceKind::Bishop)
                        && atk_tid != king_coord.timeline
                        && (atk_coord.x == king_coord.x && atk_coord.y == king_coord.y)
                    {
                        threats.push(ThreatAlert {
                            attacker: atk_coord,
                            attacker_piece: piece,
                            target_king: king_coord,
                            is_direct_check: false,
                            description: format!(
                                "{} on T{} P{} {} aligns on King file/rank at T{} P{} {}",
                                piece_name(kind),
                                format_timeline(atk_tid),
                                atk_ply,
                                format_square(x, y),
                                format_timeline(king_coord.timeline),
                                king_coord.ply,
                                format_square(king_coord.x, king_coord.y)
                            ),
                        });
                    }
                }
            }
        }
    }

    threats.truncate(6);
    threats
}

fn build_candidate_move(
    state: &MultiverseState,
    mv: Move5D,
    score_cp: i32,
) -> CandidateMove {
    let moving_piece = state
        .boards
        .get(&(mv.from.timeline, mv.from.ply))
        .and_then(|b| b.get(mv.from.x, mv.from.y))
        .unwrap_or(Piece::Empty);

    let captures = state
        .boards
        .get(&(mv.to.timeline, mv.to.ply))
        .and_then(|b| b.get(mv.to.x, mv.to.y))
        .filter(|p| !p.is_empty());

    let to_tip_ply = state
        .timelines
        .get(&mv.to.timeline)
        .map(|i| i.tip_ply)
        .unwrap_or(mv.to.ply);
    let branches_timeline =
        (mv.to.timeline != mv.from.timeline || mv.to.ply != mv.from.ply) && mv.to.ply < to_tip_ply;

    let mut next = state.clone();
    let gives_check = if next.make_move(mv).is_ok() {
        next.is_in_check(next.is_white_turn())
    } else {
        false
    };

    let letter = moving_piece.kind().map(piece_letter).unwrap_or("");
    let from_sq = format_square(mv.from.x, mv.from.y);
    let to_sq = format_square(mv.to.x, mv.to.y);
    let cap_mark = if captures.is_some() { "x" } else { "→" };
    let timeline_tag = if mv.from.timeline != mv.to.timeline || mv.from.ply != mv.to.ply {
        format!(
            " [T{}→T{} P{}]",
            format_timeline(mv.from.timeline),
            format_timeline(mv.to.timeline),
            mv.to.ply
        )
    } else {
        format!(" [T{} P{}]", format_timeline(mv.from.timeline), mv.from.ply)
    };
    let check_mark = if gives_check { "+" } else { "" };
    let notation = format!("{letter}{from_sq}{cap_mark}{to_sq}{timeline_tag}{check_mark}");

    let mut tags = Vec::new();
    if let Some(cap) = captures {
        if let Some(ck) = cap.kind() {
            tags.push(format!("captures {}", piece_name(ck)));
        }
    }
    if branches_timeline {
        tags.push("branches new timeline".to_string());
    } else if mv.to.timeline != mv.from.timeline {
        tags.push(format!("hops to Timeline {}", format_timeline(mv.to.timeline)));
    }
    if gives_check {
        tags.push("delivers check".to_string());
    }
    if let Some(promo) = mv.promotion {
        if let Some(pk) = promo.kind() {
            tags.push(format!("promotes to {}", piece_name(pk)));
        }
    }
    if tags.is_empty() {
        tags.push("develops position".to_string());
    }

    let summary = format!(
        "{} ({})",
        moving_piece.kind().map(piece_name).unwrap_or("Piece"),
        tags.join(", ")
    );

    CandidateMove {
        mv,
        score_cp,
        captures,
        branches_timeline,
        gives_check,
        notation,
        summary,
    }
}

/// Runs Iterative Deepening Alpha-Beta search and returns top candidate moves + threats.
/// `eval_score` is always reported from **White's perspective** (positive = White better).
pub fn analyze_position(state: &MultiverseState, max_depth: u8, top_n: usize) -> AiAnalysis {
    let target_depth = max_depth.clamp(1, 5);
    let top_n = top_n.max(1);
    let threats = detect_threats(state);

    let root_moves = state.all_legal_moves();
    if root_moves.is_empty() {
        let status = state.game_status();
        let eval_white = match status {
            GameStatus::Checkmate => {
                if state.is_white_turn() {
                    -MATE_SCORE
                } else {
                    MATE_SCORE
                }
            }
            _ => 0,
        };
        return AiAnalysis {
            eval_score: eval_white,
            best_moves: Vec::new(),
            threats,
            nodes_searched: 1,
            depth_reached: 0,
        };
    }

    let mut ctx = SearchCtx::new(MAX_SEARCH_NODES);
    let moving_white = state.is_white_turn();
    let mut best_scored: Vec<(Move5D, i32)> = root_moves.iter().map(|&m| (m, 0)).collect();
    let mut depth_reached = 0u8;

    for depth in 1..=target_depth {
        let mut current_scored = Vec::with_capacity(best_scored.len());
        let mut completed_depth = true;

        // Re-order root moves by previous iteration's scores
        for &(mv, _) in &best_scored {
            let mut next = state.clone();
            if next.make_move(mv).is_err() {
                continue;
            }

            let same_player_continues = next.is_white_turn() == moving_white;
            let score = if same_player_continues {
                alpha_beta(&next, depth - 1, -MATE_SCORE * 2, MATE_SCORE * 2, 1, &mut ctx)
            } else {
                -alpha_beta(&next, depth - 1, -MATE_SCORE * 2, MATE_SCORE * 2, 1, &mut ctx)
            };

            if ctx.aborted && depth > 1 {
                completed_depth = false;
                break;
            }
            current_scored.push((mv, score));
        }

        if completed_depth && !current_scored.is_empty() {
            current_scored.sort_by(|a, b| b.1.cmp(&a.1));
            best_scored = current_scored;
            depth_reached = depth;
        }
        if ctx.aborted {
            break;
        }
    }

    let best_side_score = best_scored.first().map(|x| x.1).unwrap_or(0);
    let eval_white = if moving_white {
        best_side_score
    } else {
        -best_side_score
    };

    let best_moves = best_scored
        .into_iter()
        .take(top_n)
        .map(|(mv, side_score)| {
            let cp_white = if moving_white { side_score } else { -side_score };
            build_candidate_move(state, mv, cp_white)
        })
        .collect();

    AiAnalysis {
        eval_score: eval_white,
        best_moves,
        threats,
        nodes_searched: ctx.nodes as u32,
        depth_reached,
    }
}
