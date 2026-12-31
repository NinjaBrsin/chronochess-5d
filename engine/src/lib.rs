pub mod ai;
pub mod board;
pub mod movegen;
pub mod multiverse;
pub mod replay;

use ai::analyze_position;
use board::{Coord5D, Move5D};
use multiverse::MultiverseState;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Multiverse {
    state: MultiverseState,
}

impl Default for Multiverse {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl Multiverse {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            state: MultiverseState::new(),
        }
    }

    pub fn get_active_timelines(&self) -> Vec<i32> {
        self.state.active_timelines.clone()
    }

    pub fn get_all_timelines(&self) -> Vec<i32> {
        self.state.all_timeline_ids()
    }

    pub fn get_present_ply(&self) -> u32 {
        self.state.present_ply
    }

    pub fn is_white_turn(&self) -> bool {
        self.state.is_white_turn()
    }

    pub fn is_in_check(&self, for_white: bool) -> bool {
        self.state.is_in_check(for_white)
    }

    pub fn get_timeline_info_json(&self, timeline: i32) -> Result<JsValue, JsValue> {
        match self.state.timelines.get(&timeline) {
            Some(info) => serde_wasm_bindgen::to_value(info)
                .map_err(|e| JsValue::from_str(&e.to_string())),
            None => Ok(JsValue::NULL),
        }
    }

    pub fn get_board_json(&self, timeline: i32, ply: u32) -> Result<JsValue, JsValue> {
        match self.state.boards.get(&(timeline, ply)) {
            Some(board) => serde_wasm_bindgen::to_value(board)
                .map_err(|e| JsValue::from_str(&e.to_string())),
            None => Ok(JsValue::NULL),
        }
    }

    pub fn get_legal_moves(
        &self,
        timeline: i32,
        ply: u32,
        x: u8,
        y: u8,
    ) -> Result<JsValue, JsValue> {
        let moves = self.state.legal_moves_for_piece(Coord5D {
            timeline,
            ply,
            x,
            y,
        });
        serde_wasm_bindgen::to_value(&moves).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn get_all_legal_moves(&self) -> Result<JsValue, JsValue> {
        let moves = self.state.all_legal_moves();
        serde_wasm_bindgen::to_value(&moves).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn make_move(&mut self, move_json: JsValue) -> Result<JsValue, JsValue> {
        let mv: Move5D = serde_wasm_bindgen::from_value(move_json)
            .map_err(|e| JsValue::from_str(&format!("Invalid Move5D payload: {e}")))?;

        let outcome = self
            .state
            .make_move(mv)
            .map_err(|e| JsValue::from_str(&e))?;

        serde_wasm_bindgen::to_value(&outcome).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn undo_move(&mut self) -> bool {
        self.state.undo_move()
    }

    pub fn redo_move(&mut self) -> bool {
        self.state.redo_move()
    }

    pub fn can_undo(&self) -> bool {
        self.state.can_undo()
    }

    pub fn can_redo(&self) -> bool {
        self.state.can_redo()
    }

    pub fn get_state_summary_json(&self) -> Result<JsValue, JsValue> {
        serde_wasm_bindgen::to_value(&self.state.state_summary())
            .map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn get_ai_analysis(&self, depth: u8, top_n: usize) -> Result<JsValue, JsValue> {
        let analysis = analyze_position(&self.state, depth, top_n);
        serde_wasm_bindgen::to_value(&analysis).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn get_path_hash(&self) -> String {
        self.state.path_hash()
    }

    pub fn get_replay_code(&self) -> String {
        self.state.replay_code()
    }

    pub fn load_replay_code(&mut self, code: &str) -> Result<JsValue, JsValue> {
        let moves = self
            .state
            .load_replay_code(code)
            .map_err(|e| JsValue::from_str(&e))?;
        serde_wasm_bindgen::to_value(&moves).map_err(|e| JsValue::from_str(&e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::{Board2D, Coord5D, GameStatus, Move5D, Piece, TimelineInfo};
    use rustc_hash::FxHashMap;

    fn coord(timeline: i32, ply: u32, x: u8, y: u8) -> Coord5D {
        Coord5D {
            timeline,
            ply,
            x,
            y,
        }
    }

    #[test]
    fn initializes_origin_board_and_opening_moves() {
        let mv = Multiverse::new();
        assert_eq!(mv.get_active_timelines(), vec![0]);
        assert_eq!(mv.get_present_ply(), 0);
        assert!(mv.is_white_turn());

        let board = mv.state.boards.get(&(0, 0)).expect("origin board must exist");
        assert_eq!(board.get(4, 0), Some(Piece::WhiteKing));
        assert_eq!(board.get(4, 7), Some(Piece::BlackKing));

        // 16 pawn moves (8x2) + 4 knight moves = 20 legal opening moves
        assert_eq!(mv.state.all_legal_moves().len(), 20);
    }

    #[test]
    fn executes_spatial_moves_and_undo() {
        let mut mv = Multiverse::new();
        let e2_e4 = Move5D {
            from: coord(0, 0, 4, 1),
            to: coord(0, 0, 4, 3),
            promotion: None,
        };
        let outcome = mv.state.make_move(e2_e4).expect("e2-e4 must be legal");
        assert!(!outcome.branched);
        assert_eq!(outcome.present_ply, 1);
        assert!(!mv.is_white_turn());

        let b1 = mv.state.boards.get(&(0, 1)).expect("ply 1 must exist");
        assert_eq!(b1.get(4, 1), Some(Piece::Empty));
        assert_eq!(b1.get(4, 3), Some(Piece::WhitePawn));

        assert!(mv.undo_move());
        assert_eq!(mv.get_present_ply(), 0);
        assert!(mv.is_white_turn());
        assert!(!mv.state.boards.contains_key(&(0, 1)));
        assert!(mv.can_redo());

        assert!(mv.redo_move());
        assert_eq!(mv.get_present_ply(), 1);
        assert!(!mv.is_white_turn());
        assert!(mv.state.boards.contains_key(&(0, 1)));
        assert!(!mv.can_redo());
    }

    #[test]
    fn time_travel_branches_new_timeline_and_updates_present() {
        let mut mv = Multiverse::new();

        // Ply 0 -> 1: White Nf3
        mv.state
            .make_move(Move5D {
                from: coord(0, 0, 6, 0),
                to: coord(0, 0, 5, 2),
                promotion: None,
            })
            .unwrap();
        // Ply 1 -> 2: Black Nc6
        mv.state
            .make_move(Move5D {
                from: coord(0, 1, 1, 7),
                to: coord(0, 1, 2, 5),
                promotion: None,
            })
            .unwrap();
        // Ply 2 -> 3: White Rg1 -> Rf1? First move pawn h2-h4? Actually move e2-e4 so Rg1 isn't needed;
        // White Nf3 can jump back in time from (0, 2, 5, 2) to (0, 0, 6, 2) (dx=+1, dt=-1 -> d_ply=-2)!
        // Wait: (0, 0, 6, 2) is empty, and Knight jumps 2 along time (d_ply=-4)? No, 1 along time (d_ply=-2) and 2 along x/y!
        // At (0, 2, 5, 2), White Knight jumps dx = +2, dt = -1 (d_ply = -2) -> (0, 0, 7, 2) (empty!)
        let time_jump = Move5D {
            from: coord(0, 2, 5, 2),
            to: coord(0, 0, 7, 2),
            promotion: None,
        };
        let legal_knight = mv.state.legal_moves_for_piece(coord(0, 2, 5, 2));
        assert!(
            legal_knight.contains(&time_jump),
            "Knight must be able to jump 2 spatial + 1 time unit backward"
        );

        let outcome = mv.state.make_move(time_jump).expect("time jump succeeds");
        assert!(outcome.branched);
        assert_eq!(outcome.active_timelines, vec![0, 1]);
        // Timeline 0 moved 2 -> 3; Timeline +1 branched from ply 0 -> ply 1. Min = 1.
        assert_eq!(outcome.present_ply, 1);

        let origin_tip = mv.state.boards.get(&(0, 3)).unwrap();
        assert_eq!(origin_tip.get(5, 2), Some(Piece::Empty));

        let branch_tip = mv.state.boards.get(&(1, 1)).unwrap();
        assert_eq!(branch_tip.get(7, 2), Some(Piece::WhiteKnight));
        assert!(!branch_tip.is_white_turn);

        // Undo must cleanly remove timeline +1 and restore present_ply = 2
        assert!(mv.undo_move());
        assert_eq!(mv.get_active_timelines(), vec![0]);
        assert_eq!(mv.get_present_ply(), 2);
    }

    #[test]
    fn detects_cross_timeline_check_and_filters_illegal_moves() {
        let mut boards = FxHashMap::default();
        let mut b0 = Board2D::empty(true);
        b0.set(4, 0, Piece::WhiteKing);
        b0.set(0, 0, Piece::WhiteRook);
        b0.set(4, 7, Piece::BlackKing);

        let mut b1 = Board2D::empty(true);
        b1.set(4, 0, Piece::BlackRook); // Directly aligned on (4, 0) across timeline +1!
        b1.set(4, 7, Piece::BlackKing);

        boards.insert((0, 0), b0);
        boards.insert((1, 0), b1);

        let mut timelines = FxHashMap::default();
        timelines.insert(
            0,
            TimelineInfo {
                id: 0,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );
        timelines.insert(
            1,
            TimelineInfo {
                id: 1,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );

        let state = MultiverseState::from_boards(boards, timelines);
        assert!(state.is_in_check(true));
        assert_eq!(state.game_status(), GameStatus::Check);

        // On timeline 0, White King cannot stay on (4, 0); moving Rook a1->a2 on timeline 0
        // wouldn't resolve the cross-timeline check if it were the last move, wait: here +1 is also at ply 0 (White's turn),
        // let's check King's legal moves on (0, 0, 4, 0):
        let king_moves = state.legal_moves_for_piece(coord(0, 0, 4, 0));
        // King moving to (3, 0) on timeline 0 is safe from BlackRook at (1, 0, 4, 0)
        assert!(king_moves.contains(&Move5D {
            from: coord(0, 0, 4, 0),
            to: coord(0, 0, 3, 0),
            promotion: None,
        }));
        // King capturing BlackRook across timeline (0, 0, 4, 0) -> (1, 0, 4, 0) is also legal!
        assert!(king_moves.contains(&Move5D {
            from: coord(0, 0, 4, 0),
            to: coord(1, 0, 4, 0),
            promotion: None,
        }));
    }

    #[test]
    fn enforces_excess_branch_inactivity_rule() {
        let mut boards = FxHashMap::default();
        boards.insert((0, 0), Board2D::standard_start());
        boards.insert((1, 0), Board2D::standard_start());
        boards.insert((2, 0), Board2D::standard_start());

        let mut timelines = FxHashMap::default();
        timelines.insert(
            0,
            TimelineInfo {
                id: 0,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );
        timelines.insert(
            1,
            TimelineInfo {
                id: 1,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );
        timelines.insert(
            2,
            TimelineInfo {
                id: 2,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );

        let state = MultiverseState::from_boards(boards, timelines);
        // 0 Black branches -> White gets at most 0 + 1 = 1 active positive branch (+1). +2 is inactive!
        assert_eq!(state.active_timelines, vec![0, 1]);
        assert_eq!(state.all_timeline_ids(), vec![0, 1, 2]);
        assert!(!state.timelines.get(&2).unwrap().active);
    }

    #[test]
    fn ai_finds_top_moves_and_detects_cross_timeline_threat() {
        let mut boards = FxHashMap::default();
        let mut b0 = Board2D::empty(true);
        b0.set(4, 0, Piece::WhiteKing);
        b0.set(0, 0, Piece::WhiteRook);
        b0.set(4, 7, Piece::BlackKing);

        let mut b1 = Board2D::empty(true);
        b1.set(0, 7, Piece::WhiteKing);
        b1.set(4, 0, Piece::BlackQueen);
        b1.set(4, 7, Piece::BlackKing);

        boards.insert((0, 0), b0);
        boards.insert((1, 0), b1);

        let mut timelines = FxHashMap::default();
        timelines.insert(
            0,
            TimelineInfo {
                id: 0,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );
        timelines.insert(
            1,
            TimelineInfo {
                id: 1,
                start_ply: 0,
                tip_ply: 0,
                created_by_white: true,
                active: true,
            },
        );

        let state = MultiverseState::from_boards(boards, timelines);
        let analysis = analyze_position(&state, 2, 3);
        assert!(!analysis.best_moves.is_empty());
        assert!(!analysis.threats.is_empty());
        assert!(analysis.threats.iter().any(|t| t.is_direct_check));
        // Best move should capture the BlackQueen across timeline +1 with the WhiteKing!
        assert_eq!(
            analysis.best_moves[0].mv,
            Move5D {
                from: coord(0, 0, 4, 0),
                to: coord(1, 0, 4, 0),
                promotion: None,
            }
        );
    }

    #[test]
    fn move_path_hash_is_deterministic_and_alphanumeric() {
        let mut mv1 = Multiverse::new();
        let mut mv2 = Multiverse::new();

        let d2_d4 = Move5D {
            from: coord(0, 0, 3, 1),
            to: coord(0, 0, 3, 3),
            promotion: None,
        };
        let e2_e4 = Move5D {
            from: coord(0, 0, 4, 1),
            to: coord(0, 0, 4, 3),
            promotion: None,
        };

        mv1.state.make_move(d2_d4).unwrap();
        mv2.state.make_move(d2_d4).unwrap();

        let h1 = mv1.get_path_hash();
        let h2 = mv2.get_path_hash();
        assert_eq!(h1, h2);
        assert_eq!(h1.len(), 10);
        assert!(h1.chars().all(|c| c.is_ascii_alphanumeric()));

        let mut mv3 = Multiverse::new();
        mv3.state.make_move(e2_e4).unwrap();
        assert_ne!(h1, mv3.get_path_hash());
    }

    #[test]
    fn base62_replay_roundtrips_multi_timeline_branching_game() {
        let mut mv = Multiverse::new();

        mv.state
            .make_move(Move5D {
                from: coord(0, 0, 6, 0),
                to: coord(0, 0, 5, 2),
                promotion: None,
            })
            .unwrap();
        mv.state
            .make_move(Move5D {
                from: coord(0, 1, 1, 7),
                to: coord(0, 1, 2, 5),
                promotion: None,
            })
            .unwrap();
        // Branch into T+1
        mv.state
            .make_move(Move5D {
                from: coord(0, 2, 5, 2),
                to: coord(0, 0, 7, 2),
                promotion: None,
            })
            .unwrap();
        // Play on the newly branched timeline T+1
        mv.state
            .make_move(Move5D {
                from: coord(1, 1, 4, 6),
                to: coord(1, 1, 4, 4),
                promotion: None,
            })
            .unwrap();

        let original_hash = mv.get_path_hash();
        let code = mv.get_replay_code();
        assert_eq!(code.len(), 8);
        assert!(code.chars().all(|c| c.is_ascii_alphanumeric()));

        let mut replayed = Multiverse::new();
        let decoded = replayed.state.load_replay_code(&code).expect("replay succeeds");
        assert_eq!(decoded.len(), 4);
        assert_eq!(replayed.get_path_hash(), original_hash);
        assert_eq!(replayed.get_active_timelines(), vec![0, 1]);
        assert_eq!(replayed.get_present_ply(), 2);
    }
}
