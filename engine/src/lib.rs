pub mod board;

use board::Board2D;
use rustc_hash::FxHashMap;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Multiverse {
    boards: FxHashMap<(i32, u32), Board2D>,
    active_timelines: Vec<i32>,
    present_ply: u32,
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
        let mut boards = FxHashMap::default();
        boards.insert((0, 0), Board2D::standard_start());
        Self {
            boards,
            active_timelines: vec![0],
            present_ply: 0,
        }
    }

    pub fn get_active_timelines(&self) -> Vec<i32> {
        self.active_timelines.clone()
    }

    pub fn get_present_ply(&self) -> u32 {
        self.present_ply
    }

    pub fn get_board_json(&self, timeline: i32, ply: u32) -> Result<JsValue, JsValue> {
        match self.boards.get(&(timeline, ply)) {
            Some(board) => serde_wasm_bindgen::to_value(board)
                .map_err(|e| JsValue::from_str(&e.to_string())),
            None => Ok(JsValue::NULL),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::Piece;

    #[test]
    fn initializes_origin_board_at_ply_zero() {
        let mv = Multiverse::new();
        assert_eq!(mv.get_active_timelines(), vec![0]);
        assert_eq!(mv.get_present_ply(), 0);
        let board = mv.boards.get(&(0, 0)).expect("origin board must exist");
        assert!(board.is_white_turn);
        assert_eq!(board.get(4, 0), Some(Piece::WhiteKing));
        assert_eq!(board.get(4, 7), Some(Piece::BlackKing));
    }
}
