use crate::board::{Board2D, Coord5D, GameStatus, Move5D, Piece, TimelineInfo};
use crate::movegen::{
    generate_pseudo_legal_moves_for_piece, is_coord_attacked, is_king_in_check, MultiverseView,
};
use crate::replay::{compute_path_hash, decode_replay_code, encode_moves_base62};
use rustc_hash::FxHashMap;
use serde::{Deserialize, Serialize};

#[derive(Clone)]
struct MultiverseSnapshot {
    boards: FxHashMap<(i32, u32), Board2D>,
    timelines: FxHashMap<i32, TimelineInfo>,
    active_timelines: Vec<i32>,
    present_ply: u32,
    next_pos_timeline: i32,
    next_neg_timeline: i32,
    moves_played: Vec<Move5D>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct MoveOutcome {
    pub branched: bool,
    pub present_ply: u32,
    pub active_timelines: Vec<i32>,
    pub all_timelines: Vec<i32>,
    pub is_white_turn: bool,
    pub in_check: bool,
    pub game_status: GameStatus,
    pub path_hash: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct StateSummary {
    pub present_ply: u32,
    pub active_timelines: Vec<i32>,
    pub all_timelines: Vec<i32>,
    pub is_white_turn: bool,
    pub in_check: bool,
    pub game_status: GameStatus,
    pub path_hash: String,
    pub replay_code: String,
}

#[derive(Clone)]
pub struct MultiverseState {
    pub boards: FxHashMap<(i32, u32), Board2D>,
    pub timelines: FxHashMap<i32, TimelineInfo>,
    pub active_timelines: Vec<i32>,
    pub present_ply: u32,
    next_pos_timeline: i32,
    next_neg_timeline: i32,
    pub moves_played: Vec<Move5D>,
    history: Vec<MultiverseSnapshot>,
    redo_stack: Vec<MultiverseSnapshot>,
}

impl MultiverseView for MultiverseState {
    fn get_board(&self, timeline: i32, ply: u32) -> Option<&Board2D> {
        self.boards.get(&(timeline, ply))
    }

    fn timeline_infos(&self) -> &FxHashMap<i32, TimelineInfo> {
        &self.timelines
    }
}

impl Default for MultiverseState {
    fn default() -> Self {
        Self::new()
    }
}

impl MultiverseState {
    pub fn new() -> Self {
        let mut boards = FxHashMap::default();
        boards.insert((0, 0), Board2D::standard_start());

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

        Self {
            boards,
            timelines,
            active_timelines: vec![0],
            present_ply: 0,
            next_pos_timeline: 1,
            next_neg_timeline: -1,
            moves_played: Vec::new(),
            history: Vec::new(),
            redo_stack: Vec::new(),
        }
    }

    /// Construct a custom multiverse state for unit tests or preset scenarios.
    pub fn from_boards(
        boards: FxHashMap<(i32, u32), Board2D>,
        timelines: FxHashMap<i32, TimelineInfo>,
    ) -> Self {
        let max_pos = timelines.keys().copied().filter(|&id| id > 0).max().unwrap_or(0);
        let min_neg = timelines.keys().copied().filter(|&id| id < 0).min().unwrap_or(0);

        let mut state = Self {
            boards,
            timelines,
            active_timelines: Vec::new(),
            present_ply: 0,
            next_pos_timeline: max_pos + 1,
            next_neg_timeline: min_neg - 1,
            moves_played: Vec::new(),
            history: Vec::new(),
            redo_stack: Vec::new(),
        };
        state.recompute_present();
        state
    }

    pub fn is_white_turn(&self) -> bool {
        self.present_ply % 2 == 0
    }

    pub fn all_timeline_ids(&self) -> Vec<i32> {
        let mut ids: Vec<i32> = self.timelines.keys().copied().collect();
        ids.sort_unstable();
        ids
    }

    pub fn is_in_check(&self, for_white: bool) -> bool {
        is_king_in_check(self, for_white)
    }

    pub fn legal_moves_for_piece(&self, from: Coord5D) -> Vec<Move5D> {
        let Some(info) = self.timelines.get(&from.timeline) else {
            return Vec::new();
        };
        if info.tip_ply != from.ply {
            return Vec::new();
        }
        let Some(board) = self.boards.get(&(from.timeline, from.ply)) else {
            return Vec::new();
        };
        if board.is_white_turn != self.is_white_turn() {
            return Vec::new();
        }

        generate_pseudo_legal_moves_for_piece(self, from)
            .into_iter()
            .filter(|&mv| self.passes_check_rules(mv))
            .collect()
    }

    pub fn all_legal_moves(&self) -> Vec<Move5D> {
        let mut moves = Vec::new();
        let current_white = self.is_white_turn();

        for &timeline in &self.all_timeline_ids() {
            let Some(info) = self.timelines.get(&timeline) else {
                continue;
            };
            let ply = info.tip_ply;
            let Some(board) = self.boards.get(&(timeline, ply)) else {
                continue;
            };
            if board.is_white_turn != current_white {
                continue;
            }

            for y in 0..8u8 {
                for x in 0..8u8 {
                    let piece = board.squares[(y as usize) * 8 + (x as usize)];
                    if !piece.is_color(current_white) {
                        continue;
                    }
                    let from = Coord5D {
                        timeline,
                        ply,
                        x,
                        y,
                    };
                    for mv in generate_pseudo_legal_moves_for_piece(self, from) {
                        if self.passes_check_rules(mv) {
                            moves.push(mv);
                        }
                    }
                }
            }
        }
        moves
    }

    pub fn make_move(&mut self, mv: Move5D) -> Result<MoveOutcome, String> {
        let legal = self.legal_moves_for_piece(mv.from);
        if !legal.contains(&mv) {
            return Err(format!("Illegal move: {:?}", mv));
        }

        self.push_snapshot();
        self.redo_stack.clear();
        let (branched, _) = self.apply_move_unchecked(mv)?;
        self.moves_played.push(mv);

        let is_white_turn = self.is_white_turn();
        let in_check = self.is_in_check(is_white_turn);
        let game_status = self.game_status();

        Ok(MoveOutcome {
            branched,
            present_ply: self.present_ply,
            active_timelines: self.active_timelines.clone(),
            all_timelines: self.all_timeline_ids(),
            is_white_turn,
            in_check,
            game_status,
            path_hash: self.path_hash(),
        })
    }

    pub fn can_undo(&self) -> bool {
        !self.history.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo_stack.is_empty()
    }

    pub fn undo_move(&mut self) -> bool {
        let Some(snapshot) = self.history.pop() else {
            return false;
        };
        let current = self.capture_snapshot();
        self.redo_stack.push(current);
        self.restore_snapshot(snapshot);
        true
    }

    pub fn redo_move(&mut self) -> bool {
        let Some(snapshot) = self.redo_stack.pop() else {
            return false;
        };
        let current = self.capture_snapshot();
        self.history.push(current);
        self.restore_snapshot(snapshot);
        true
    }

    pub fn path_hash(&self) -> String {
        compute_path_hash(&self.moves_played)
    }

    pub fn replay_code(&self) -> String {
        encode_moves_base62(&self.moves_played).unwrap_or_default()
    }

    pub fn load_replay_code(&mut self, code: &str) -> Result<Vec<Move5D>, String> {
        let (new_state, decoded_moves) = decode_replay_code(code)?;
        *self = new_state;
        Ok(decoded_moves)
    }

    pub fn game_status(&self) -> GameStatus {
        let current_white = self.is_white_turn();
        let in_check = self.is_in_check(current_white);
        let has_legal = !self.all_legal_moves().is_empty();

        match (in_check, has_legal) {
            (true, true) => GameStatus::Check,
            (true, false) => GameStatus::Checkmate,
            (false, false) => GameStatus::Stalemate,
            (false, true) => GameStatus::Ongoing,
        }
    }

    pub fn state_summary(&self) -> StateSummary {
        let is_white_turn = self.is_white_turn();
        StateSummary {
            present_ply: self.present_ply,
            active_timelines: self.active_timelines.clone(),
            all_timelines: self.all_timeline_ids(),
            is_white_turn,
            in_check: self.is_in_check(is_white_turn),
            game_status: self.game_status(),
            path_hash: self.path_hash(),
            replay_code: self.replay_code(),
        }
    }

    fn clone_without_history(&self) -> Self {
        Self {
            boards: self.boards.clone(),
            timelines: self.timelines.clone(),
            active_timelines: self.active_timelines.clone(),
            present_ply: self.present_ply,
            next_pos_timeline: self.next_pos_timeline,
            next_neg_timeline: self.next_neg_timeline,
            moves_played: Vec::new(),
            history: Vec::new(),
            redo_stack: Vec::new(),
        }
    }

    fn capture_snapshot(&self) -> MultiverseSnapshot {
        MultiverseSnapshot {
            boards: self.boards.clone(),
            timelines: self.timelines.clone(),
            active_timelines: self.active_timelines.clone(),
            present_ply: self.present_ply,
            next_pos_timeline: self.next_pos_timeline,
            next_neg_timeline: self.next_neg_timeline,
            moves_played: self.moves_played.clone(),
        }
    }

    fn restore_snapshot(&mut self, snapshot: MultiverseSnapshot) {
        self.boards = snapshot.boards;
        self.timelines = snapshot.timelines;
        self.active_timelines = snapshot.active_timelines;
        self.present_ply = snapshot.present_ply;
        self.next_pos_timeline = snapshot.next_pos_timeline;
        self.next_neg_timeline = snapshot.next_neg_timeline;
        self.moves_played = snapshot.moves_played;
    }

    fn push_snapshot(&mut self) {
        let snap = self.capture_snapshot();
        self.history.push(snap);
    }

    fn passes_check_rules(&self, mv: Move5D) -> bool {
        let moving_white = self.is_white_turn();
        let mut sim = self.clone_without_history();
        let Ok((_branched, touched_timelines)) = sim.apply_move_unchecked(mv) else {
            return false;
        };

        // If the turn passes to the opponent, or the current player has no pseudo-legal
        // moves remaining in the turn, no friendly King anywhere may remain in check.
        if sim.is_white_turn() != moving_white || !Self::has_any_pseudo_legal_moves(&sim, moving_white) {
            return !is_king_in_check(&sim, moving_white);
        }

        // If the current player still has other active timelines at the Present,
        // ensure the moved/created boards themselves do not leave a King exposed.
        for tid in touched_timelines {
            let Some(info) = sim.timelines.get(&tid) else {
                continue;
            };
            let Some(board) = sim.boards.get(&(tid, info.tip_ply)) else {
                continue;
            };
            for (kx, ky) in board.find_kings(moving_white) {
                let king_coord = Coord5D {
                    timeline: tid,
                    ply: info.tip_ply,
                    x: kx,
                    y: ky,
                };
                if is_coord_attacked(&sim, king_coord, !moving_white) {
                    return false;
                }
            }
        }
        true
    }

    fn has_any_pseudo_legal_moves(state: &Self, for_white: bool) -> bool {
        for &tid in &state.all_timeline_ids() {
            let Some(info) = state.timelines.get(&tid) else {
                continue;
            };
            let ply = info.tip_ply;
            let Some(board) = state.boards.get(&(tid, ply)) else {
                continue;
            };
            if board.is_white_turn != for_white {
                continue;
            }
            for y in 0..8u8 {
                for x in 0..8u8 {
                    if !board.squares[(y as usize) * 8 + (x as usize)].is_color(for_white) {
                        continue;
                    }
                    let from = Coord5D {
                        timeline: tid,
                        ply,
                        x,
                        y,
                    };
                    if !generate_pseudo_legal_moves_for_piece(state, from).is_empty() {
                        return true;
                    }
                }
            }
        }
        false
    }

    /// Applies `mv` to this multiverse state and returns `(branched, touched_timeline_ids)`.
    fn apply_move_unchecked(&mut self, mv: Move5D) -> Result<(bool, Vec<i32>), String> {
        let from_board = self
            .boards
            .get(&(mv.from.timeline, mv.from.ply))
            .cloned()
            .ok_or_else(|| "Origin board does not exist".to_string())?;

        let moving_piece = from_board
            .get(mv.from.x, mv.from.y)
            .ok_or_else(|| "Origin square out of bounds".to_string())?;
        if moving_piece.is_empty() {
            return Err("No piece on origin square".to_string());
        }

        let arriving_piece = mv.promotion.unwrap_or(moving_piece);

        // Case 1: Same-board move (always non-branching because origin is a tip board).
        if mv.from.timeline == mv.to.timeline && mv.from.ply == mv.to.ply {
            let mut next_board = from_board;
            next_board.set(mv.from.x, mv.from.y, Piece::Empty);
            next_board.set(mv.to.x, mv.to.y, arriving_piece);
            next_board.is_white_turn = !next_board.is_white_turn;

            let next_ply = mv.from.ply + 1;
            self.boards.insert((mv.from.timeline, next_ply), next_board);
            if let Some(info) = self.timelines.get_mut(&mv.from.timeline) {
                info.tip_ply = next_ply;
            }
            self.recompute_present();
            return Ok((false, vec![mv.from.timeline]));
        }

        // Case 2: Cross-timeline or temporal move.
        let to_board = self
            .boards
            .get(&(mv.to.timeline, mv.to.ply))
            .cloned()
            .ok_or_else(|| "Destination board does not exist".to_string())?;

        let to_tip_ply = self
            .timelines
            .get(&mv.to.timeline)
            .map(|info| info.tip_ply)
            .ok_or_else(|| "Destination timeline does not exist".to_string())?;

        // Advance origin timeline with the moving piece removed.
        let mut next_origin = from_board;
        next_origin.set(mv.from.x, mv.from.y, Piece::Empty);
        next_origin.is_white_turn = !next_origin.is_white_turn;
        let next_origin_ply = mv.from.ply + 1;
        self.boards
            .insert((mv.from.timeline, next_origin_ply), next_origin);
        if let Some(info) = self.timelines.get_mut(&mv.from.timeline) {
            info.tip_ply = next_origin_ply;
        }

        let mut next_dest = to_board;
        next_dest.set(mv.to.x, mv.to.y, arriving_piece);
        next_dest.is_white_turn = !next_dest.is_white_turn;
        let next_dest_ply = mv.to.ply + 1;

        if mv.to.ply == to_tip_ply {
            // Landing on an existing timeline's tip board advances that timeline without branching.
            self.boards.insert((mv.to.timeline, next_dest_ply), next_dest);
            if let Some(info) = self.timelines.get_mut(&mv.to.timeline) {
                info.tip_ply = next_dest_ply;
            }
            self.recompute_present();
            Ok((false, vec![mv.from.timeline, mv.to.timeline]))
        } else {
            // Landing on a historical board spawns a new timeline branch.
            let created_by_white = moving_piece.is_white();
            let new_id = if created_by_white {
                let id = self.next_pos_timeline;
                self.next_pos_timeline += 1;
                id
            } else {
                let id = self.next_neg_timeline;
                self.next_neg_timeline -= 1;
                id
            };

            self.boards.insert((new_id, next_dest_ply), next_dest);
            self.timelines.insert(
                new_id,
                TimelineInfo {
                    id: new_id,
                    start_ply: next_dest_ply,
                    tip_ply: next_dest_ply,
                    created_by_white,
                    active: true,
                },
            );
            self.recompute_present();
            Ok((true, vec![mv.from.timeline, new_id]))
        }
    }

    /// Recomputes active timelines (standard branch-limit rule) and `present_ply`.
    fn recompute_present(&mut self) {
        let mut pos_ids: Vec<i32> = self.timelines.keys().copied().filter(|&id| id > 0).collect();
        pos_ids.sort_unstable();

        let mut neg_ids: Vec<i32> = self.timelines.keys().copied().filter(|&id| id < 0).collect();
        neg_ids.sort_unstable_by(|a, b| b.cmp(a)); // -1, -2, -3, ...

        let max_active_pos = neg_ids.len() + 1;
        let max_active_neg = pos_ids.len() + 1;

        if let Some(origin) = self.timelines.get_mut(&0) {
            origin.active = true;
        }
        for (idx, id) in pos_ids.iter().enumerate() {
            if let Some(info) = self.timelines.get_mut(id) {
                info.active = idx < max_active_pos;
            }
        }
        for (idx, id) in neg_ids.iter().enumerate() {
            if let Some(info) = self.timelines.get_mut(id) {
                info.active = idx < max_active_neg;
            }
        }

        let mut active: Vec<i32> = self
            .timelines
            .values()
            .filter(|info| info.active)
            .map(|info| info.id)
            .collect();
        active.sort_unstable();

        self.present_ply = active
            .iter()
            .filter_map(|id| self.timelines.get(id).map(|info| info.tip_ply))
            .min()
            .unwrap_or(0);
        self.active_timelines = active;
    }
}
