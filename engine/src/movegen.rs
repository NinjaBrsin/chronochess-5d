use crate::board::{Board2D, Coord5D, Move5D, Piece, PieceKind, TimelineInfo};
use rustc_hash::FxHashMap;

/// Read-only view of multiverse state needed for move generation and check detection.
pub trait MultiverseView {
    fn get_board(&self, timeline: i32, ply: u32) -> Option<&Board2D>;
    fn timeline_infos(&self) -> &FxHashMap<i32, TimelineInfo>;
}

const PROMOTION_KINDS: [PieceKind; 4] = [
    PieceKind::Queen,
    PieceKind::Rook,
    PieceKind::Bishop,
    PieceKind::Knight,
];

/// Generate all pseudo-legal moves for the piece at `from` (ignoring check).
pub fn generate_pseudo_legal_moves_for_piece<V: MultiverseView>(
    view: &V,
    from: Coord5D,
) -> Vec<Move5D> {
    let mut moves = Vec::new();

    let Some(info) = view.timeline_infos().get(&from.timeline) else {
        return moves;
    };
    if info.tip_ply != from.ply {
        return moves;
    }

    let Some(board) = view.get_board(from.timeline, from.ply) else {
        return moves;
    };
    let Some(piece) = board.get(from.x, from.y) else {
        return moves;
    };
    let Some(kind) = piece.kind() else {
        return moves;
    };

    let white = piece.is_white();
    if board.is_white_turn != white {
        return moves;
    }

    match kind {
        PieceKind::Pawn => generate_pawn_moves(view, from, white, &mut moves),
        PieceKind::Knight => generate_knight_moves(view, from, white, &mut moves),
        PieceKind::Bishop => generate_sliding_moves(view, from, white, 2, 2, 8, &mut moves),
        PieceKind::Rook => generate_sliding_moves(view, from, white, 1, 1, 8, &mut moves),
        PieceKind::Queen => generate_sliding_moves(view, from, white, 1, 4, 8, &mut moves),
        PieceKind::King => generate_sliding_moves(view, from, white, 1, 4, 1, &mut moves),
    }

    moves
}

/// Returns true if any tip-board piece of `attacker_white` can capture `target` in one move.
pub fn is_coord_attacked<V: MultiverseView>(
    view: &V,
    target: Coord5D,
    attacker_white: bool,
) -> bool {
    for (&atk_timeline, info) in view.timeline_infos() {
        let atk_ply = info.tip_ply;
        // Pieces can only attack backward in time (or at the same ply) with matching turn parity.
        if atk_ply < target.ply || (atk_ply - target.ply) % 2 != 0 {
            continue;
        }
        let Some(board) = view.get_board(atk_timeline, atk_ply) else {
            continue;
        };

        for y in 0..8u8 {
            for x in 0..8u8 {
                let piece = board.squares[(y as usize) * 8 + (x as usize)];
                if !piece.is_color(attacker_white) {
                    continue;
                }
                let origin = Coord5D {
                    timeline: atk_timeline,
                    ply: atk_ply,
                    x,
                    y,
                };
                if piece_attacks_coord(view, origin, piece, target) {
                    return true;
                }
            }
        }
    }
    false
}

/// Returns true if any King belonging to `king_white` on any tip board is currently attacked.
pub fn is_king_in_check<V: MultiverseView>(view: &V, king_white: bool) -> bool {
    for (&timeline, info) in view.timeline_infos() {
        let Some(board) = view.get_board(timeline, info.tip_ply) else {
            continue;
        };
        for (kx, ky) in board.find_kings(king_white) {
            let king_coord = Coord5D {
                timeline,
                ply: info.tip_ply,
                x: kx,
                y: ky,
            };
            if is_coord_attacked(view, king_coord, !king_white) {
                return true;
            }
        }
    }
    false
}

fn push_pawn_step(from: Coord5D, to: Coord5D, white: bool, moves: &mut Vec<Move5D>) {
    let promo_rank = if white { 7 } else { 0 };
    if to.y == promo_rank {
        for kind in PROMOTION_KINDS {
            moves.push(Move5D {
                from,
                to,
                promotion: Some(Piece::from_kind(kind, white)),
            });
        }
    } else {
        moves.push(Move5D {
            from,
            to,
            promotion: None,
        });
    }
}

fn generate_pawn_moves<V: MultiverseView>(
    view: &V,
    from: Coord5D,
    white: bool,
    moves: &mut Vec<Move5D>,
) {
    let forward_y: i8 = if white { 1 } else { -1 };
    let start_rank: u8 = if white { 1 } else { 6 };

    // 1. Spatial 1-step forward
    if let Some(ny) = checked_board_coord(from.y, forward_y) {
        if let Some(board) = view.get_board(from.timeline, from.ply) {
            if board.get(from.x, ny) == Some(Piece::Empty) {
                let to1 = Coord5D {
                    timeline: from.timeline,
                    ply: from.ply,
                    x: from.x,
                    y: ny,
                };
                push_pawn_step(from, to1, white, moves);

                // 2. Spatial 2-step forward from starting rank
                if from.y == start_rank {
                    if let Some(ny2) = checked_board_coord(from.y, 2 * forward_y) {
                        if board.get(from.x, ny2) == Some(Piece::Empty) {
                            moves.push(Move5D {
                                from,
                                to: Coord5D {
                                    timeline: from.timeline,
                                    ply: from.ply,
                                    x: from.x,
                                    y: ny2,
                                },
                                promotion: None,
                            });
                        }
                    }
                }
            }
        }

        // 3. Spatial diagonal captures
        for dx in [-1i8, 1i8] {
            if let Some(nx) = checked_board_coord(from.x, dx) {
                if let Some(board) = view.get_board(from.timeline, from.ply) {
                    if let Some(target) = board.get(nx, ny) {
                        if target.is_color(!white) {
                            push_pawn_step(
                                from,
                                Coord5D {
                                    timeline: from.timeline,
                                    ply: from.ply,
                                    x: nx,
                                    y: ny,
                                },
                                white,
                                moves,
                            );
                        }
                    }
                }
            }
        }
    }

    // 4. Pure timeline non-capture step (d_timeline = +/-1)
    for dl in [-1i32, 1i32] {
        let nl = from.timeline + dl;
        if let Some(board) = view.get_board(nl, from.ply) {
            if board.get(from.x, from.y) == Some(Piece::Empty) {
                moves.push(Move5D {
                    from,
                    to: Coord5D {
                        timeline: nl,
                        ply: from.ply,
                        x: from.x,
                        y: from.y,
                    },
                    promotion: None,
                });
            }
        }
    }

    // 5. Pure backward-in-time non-capture step (d_ply = -2)
    if let Some(np) = from.ply.checked_sub(2) {
        if let Some(board) = view.get_board(from.timeline, np) {
            if board.get(from.x, from.y) == Some(Piece::Empty) {
                moves.push(Move5D {
                    from,
                    to: Coord5D {
                        timeline: from.timeline,
                        ply: np,
                        x: from.x,
                        y: from.y,
                    },
                    promotion: None,
                });
            }
        }
    }

    // 6. Multiversal/Temporal diagonal captures:
    //    (d_timeline = +/-1, d_ply = -2) and (dy = forward_y, d_timeline = +/-1)
    if let Some(np) = from.ply.checked_sub(2) {
        for dl in [-1i32, 1i32] {
            let nl = from.timeline + dl;
            if let Some(board) = view.get_board(nl, np) {
                if let Some(target) = board.get(from.x, from.y) {
                    if target.is_color(!white) {
                        moves.push(Move5D {
                            from,
                            to: Coord5D {
                                timeline: nl,
                                ply: np,
                                x: from.x,
                                y: from.y,
                            },
                            promotion: None,
                        });
                    }
                }
            }
        }
    }

    if let Some(ny) = checked_board_coord(from.y, forward_y) {
        for dl in [-1i32, 1i32] {
            let nl = from.timeline + dl;
            if let Some(board) = view.get_board(nl, from.ply) {
                if let Some(target) = board.get(from.x, ny) {
                    if target.is_color(!white) {
                        moves.push(Move5D {
                            from,
                            to: Coord5D {
                                timeline: nl,
                                ply: from.ply,
                                x: from.x,
                                y: ny,
                            },
                            promotion: None,
                        });
                    }
                }
            }
        }
    }
}

fn generate_knight_moves<V: MultiverseView>(
    view: &V,
    from: Coord5D,
    white: bool,
    moves: &mut Vec<Move5D>,
) {
    // 4 axes: 0=x, 1=y, 2=timeline, 3=time (1 unit = -2 plies, strictly backward)
    for axis_a in 0..4u8 {
        let signs_a: &[i32] = if axis_a == 3 { &[-1] } else { &[-1, 1] };
        for &sa in signs_a {
            for axis_b in 0..4u8 {
                if axis_a == axis_b {
                    continue;
                }
                let signs_b: &[i32] = if axis_b == 3 { &[-1] } else { &[-1, 1] };
                for &sb in signs_b {
                    let mut d = [0i32; 4];
                    d[axis_a as usize] = 2 * sa;
                    d[axis_b as usize] = sb;

                    let Some(nx) = checked_board_coord(from.x, d[0] as i8) else {
                        continue;
                    };
                    let Some(ny) = checked_board_coord(from.y, d[1] as i8) else {
                        continue;
                    };
                    let nl = from.timeline + d[2];
                    let Some(np) = checked_ply_step(from.ply, d[3]) else {
                        continue;
                    };

                    let Some(board) = view.get_board(nl, np) else {
                        continue;
                    };
                    let Some(target) = board.get(nx, ny) else {
                        continue;
                    };
                    if target.is_empty() || target.is_color(!white) {
                        moves.push(Move5D {
                            from,
                            to: Coord5D {
                                timeline: nl,
                                ply: np,
                                x: nx,
                                y: ny,
                            },
                            promotion: None,
                        });
                    }
                }
            }
        }
    }
}

fn generate_sliding_moves<V: MultiverseView>(
    view: &V,
    from: Coord5D,
    white: bool,
    min_order: u8,
    max_order: u8,
    max_steps: u8,
    moves: &mut Vec<Move5D>,
) {
    for dx in [-1i8, 0, 1] {
        for dy in [-1i8, 0, 1] {
            for dl in [-1i32, 0, 1] {
                for dt in [-1i32, 0] {
                    let order = dx.unsigned_abs()
                        + dy.unsigned_abs()
                        + (dl.unsigned_abs() as u8)
                        + (dt.unsigned_abs() as u8);
                    if order < min_order || order > max_order || order == 0 {
                        continue;
                    }

                    for step in 1..=(max_steps as i32) {
                        let Some(nx) = checked_board_coord(from.x, dx * (step as i8)) else {
                            break;
                        };
                        let Some(ny) = checked_board_coord(from.y, dy * (step as i8)) else {
                            break;
                        };
                        let nl = from.timeline + dl * step;
                        let Some(np) = checked_ply_step(from.ply, dt * step) else {
                            break;
                        };

                        let Some(board) = view.get_board(nl, np) else {
                            break;
                        };
                        let Some(target) = board.get(nx, ny) else {
                            break;
                        };

                        if target.is_empty() {
                            moves.push(Move5D {
                                from,
                                to: Coord5D {
                                    timeline: nl,
                                    ply: np,
                                    x: nx,
                                    y: ny,
                                },
                                promotion: None,
                            });
                        } else {
                            if target.is_color(!white) {
                                moves.push(Move5D {
                                    from,
                                    to: Coord5D {
                                        timeline: nl,
                                        ply: np,
                                        x: nx,
                                        y: ny,
                                    },
                                    promotion: None,
                                });
                            }
                            break;
                        }
                    }
                }
            }
        }
    }
}

/// Fast geometric check for whether `piece` at `origin` directly attacks `target`
/// along a valid 4-axis capture path (without allocating a move vector).
pub fn piece_attacks_coord<V: MultiverseView>(
    view: &V,
    origin: Coord5D,
    piece: Piece,
    target: Coord5D,
) -> bool {
    let Some(kind) = piece.kind() else {
        return false;
    };
    if origin == target {
        return false;
    }

    let dx_total = (target.x as i32) - (origin.x as i32);
    let dy_total = (target.y as i32) - (origin.y as i32);
    let dl_total = target.timeline - origin.timeline;
    let dply_total = (target.ply as i64) - (origin.ply as i64);

    // Pieces cannot travel forward in time or land on odd-ply offsets.
    if dply_total > 0 || dply_total % 2 != 0 {
        return false;
    }
    let dt_total = (dply_total / 2) as i32; // <= 0

    match kind {
        PieceKind::Pawn => {
            let forward_y = if piece.is_white() { 1 } else { -1 };
            (dt_total == 0 && dl_total == 0 && dy_total == forward_y && dx_total.abs() == 1)
                || (dt_total == -1 && dl_total.abs() == 1 && dx_total == 0 && dy_total == 0)
                || (dt_total == 0 && dl_total.abs() == 1 && dx_total == 0 && dy_total == forward_y)
        }
        PieceKind::Knight => {
            let mut vals = [dx_total.abs(), dy_total.abs(), dl_total.abs(), dt_total.abs()];
            vals.sort_unstable();
            vals == [0, 0, 1, 2]
        }
        PieceKind::King => {
            dx_total.abs() <= 1 && dy_total.abs() <= 1 && dl_total.abs() <= 1 && dt_total.abs() <= 1
        }
        PieceKind::Rook | PieceKind::Bishop | PieceKind::Queen => {
            let (min_order, max_order) = match kind {
                PieceKind::Rook => (1, 1),
                PieceKind::Bishop => (2, 2),
                PieceKind::Queen => (1, 4),
                _ => unreachable!(),
            };

            let mut order = 0usize;
            let mut steps = 0i32;
            for v in [dx_total, dy_total, dl_total, dt_total] {
                if v != 0 {
                    let av = v.abs();
                    if order == 0 {
                        steps = av;
                    } else if av != steps {
                        return false;
                    }
                    order += 1;
                }
            }
            if order < min_order || order > max_order || steps == 0 {
                return false;
            }

            let sx = dx_total.signum();
            let sy = dy_total.signum();
            let sl = dl_total.signum();
            let st = dt_total.signum();

            for step in 1..steps {
                let nx = (origin.x as i32 + sx * step) as u8;
                let ny = (origin.y as i32 + sy * step) as u8;
                let nl = origin.timeline + sl * step;
                let np = (origin.ply as i64 + (st as i64) * 2 * (step as i64)) as u32;

                let Some(board) = view.get_board(nl, np) else {
                    return false;
                };
                if board.get(nx, ny) != Some(Piece::Empty) {
                    return false;
                }
            }
            true
        }
    }
}

fn checked_board_coord(base: u8, delta: i8) -> Option<u8> {
    let v = (base as i16) + (delta as i16);
    if (0..8).contains(&v) {
        Some(v as u8)
    } else {
        None
    }
}

fn checked_ply_step(ply: u32, dt_units: i32) -> Option<u32> {
    let new_ply = (ply as i64) + (dt_units as i64) * 2;
    if new_ply >= 0 {
        Some(new_ply as u32)
    } else {
        None
    }
}
