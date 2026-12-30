"use client";

import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { isGlobalDiscoveryEnabled } from "../lib/discovery";

interface ShareReplayModalProps {
  isOpen: boolean;
  onClose: () => void;
  pathHash: string;
  replayCode: string;
  presentPly: number;
  timelineCount: number;
  moveCount: number;
  onLoadInput: (input: string) => Promise<void>;
}

export function ShareReplayModal({
  isOpen,
  onClose,
  pathHash,
  replayCode,
  presentPly,
  timelineCount,
  moveCount,
  onLoadInput,
}: ShareReplayModalProps) {
  const cardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pasteValue, setPasteValue] = useState<string>("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  const shareUrl = (() => {
    if (typeof window === "undefined") return "";
    const base = `${window.location.origin}${window.location.pathname}`;
    if (!replayCode) return base;
    // Prefer lossless ?g= replay URL (fits ~400 moves cleanly in QR), or ?h= for ultra-long games when global DB is active
    if (replayCode.length > 800 && isGlobalDiscoveryEnabled()) {
      return `${base}?h=${pathHash}`;
    }
    return `${base}?g=${replayCode}`;
  })();

  // Render QR Snapshot Card onto canvas
  useEffect(() => {
    if (!isOpen || !cardCanvasRef.current || !shareUrl) return;
    let cancelled = false;

    async function drawCard() {
      const canvas = cardCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const qrCanvas = document.createElement("canvas");
      await QRCode.toCanvas(qrCanvas, shareUrl, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#09090b",
          light: "#ffffff",
        },
      });
      if (cancelled) return;

      canvas.width = 320;
      canvas.height = 388;

      // Dark card background
      ctx.fillStyle = "#09090b";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Subtle border
      ctx.strokeStyle = "#3f3f46";
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

      // Title
      ctx.fillStyle = "#f4f4f5";
      ctx.font = "bold 18px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ChronoChess 5D", canvas.width / 2, 34);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "12px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(
        `Moves: ${moveCount} · Present P${presentPly} · ${timelineCount}T`,
        canvas.width / 2,
        54
      );

      // QR image inside white rounded frame
      const qrSize = 240;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 70;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(qrX - 6, qrY - 6, qrSize + 12, qrSize + 12);
      ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

      // Hash & instructions
      ctx.fillStyle = "#818cf8";
      ctx.font = "bold 15px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(`#${pathHash}`, canvas.width / 2, 344);

      ctx.fillStyle = "#71717a";
      ctx.font = "11px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        "Scan with camera or upload in ChronoChess 5D",
        canvas.width / 2,
        368
      );
    }

    drawCard().catch((err) => {
      console.error("QR generation failed:", err);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl, pathHash, presentPly, timelineCount, moveCount]);

  if (!isOpen) return null;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setErrorMsg(null);
      setFeedback(`Copied ${label}!`);
      setTimeout(() => setFeedback(null), 2000);
    } catch {
      setErrorMsg("Clipboard permission denied.");
    }
  };

  const handleDownloadQr = () => {
    const canvas = cardCanvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `chronochess-${pathHash}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    setFeedback("Saved QR card PNG!");
    setTimeout(() => setFeedback(null), 2000);
  };

  const handleLoadText = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await onLoadInput(pasteValue);
      setPasteValue("");
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUploadQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.readAsDataURL(file);
      });

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Invalid image format."));
        el.src = dataUrl;
      });

      const offscreen = document.createElement("canvas");
      offscreen.width = img.naturalWidth || img.width;
      offscreen.height = img.naturalHeight || img.height;
      const ctx = offscreen.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth",
      });
      if (!decoded || !decoded.data) {
        throw new Error("No QR code detected in that image.");
      }

      await onLoadInput(decoded.data);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-neutral-900 border border-neutral-700 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl my-auto">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-100">
              Share, Replay &amp; QR Snapshot
            </h2>
            <p className="text-xs text-neutral-400">
              Move-Path Hash:{" "}
              <span className="font-mono text-indigo-300">#{pathHash}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-manipulation px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-neutral-300 cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* QR Snapshot Card Preview */}
        <div className="flex flex-col items-center gap-3">
          <canvas
            ref={cardCanvasRef}
            className="w-56 h-auto rounded-xl border border-neutral-700 shadow-lg"
          />

          <div className="flex flex-wrap justify-center gap-2 w-full">
            <button
              type="button"
              onClick={handleDownloadQr}
              className="touch-manipulation px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer"
            >
              Save QR PNG
            </button>
            <button
              type="button"
              onClick={() => copyText(shareUrl, "share link")}
              className="touch-manipulation px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-200 cursor-pointer"
            >
              Copy Link
            </button>
            <button
              type="button"
              onClick={() =>
                copyText(replayCode || `#${pathHash}`, "replay code")
              }
              className="touch-manipulation px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-200 cursor-pointer"
            >
              Copy Code
            </button>
          </div>
        </div>

        {/* Load / Paste Code / Upload QR */}
        <div className="border-t border-neutral-800 pt-3 space-y-2.5">
          <label className="block text-xs font-medium text-neutral-300">
            Jump to Moment (Paste Replay Code, #Hash, URL, or Upload QR)
          </label>
          <form onSubmit={handleLoadText} className="flex gap-2">
            <input
              type="text"
              value={pasteValue}
              onChange={(e) => setPasteValue(e.target.value)}
              placeholder="e.g. 0I0G0L09 or #7kP9mQ2xB4"
              className="flex-1 min-w-0 bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-xs font-mono text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={busy || !pasteValue.trim()}
              className="touch-manipulation px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium cursor-pointer shrink-0"
            >
              {busy ? "..." : "Load"}
            </button>
          </form>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadQrFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="touch-manipulation w-full py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-200 cursor-pointer"
          >
            Upload QR Image to Load
          </button>

          {feedback && (
            <p className="text-xs text-emerald-400 text-center">{feedback}</p>
          )}
          {errorMsg && (
            <p className="text-xs text-rose-400 text-center">{errorMsg}</p>
          )}
        </div>
      </div>
    </div>
  );
}
