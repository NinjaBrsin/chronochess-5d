use crate::board::{Move5D, Piece};
use crate::multiverse::MultiverseState;

const BASE62: &[u8; 62] = b"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const HASH_SPACE_10: u64 = 839_299_365_868_340_224; // 62^10
const INITIAL_PATH_SEED: u64 = 0x4368_726f_6e6f_3544; // "Chrono5D"
const TWO_CHAR_LIMIT: usize = 61 * 62; // 3782; 'Z' (61) escapes to 3-char extended index

fn splitmix64(mut x: u64) -> u64 {
    x = x.wrapping_add(0x9e3779b97f4a7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d049bb133111eb);
    x ^ (x >> 31)
}

fn base62_val(ch: u8) -> Result<usize, String> {
    match ch {
        b'0'..=b'9' => Ok((ch - b'0') as usize),
        b'a'..=b'z' => Ok(10 + (ch - b'a') as usize),
        b'A'..=b'Z' => Ok(36 + (ch - b'A') as usize),
        _ => Err(format!("Invalid Base62 character: '{}'", ch as char)),
    }
}

fn piece_sort_key(p: Option<Piece>) -> u8 {
    match p {
        None => 0,
        Some(Piece::Empty) => 1,
        Some(Piece::WhitePawn) => 2,
        Some(Piece::WhiteKnight) => 3,
        Some(Piece::WhiteBishop) => 4,
        Some(Piece::WhiteRook) => 5,
        Some(Piece::WhiteQueen) => 6,
        Some(Piece::WhiteKing) => 7,
        Some(Piece::BlackPawn) => 8,
        Some(Piece::BlackKnight) => 9,
        Some(Piece::BlackBishop) => 10,
        Some(Piece::BlackRook) => 11,
        Some(Piece::BlackQueen) => 12,
        Some(Piece::BlackKing) => 13,
    }
}

/// Returns all legal moves in canonical sorted order for deterministic indexing.
pub fn sorted_legal_moves(state: &MultiverseState) -> Vec<Move5D> {
    let mut moves = state.all_legal_moves();
    moves.sort_by_key(|m| {
        (
            m.from.timeline,
            m.from.ply,
            m.from.x,
            m.from.y,
            m.to.timeline,
            m.to.ply,
            m.to.x,
            m.to.y,
            piece_sort_key(m.promotion),
        )
    });
    moves
}

/// Deterministic 10-character alphanumeric Move-Path Hash over the move sequence.
pub fn compute_path_hash(moves: &[Move5D]) -> String {
    let mut h = splitmix64(INITIAL_PATH_SEED);
    for (idx, mv) in moves.iter().enumerate() {
        h = splitmix64(h ^ (idx as u64).wrapping_add(1));
        h = splitmix64(h ^ (mv.from.timeline as i64 as u64));
        h = splitmix64(h ^ (mv.from.ply as u64));
        h = splitmix64(h ^ (((mv.from.x as u64) << 8) | (mv.from.y as u64)));
        h = splitmix64(h ^ (mv.to.timeline as i64 as u64));
        h = splitmix64(h ^ (mv.to.ply as u64));
        h = splitmix64(h ^ (((mv.to.x as u64) << 8) | (mv.to.y as u64)));
        h = splitmix64(h ^ (piece_sort_key(mv.promotion) as u64));
    }

    let mut val = h % HASH_SPACE_10;
    let mut chars = [b'0'; 10];
    for i in (0..10).rev() {
        chars[i] = BASE62[(val % 62) as usize];
        val /= 62;
    }
    String::from_utf8(chars.to_vec()).unwrap_or_else(|_| "0000000000".to_string())
}

fn push_encoded_index(out: &mut String, idx: usize) {
    if idx < TWO_CHAR_LIMIT {
        out.push(BASE62[idx / 62] as char);
        out.push(BASE62[idx % 62] as char);
    } else {
        let ext = idx - TWO_CHAR_LIMIT;
        out.push('Z');
        out.push(BASE62[(ext / (62 * 62)) % 62] as char);
        out.push(BASE62[(ext / 62) % 62] as char);
        out.push(BASE62[ext % 62] as char);
    }
}

/// Encodes a move sequence into a compact Base62 replay string from the initial position.
pub fn encode_moves_base62(moves: &[Move5D]) -> Result<String, String> {
    let mut sim = MultiverseState::new();
    let mut out = String::with_capacity(moves.len() * 2);

    for &mv in moves {
        let legal = sorted_legal_moves(&sim);
        let idx = legal
            .iter()
            .position(|&m| m == mv)
            .ok_or_else(|| format!("Move not found in legal move list: {:?}", mv))?;
        push_encoded_index(&mut out, idx);
        sim.make_move(mv)?;
    }

    Ok(out)
}

/// Decodes a Base62 replay string into a validated `MultiverseState` and `Vec<Move5D>`.
pub fn decode_replay_code(code: &str) -> Result<(MultiverseState, Vec<Move5D>), String> {
    let trimmed = code.trim();
    if trimmed.is_empty() {
        return Ok((MultiverseState::new(), Vec::new()));
    }

    let bytes = trimmed.as_bytes();
    let mut cursor = 0usize;
    let mut state = MultiverseState::new();
    let mut decoded_moves = Vec::new();

    while cursor < bytes.len() {
        let c0 = base62_val(bytes[cursor])?;
        let idx = if c0 == 61 {
            if cursor + 3 >= bytes.len() {
                return Err("Truncated extended move code".to_string());
            }
            let d2 = base62_val(bytes[cursor + 1])?;
            let d1 = base62_val(bytes[cursor + 2])?;
            let d0 = base62_val(bytes[cursor + 3])?;
            cursor += 4;
            TWO_CHAR_LIMIT + d2 * 62 * 62 + d1 * 62 + d0
        } else {
            if cursor + 1 >= bytes.len() {
                return Err("Truncated 2-character move code".to_string());
            }
            let c1 = base62_val(bytes[cursor + 1])?;
            cursor += 2;
            c0 * 62 + c1
        };

        let legal = sorted_legal_moves(&state);
        let mv = *legal
            .get(idx)
            .ok_or_else(|| format!("Move index {idx} out of range ({} legal)", legal.len()))?;
        state.make_move(mv)?;
        decoded_moves.push(mv);
    }

    Ok((state, decoded_moves))
}
