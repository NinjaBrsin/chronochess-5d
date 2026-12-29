use serde::{Deserialize, Serialize};

/// Unique 4-axis coordinate in the 5D multiverse.
/// - `timeline`: 0 is the origin timeline; positive/negative integers are branched timelines.
/// - `ply`: 0-indexed half-turn (even = White to move, odd = Black to move).
/// - `x`: 0..=7 (File a..h)
/// - `y`: 0..=7 (Rank 1..8)
#[derive(Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Debug)]
pub struct Coord5D {
    pub timeline: i32,
    pub ply: u32,
    pub x: u8,
    pub y: u8,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Debug)]
pub enum PieceKind {
    Pawn,
    Knight,
    Bishop,
    Rook,
    Queen,
    King,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Debug)]
pub enum Piece {
    Empty,
    WhitePawn,
    WhiteKnight,
    WhiteBishop,
    WhiteRook,
    WhiteQueen,
    WhiteKing,
    BlackPawn,
    BlackKnight,
    BlackBishop,
    BlackRook,
    BlackQueen,
    BlackKing,
}

impl Piece {
    pub fn is_empty(self) -> bool {
        matches!(self, Piece::Empty)
    }

    pub fn is_white(self) -> bool {
        matches!(
            self,
            Piece::WhitePawn
                | Piece::WhiteKnight
                | Piece::WhiteBishop
                | Piece::WhiteRook
                | Piece::WhiteQueen
                | Piece::WhiteKing
        )
    }

    pub fn is_black(self) -> bool {
        matches!(
            self,
            Piece::BlackPawn
                | Piece::BlackKnight
                | Piece::BlackBishop
                | Piece::BlackRook
                | Piece::BlackQueen
                | Piece::BlackKing
        )
    }

    pub fn is_color(self, white: bool) -> bool {
        if white {
            self.is_white()
        } else {
            self.is_black()
        }
    }

    pub fn kind(self) -> Option<PieceKind> {
        match self {
            Piece::Empty => None,
            Piece::WhitePawn | Piece::BlackPawn => Some(PieceKind::Pawn),
            Piece::WhiteKnight | Piece::BlackKnight => Some(PieceKind::Knight),
            Piece::WhiteBishop | Piece::BlackBishop => Some(PieceKind::Bishop),
            Piece::WhiteRook | Piece::BlackRook => Some(PieceKind::Rook),
            Piece::WhiteQueen | Piece::BlackQueen => Some(PieceKind::Queen),
            Piece::WhiteKing | Piece::BlackKing => Some(PieceKind::King),
        }
    }

    pub fn from_kind(kind: PieceKind, white: bool) -> Self {
        match (kind, white) {
            (PieceKind::Pawn, true) => Piece::WhitePawn,
            (PieceKind::Knight, true) => Piece::WhiteKnight,
            (PieceKind::Bishop, true) => Piece::WhiteBishop,
            (PieceKind::Rook, true) => Piece::WhiteRook,
            (PieceKind::Queen, true) => Piece::WhiteQueen,
            (PieceKind::King, true) => Piece::WhiteKing,
            (PieceKind::Pawn, false) => Piece::BlackPawn,
            (PieceKind::Knight, false) => Piece::BlackKnight,
            (PieceKind::Bishop, false) => Piece::BlackBishop,
            (PieceKind::Rook, false) => Piece::BlackRook,
            (PieceKind::Queen, false) => Piece::BlackQueen,
            (PieceKind::King, false) => Piece::BlackKing,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Debug)]
pub struct Move5D {
    pub from: Coord5D,
    pub to: Coord5D,
    pub promotion: Option<Piece>,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Debug)]
pub enum GameStatus {
    Ongoing,
    Check,
    Checkmate,
    Stalemate,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Debug)]
pub struct TimelineInfo {
    pub id: i32,
    pub start_ply: u32,
    pub tip_ply: u32,
    pub created_by_white: bool,
    pub active: bool,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct Board2D {
    /// 64 squares indexed by `y * 8 + x` (rank 0 = White back rank, rank 7 = Black back rank).
    pub squares: Vec<Piece>,
    pub is_white_turn: bool,
}

impl Board2D {
    pub fn empty(is_white_turn: bool) -> Self {
        Self {
            squares: vec![Piece::Empty; 64],
            is_white_turn,
        }
    }

    pub fn standard_start() -> Self {
        use Piece::*;
        let mut squares = vec![Empty; 64];
        let back_rank_white = [
            WhiteRook,
            WhiteKnight,
            WhiteBishop,
            WhiteQueen,
            WhiteKing,
            WhiteBishop,
            WhiteKnight,
            WhiteRook,
        ];
        let back_rank_black = [
            BlackRook,
            BlackKnight,
            BlackBishop,
            BlackQueen,
            BlackKing,
            BlackBishop,
            BlackKnight,
            BlackRook,
        ];

        for x in 0..8 {
            squares[x] = back_rank_white[x];
            squares[8 + x] = WhitePawn;
            squares[48 + x] = BlackPawn;
            squares[56 + x] = back_rank_black[x];
        }

        Self {
            squares,
            is_white_turn: true,
        }
    }

    pub fn get(&self, x: u8, y: u8) -> Option<Piece> {
        if x < 8 && y < 8 {
            Some(self.squares[(y as usize) * 8 + (x as usize)])
        } else {
            None
        }
    }

    pub fn set(&mut self, x: u8, y: u8, piece: Piece) {
        if x < 8 && y < 8 {
            self.squares[(y as usize) * 8 + (x as usize)] = piece;
        }
    }

    pub fn find_kings(&self, white: bool) -> Vec<(u8, u8)> {
        let target = if white {
            Piece::WhiteKing
        } else {
            Piece::BlackKing
        };
        let mut kings = Vec::new();
        for y in 0..8u8 {
            for x in 0..8u8 {
                if self.squares[(y as usize) * 8 + (x as usize)] == target {
                    kings.push((x, y));
                }
            }
        }
        kings
    }
}
