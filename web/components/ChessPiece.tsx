import React from "react";
import type { Piece } from "../types/chess5d";

interface ChessPieceProps {
  piece: Piece;
  className?: string;
}

export function ChessPiece({ piece, className = "w-7 h-7" }: ChessPieceProps) {
  if (piece === "Empty") return null;

  const isWhite = piece.startsWith("White");
  const kind = isWhite ? piece.slice(5) : piece.slice(5);
  const fill = isWhite ? "#f8fafc" : "#111827";
  const stroke = isWhite ? "#1e293b" : "#e2e8f0";
  const innerStroke = isWhite ? "#334155" : "#94a3b8";

  return (
    <svg
      viewBox="0 0 45 45"
      className={`${className} pointer-events-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)]`}
      aria-label={piece}
    >
      {kind === "Pawn" && (
        <g fill={fill} stroke={stroke} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="14" r="5" />
          <path d="M17 22c0-2.8 2.5-4.5 5.5-4.5S28 19.2 28 22c0 2.1-1.3 3.7-2.6 5.2l2.8 6.8H16.8l2.8-6.8C18.3 25.7 17 24.1 17 22z" />
          <rect x="13" y="34" width="19" height="4.5" rx="1.5" />
        </g>
      )}

      {kind === "Rook" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 10h4v3h3.5v-3h6v3H29v-3h4v7l-3 2.5v11.5l2.5 2.5v3.5H12.5v-3.5L15 31V19.5L12 17v-7z" />
          <line x1="15" y1="19.5" x2="30" y2="19.5" stroke={innerStroke} strokeWidth="1.5" />
          <line x1="15" y1="31" x2="30" y2="31" stroke={innerStroke} strokeWidth="1.5" />
        </g>
      )}

      {kind === "Bishop" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22.5" cy="8.5" r="2.3" />
          <path d="M22.5 11c-4.5 2.5-7 6.5-7 11 0 3.2 1.7 5.8 3.2 7.5L16.5 34h12l-2.2-4.5c1.5-1.7 3.2-4.3 3.2-7.5 0-4.5-2.5-8.5-7-11z" />
          <path d="M19 20.5l7 5M26 20.5l-7 5" stroke={innerStroke} strokeWidth="1.6" />
          <rect x="13" y="34" width="19" height="4.5" rx="1.5" />
        </g>
      )}

      {kind === "Knight" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 34l2.2-7.5c-2.8-1.4-4.2-4.1-3.4-7.1.8-3 3.3-5.8 6.4-7.4L20.5 8l3.5 2.8c4.8.7 8.5 4.8 8.5 10.7 0 4.6-2 9-4 12.5H14z" />
          <circle cx="19.5" cy="15.5" r="1.3" fill={stroke} stroke="none" />
          <rect x="12.5" y="34" width="20" height="4.5" rx="1.5" />
        </g>
      )}

      {kind === "Queen" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9.5" cy="14" r="2" />
          <circle cx="16" cy="10.5" r="2" />
          <circle cx="22.5" cy="9" r="2.2" />
          <circle cx="29" cy="10.5" r="2" />
          <circle cx="35.5" cy="14" r="2" />
          <path d="M10.5 16l4 14h16l4-14-6.5 6.5L22.5 12l-5.5 10.5L10.5 16z" />
          <rect x="13" y="31.5" width="19" height="6" rx="1.5" />
        </g>
      )}

      {kind === "King" && (
        <g fill={fill} stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 7v7M19 10.5h7" stroke={stroke} strokeWidth="2.3" />
          <path d="M14.5 29.5c-2.8-2.6-4.2-6.5-2.6-9.8 1.5-3 5.2-4.2 8.2-2.2 1 .7 1.8 1.6 2.4 2.7.6-1.1 1.4-2 2.4-2.7 3-2 6.7-.8 8.2 2.2 1.6 3.3.2 7.2-2.6 9.8H14.5z" />
          <rect x="13" y="31" width="19" height="6.5" rx="1.5" />
        </g>
      )}
    </svg>
  );
}
