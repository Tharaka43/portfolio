"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  Film,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  X,
  Delete,
  Lock,
  LogOut,
  AlertCircle,
  FileVideo,
  Image as ImageIcon,
  Plus,
  Loader2,
  Clock,
  Gauge,
} from "lucide-react";

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB chunks — reliable on mobile 4G & Hostinger PHP
const PIN_LENGTH = 4;
const SESSION_KEY = "imalsha_drop_pin_v1";

const PLATFORMS = [
  "Reels / TikTok",
  "Facebook Video",
  "Lesson Video",
  "YouTube Shorts",
  "Thumbnail / Photo",
] as const;

interface DeliveredItem {
  id: string;
  title: string;
  originalName: string;
  size: number;
  platform: string;
  uploadedAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

function formatEta(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return "Calculating...";
  if (seconds < 60) return `~${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `~${mins}m ${secs}s left`;
}

function generateUploadId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `up_${Date.now().toString(36)}_${rand}`;
}

/** Custom subtle Japanese Torii + Sakura Gold Emblem */
function StudioCrest() {
  return (
    <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-[#1a1325] via-[#120d16] to-[#0a0a0f] border border-[#d4af37]/35 shadow-[0_0_30px_rgba(212,175,55,0.18)]">
      <svg
        viewBox="0 0 48 48"
        fill="none"
        className="w-8 h-8"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="toriiGold" x1="6" y1="8" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FCF6BA" />
            <stop offset="50%" stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#AA771C" />
          </linearGradient>
        </defs>
        {/* Japanese Torii Gate Silhouette */}
        <path
          d="M7 13C14 15.2 34 15.2 41 13"
          stroke="url(#toriiGold)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M11 20H37"
          stroke="url(#toriiGold)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M15 15V39M33 15V39"
          stroke="url(#toriiGold)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M24 15V20"
          stroke="#E11D48"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        {/* Subtle crimson sun glow */}
        <circle cx="24" cy="30" r="3.5" fill="#E11D48" fillOpacity="0.85" />
      </svg>
      <span className="absolute -top-1 -right-1 flex h-3 w-3">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-60" />
        <span className="relative inline-flex rounded-full h-3 w-3 bg-gradient-to-tr from-rose-500 to-amber-300" />
      </span>
    </div>
  );
}

export default function ImalshaDropClient() {
  // Auth state
  const [pin, setPin] = useState<string>("");
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [shakePin, setShakePin] = useState(false);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<string>(PLATFORMS[0]);
  const [notes, setNotes] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  // Progress state
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [speedBps, setSpeedBps] = useState(0);
  const [etaSec, setEtaSec] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [justDelivered, setJustDelivered] = useState<DeliveredItem | null>(null);
  const [sessionHistory, setSessionHistory] = useState<DeliveredItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Restore session PIN if previously verified in this tab
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved && saved.length === PIN_LENGTH) {
        setUnlockedPin(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Cleanup local preview blob URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const verifyPin = useCallback(async (candidatePin: string) => {
    setVerifying(true);
    setPinError(null);
    try {
      const res = await fetch("/api/media/verify.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "uploader", secret: candidatePin }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Incorrect PIN. Please try again.");
      }
      setUnlockedPin(candidatePin);
      try {
        sessionStorage.setItem(SESSION_KEY, candidatePin);
      } catch {
        // ignore
      }
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Verification failed.");
      setShakePin(true);
      setTimeout(() => {
        setShakePin(false);
        setPin("");
      }, 480);
    } finally {
      setVerifying(false);
    }
  }, []);

  const handleDigit = useCallback(
    (digit: string) => {
      if (verifying || pin.length >= PIN_LENGTH) return;
      const next = pin + digit;
      setPin(next);
      setPinError(null);
      if (next.length === PIN_LENGTH) {
        verifyPin(next);
      }
    },
    [pin, verifying, verifyPin]
  );

  const handleBackspace = useCallback(() => {
    if (verifying) return;
    setPin((prev) => prev.slice(0, -1));
    setPinError(null);
  }, [verifying]);

  const handleClearPin = useCallback(() => {
    if (verifying) return;
    setPin("");
    setPinError(null);
  }, [verifying]);

  // Desktop keyboard support on PIN gate
  useEffect(() => {
    if (unlockedPin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleClearPin();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlockedPin, handleDigit, handleBackspace, handleClearPin]);

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    setUploadError(null);
    setJustDelivered(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    // Pre-fill a clean title if empty
    const cleanTitle = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
    setTitle((prev) => (prev.trim() === "" ? cleanTitle : prev));
  };

  const resetForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setTitle("");
    setNotes("");
    setProgress(0);
    setUploadedBytes(0);
    setSpeedBps(0);
    setEtaSec(0);
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleCancelUpload = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setUploading(false);
    setUploadError("Upload cancelled.");
  };

  const handleUpload = async () => {
    if (!selectedFile || !unlockedPin || uploading) return;

    setUploading(true);
    setUploadError(null);
    setProgress(0);
    setUploadedBytes(0);
    setSpeedBps(0);
    setEtaSec(0);

    const controller = new AbortController();
    abortRef.current = controller;

    const totalSize = selectedFile.size;
    const totalChunks = Math.max(1, Math.ceil(totalSize / CHUNK_SIZE));
    const uploadId = generateUploadId();
    const startTime = Date.now();

    try {
      let completedItem: DeliveredItem | null = null;

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (controller.signal.aborted) {
          throw new Error("Upload cancelled.");
        }

        const start = chunkIndex * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, totalSize);
        const blob = selectedFile.slice(start, end);

        let attempts = 0;
        let chunkResult: { ok?: boolean; completed?: boolean; item?: DeliveredItem; error?: string } | null =
          null;

        while (attempts < 3) {
          attempts++;
          try {
            const form = new FormData();
            form.append("pin", unlockedPin);
            form.append("uploadId", uploadId);
            form.append("chunkIndex", String(chunkIndex));
            form.append("totalChunks", String(totalChunks));
            form.append("chunkOffset", String(start));
            form.append("fileSize", String(totalSize));
            form.append("fileName", selectedFile.name);
            form.append("mimeType", selectedFile.type || "video/mp4");
            form.append("title", title.trim());
            form.append("platform", platform);
            form.append("notes", notes.trim());
            form.append("chunk", blob, `chunk_${chunkIndex}.part`);

            const res = await fetch("/api/media/upload-chunk.php", {
              method: "POST",
              body: form,
              signal: controller.signal,
            });
            const data = await res.json();
            if (!res.ok || !data.ok) {
              if (res.status === 401) {
                setUnlockedPin(null);
                sessionStorage.removeItem(SESSION_KEY);
                throw new Error("Session PIN expired. Please re-enter PIN.");
              }
              throw new Error(data.error || `Server error (${res.status})`);
            }
            chunkResult = data;
            break;
          } catch (chunkErr) {
            if (controller.signal.aborted) throw chunkErr;
            if (attempts >= 3) throw chunkErr;
            await new Promise((r) => setTimeout(r, 900 * attempts));
          }
        }

        const sentNow = end;
        const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
        const currentSpeed = sentNow / elapsedSec;
        const remainingBytes = Math.max(0, totalSize - sentNow);

        setUploadedBytes(sentNow);
        setProgress(Math.min(100, Math.round((sentNow / totalSize) * 100)));
        setSpeedBps(currentSpeed);
        setEtaSec(currentSpeed > 0 ? remainingBytes / currentSpeed : 0);

        if (chunkResult?.completed && chunkResult.item) {
          completedItem = chunkResult.item;
        }
      }

      if (completedItem) {
        setJustDelivered(completedItem);
        setSessionHistory((prev) => [completedItem!, ...prev]);
        resetForm();
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setUploadError("Upload cancelled.");
      } else {
        setUploadError(
          err instanceof Error
            ? err.message
            : "Upload failed. Please check your internet connection and try again."
        );
      }
    } finally {
      setUploading(false);
      abortRef.current = null;
    }
  };

  const handleLogout = () => {
    setUnlockedPin(null);
    setPin("");
    resetForm();
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const isVideoFile =
    selectedFile &&
    (selectedFile.type.startsWith("video/") ||
      /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(selectedFile.name));

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#06060b] text-white selection:bg-[#d4af37] selection:text-black flex flex-col">
      {/* Ambient Japanese Luxury Glow Backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Crimson Pagoda Lantern Glow */}
        <div className="absolute -top-28 left-1/2 -translate-x-1/2 w-[520px] h-[360px] rounded-full bg-rose-600/15 blur-[120px]" />
        {/* Royal Violet Saree Accent Glow */}
        <div className="absolute top-1/3 -left-24 w-[340px] h-[340px] rounded-full bg-violet-600/15 blur-[110px]" />
        {/* Imperial Gold Glow */}
        <div className="absolute -bottom-28 right-0 w-[380px] h-[340px] rounded-full bg-amber-500/12 blur-[120px]" />
        {/* Subtle fine grain grid */}
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(252,246,186,0.6) 1px, transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />
      </div>

      {/* Main Centered Mobile-First Container */}
      <div className="relative z-10 flex-1 w-full max-w-xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col">
        {/* Top Studio Brand Header */}
        <motion.header
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="flex items-center justify-between gap-3 mb-6 sm:mb-8"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <StudioCrest />
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-rose-500/15 via-violet-500/15 to-amber-500/15 border border-[#d4af37]/30 mb-1">
                <Sparkles className="w-3 h-3 text-[#fcf6ba]" />
                <span className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#fcf6ba]">
                  Creator Media Studio
                </span>
              </div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                Learn Japanese with Imalsha
              </h1>
              <p className="text-xs text-zinc-400 truncate">
                නීතිවේදී ඉමල්ෂා • Original Quality Video Drop
              </p>
            </div>
          </div>

          {unlockedPin && (
            <button
              type="button"
              onClick={handleLogout}
              title="Lock Studio"
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] active:scale-95 border border-white/10 text-xs font-medium text-zinc-300 transition"
            >
              <LogOut className="w-3.5 h-3.5 text-[#d4af37]" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          )}
        </motion.header>

        {/* Main Content Switch: PIN Gate vs Upload Studio */}
        <AnimatePresence mode="wait">
          {!unlockedPin ? (
            /* ==================== STEP 1: LUXURY PIN GATE ==================== */
            <motion.section
              key="pin-gate"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.98 }}
              transition={{ duration: 0.35 }}
              className="my-auto rounded-3xl bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/10 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
            >
              <div className="text-center mb-6">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[#d4af37]/10 border border-[#d4af37]/30 flex items-center justify-center mb-3.5">
                  <Lock className="w-5 h-5 text-[#fcf6ba]" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-[#fcf6ba] via-[#d4af37] to-[#f3d88b] bg-clip-text text-transparent">
                  Enter Creator PIN
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 leading-relaxed">
                  ඔබගේ රහස් අංක 4 (PIN) ඇතුළත් කර Video Upload Studio එක විවෘත කරන්න.
                </p>
              </div>

              {/* 4 PIN Indicators */}
              <motion.div
                animate={shakePin ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
                transition={{ duration: 0.4 }}
                className="flex items-center justify-center gap-3.5 sm:gap-4 mb-5"
                aria-label="PIN progress"
              >
                {Array.from({ length: PIN_LENGTH }).map((_, idx) => {
                  const filled = idx < pin.length;
                  const active = idx === pin.length && !verifying;
                  return (
                    <div
                      key={idx}
                      className={`w-14 h-16 sm:w-16 sm:h-18 rounded-2xl flex items-center justify-center border transition-all duration-200 ${
                        filled
                          ? "bg-gradient-to-b from-[#d4af37]/20 to-rose-500/10 border-[#d4af37] shadow-[0_0_24px_rgba(212,175,55,0.28)]"
                          : active
                          ? "bg-white/[0.05] border-[#d4af37]/60"
                          : "bg-white/[0.02] border-white/10"
                      }`}
                    >
                      {filled ? (
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-[#d4af37] to-[#fcf6ba] shadow-[0_0_12px_#fcf6ba]"
                        />
                      ) : (
                        <span className="w-2 h-2 rounded-full bg-white/15" />
                      )}
                    </div>
                  );
                })}
              </motion.div>

              {/* Status / Error Message */}
              <div className="min-h-[24px] flex items-center justify-center mb-5">
                {verifying ? (
                  <span className="inline-flex items-center gap-2 text-xs text-[#fcf6ba]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Verifying access...
                  </span>
                ) : pinError ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-rose-400 font-medium text-center">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {pinError}
                  </span>
                ) : (
                  <span className="text-[11px] text-zinc-500">
                    Tap the keypad below or type on your keyboard
                  </span>
                )}
              </div>

              {/* Mobile-First Tactile Numeric Keypad */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 max-w-[300px] mx-auto">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={verifying}
                    onClick={() => handleDigit(num)}
                    className="h-14 sm:h-15 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] active:scale-95 active:bg-[#d4af37]/20 border border-white/[0.08] text-xl font-semibold text-white transition-all flex items-center justify-center select-none touch-manipulation"
                  >
                    {num}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={verifying || pin.length === 0}
                  onClick={handleClearPin}
                  className="h-14 sm:h-15 rounded-2xl bg-white/[0.02] hover:bg-white/[0.06] active:scale-95 border border-white/[0.06] text-xs font-semibold uppercase tracking-wider text-zinc-400 disabled:opacity-40 transition-all flex items-center justify-center select-none touch-manipulation"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleDigit("0")}
                  className="h-14 sm:h-15 rounded-2xl bg-white/[0.04] hover:bg-white/[0.09] active:scale-95 active:bg-[#d4af37]/20 border border-white/[0.08] text-xl font-semibold text-white transition-all flex items-center justify-center select-none touch-manipulation"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={verifying || pin.length === 0}
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="h-14 sm:h-15 rounded-2xl bg-white/[0.02] hover:bg-white/[0.06] active:scale-95 border border-white/[0.06] text-zinc-300 disabled:opacity-40 transition-all flex items-center justify-center select-none touch-manipulation"
                >
                  <Delete className="w-5 h-5" />
                </button>
              </div>
            </motion.section>
          ) : (
            /* ==================== STEP 2: VIDEO UPLOAD STUDIO ==================== */
            <motion.section
              key="upload-studio"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.35 }}
              className="space-y-5"
            >
              {/* Success Celebration Banner */}
              <AnimatePresence>
                {justDelivered && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="rounded-3xl bg-gradient-to-br from-emerald-500/15 via-[#0e1915] to-[#0a0a0f] border border-emerald-400/35 p-5 sm:p-6 shadow-[0_16px_50px_rgba(16,185,129,0.14)]"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6 text-emerald-300" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="text-base sm:text-lg font-bold text-white">
                          Video Safely Delivered!
                        </h3>
                        <p className="text-xs sm:text-sm text-emerald-200/85 mt-0.5 leading-relaxed">
                          ඔබේ video එක Original Quality එකෙන්ම සාර්ථකව ලැබුණා.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-300">
                          <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 truncate max-w-[220px]">
                            {justDelivered.title}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10">
                            {formatBytes(justDelivered.size)}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-400/20">
                            {justDelivered.platform}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setJustDelivered(null)}
                        aria-label="Dismiss"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Main Glass Upload Card */}
              <div className="rounded-3xl bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/10 backdrop-blur-2xl p-5 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] space-y-5">
                {/* Hidden Native File Input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,image/*,.mp4,.mov,.m4v,.webm,.mkv"
                  className="hidden"
                  onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
                />

                {!selectedFile ? (
                  /* Drag & Drop / Mobile Tap Picker */
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleFileSelect(file);
                    }}
                    className={`group relative cursor-pointer rounded-2xl border-2 border-dashed p-7 sm:p-10 text-center transition-all duration-300 select-none touch-manipulation ${
                      isDragging
                        ? "border-[#d4af37] bg-[#d4af37]/10 scale-[1.01]"
                        : "border-white/15 hover:border-[#d4af37]/60 bg-white/[0.02] hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-[#d4af37]/20 via-rose-500/15 to-violet-500/20 border border-[#d4af37]/35 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform shadow-[0_0_35px_rgba(212,175,55,0.16)]">
                      <UploadCloud className="w-8 h-8 text-[#fcf6ba]" />
                    </div>
                    <h2 className="text-lg sm:text-xl font-bold text-white">
                      Tap to Select Video
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-400 mt-1.5">
                      Phone Gallery එකෙන් හෝ PC එකෙන් Video එක තෝරන්න
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-zinc-300">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10">
                        <Film className="w-3 h-3 text-[#d4af37]" />
                        MP4 / MOV / 4K
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10">
                        <ShieldCheck className="w-3 h-3 text-emerald-400" />
                        Original Quality
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10">
                        Up to 2 GB
                      </span>
                    </div>
                  </div>
                ) : (
                  /* Selected File Preview & Controls */
                  <div className="space-y-5">
                    {/* Media Preview Card */}
                    <div className="relative rounded-2xl overflow-hidden bg-black/70 border border-white/10">
                      {previewUrl && isVideoFile ? (
                        <video
                          src={previewUrl}
                          controls
                          playsInline
                          preload="metadata"
                          className="w-full max-h-[260px] object-contain bg-black"
                        />
                      ) : previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt="Selected media preview"
                          className="w-full max-h-[240px] object-contain bg-black"
                        />
                      ) : null}

                      <div className="p-3.5 bg-gradient-to-r from-[#0e0e16] to-[#13101c] border-t border-white/10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/30 flex items-center justify-center shrink-0">
                            {isVideoFile ? (
                              <FileVideo className="w-5 h-5 text-[#fcf6ba]" />
                            ) : (
                              <ImageIcon className="w-5 h-5 text-[#fcf6ba]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {selectedFile.name}
                            </p>
                            <p className="text-xs text-[#d4af37] font-medium">
                              {formatBytes(selectedFile.size)} • Original Quality
                            </p>
                          </div>
                        </div>

                        {!uploading && (
                          <button
                            type="button"
                            onClick={resetForm}
                            aria-label="Remove file"
                            className="p-2 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 transition shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Platform / Category Pills */}
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2.5">
                        Content Type
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PLATFORMS.map((item) => {
                          const active = platform === item;
                          return (
                            <button
                              key={item}
                              type="button"
                              disabled={uploading}
                              onClick={() => setPlatform(item)}
                              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all touch-manipulation active:scale-95 ${
                                active
                                  ? "bg-gradient-to-r from-[#d4af37] to-[#f1d37a] text-black shadow-[0_0_20px_rgba(212,175,55,0.3)]"
                                  : "bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 border border-white/10"
                              }`}
                            >
                              {item}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Video Title */}
                    <div>
                      <label
                        htmlFor="video-title"
                        className="block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2"
                      >
                        Video Title (Optional)
                      </label>
                      <input
                        id="video-title"
                        type="text"
                        disabled={uploading}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g., JLPT N5 Lesson 04 — Quick Tip"
                        className="w-full rounded-xl bg-white/[0.04] border border-white/10 focus:border-[#d4af37] focus:outline-none px-4 py-3 text-sm text-white placeholder:text-zinc-500 transition"
                      />
                    </div>

                    {/* Caption / Notes */}
                    <div>
                      <label
                        htmlFor="video-notes"
                        className="block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2"
                      >
                        Caption / Editing Note (Optional)
                      </label>
                      <textarea
                        id="video-notes"
                        rows={2}
                        disabled={uploading}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="විශේෂ උපදෙස් තියෙනවා නම් මෙතන ලියන්න..."
                        className="w-full rounded-xl bg-white/[0.04] border border-white/10 focus:border-[#d4af37] focus:outline-none px-4 py-3 text-sm text-white placeholder:text-zinc-500 transition resize-none"
                      />
                    </div>

                    {/* Live Upload Progress Panel */}
                    {uploading && (
                      <div className="rounded-2xl bg-black/50 border border-[#d4af37]/30 p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 font-semibold text-[#fcf6ba]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Uploading securely...
                          </span>
                          <span className="text-sm font-bold text-white tabular-nums">
                            {progress}%
                          </span>
                        </div>

                        <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-gradient-to-r from-[#bf953f] via-[#fcf6ba] to-rose-400"
                            initial={{ width: 0 }}
                            animate={{ width: `${progress}%` }}
                            transition={{ ease: "easeOut", duration: 0.25 }}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 tabular-nums">
                          <span>
                            {formatBytes(uploadedBytes)} / {formatBytes(selectedFile.size)}
                          </span>
                          <div className="flex items-center gap-3">
                            {speedBps > 0 && (
                              <span className="inline-flex items-center gap-1 text-zinc-300">
                                <Gauge className="w-3 h-3 text-[#d4af37]" />
                                {formatBytes(speedBps)}/s
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 text-zinc-300">
                              <Clock className="w-3 h-3 text-rose-400" />
                              {formatEta(etaSec)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Error Notice */}
                    {uploadError && (
                      <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-300">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{uploadError}</span>
                      </div>
                    )}

                    {/* Primary Action Buttons */}
                    <div className="flex items-center gap-3 pt-1">
                      {!uploading ? (
                        <>
                          <button
                            type="button"
                            onClick={handleUpload}
                            className="flex-1 h-13 rounded-2xl bg-gradient-to-r from-[#bf953f] via-[#e5c467] to-[#b38728] hover:brightness-110 active:scale-[0.99] text-black font-bold text-sm sm:text-base shadow-[0_10px_35px_rgba(212,175,55,0.28)] transition-all flex items-center justify-center gap-2 touch-manipulation"
                          >
                            <UploadCloud className="w-5 h-5" />
                            Send Video Now
                          </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            title="Choose different video"
                            className="h-13 px-4 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-300 text-xs font-semibold transition flex items-center justify-center gap-1.5"
                          >
                            <Plus className="w-4 h-4" />
                            <span className="hidden sm:inline">Change</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={handleCancelUpload}
                          className="w-full h-12 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 font-semibold text-sm transition flex items-center justify-center gap-2"
                        >
                          <X className="w-4 h-4" />
                          Cancel Upload
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Delivered In This Session */}
              {sessionHistory.length > 0 && (
                <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
                      Delivered This Session ({sessionHistory.length})
                    </h3>
                    <span className="text-[11px] text-emerald-400 font-medium">
                      Encrypted Transfer
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {sessionHistory.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.03] border border-white/[0.07] px-3.5 py-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {formatBytes(item.size)} • {item.platform}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 shrink-0">
                          Sent
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Subtle Studio Footer */}
        <footer className="mt-auto pt-8 pb-2 text-center">
          <p className="text-[11px] text-zinc-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#d4af37]/80" />
            <span>
              Private Studio Drop • Powered by{" "}
              <span className="text-zinc-300 font-medium">A H T K PATHMADEWA</span>
            </span>
          </p>
        </footer>
      </div>
    </div>
  );
}
