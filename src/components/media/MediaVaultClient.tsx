"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Shield,
  Lock,
  Eye,
  EyeOff,
  Download,
  Trash2,
  RefreshCw,
  Play,
  X,
  HardDrive,
  Film,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  LogOut,
  AlertTriangle,
  Loader2,
  Image as ImageIcon,
  Inbox,
  Sparkles,
} from "lucide-react";

const ADMIN_SESSION_KEY = "pathmadewa_media_vault_auth_v1";

interface MediaItem {
  id: string;
  title: string;
  originalName: string;
  extension: string;
  mediaType: "video" | "image";
  mimeType: string;
  size: number;
  platform: string;
  notes: string;
  uploadedBy: string;
  uploadedAt: string | null;
  downloaded: boolean;
  downloadedAt: string | null;
  downloadUrl: string;
  previewUrl: string;
}

interface VaultStats {
  count: number;
  newCount: number;
  downloadedCount: number;
  totalBytes: number;
  freeDiskBytes: number | null;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Just now";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MediaVaultClient() {
  const [passwordInput, setPasswordInput] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [adminPassword, setAdminPassword] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [items, setItems] = useState<MediaItem[]>([]);
  const [stats, setStats] = useState<VaultStats>({
    count: 0,
    newCount: 0,
    downloadedCount: 0,
    totalBytes: 0,
    freeDiskBytes: null,
  });
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "new" | "downloaded">("all");

  const [previewItem, setPreviewItem] = useState<MediaItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    mode: "single" | "bulk";
    item?: MediaItem;
    ids: string[];
    totalBytes: number;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const fetchVault = useCallback(async (pwd: string) => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch("/api/media/list.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pwd }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 401) {
          setAdminPassword(null);
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
          throw new Error("Session expired. Please sign in again.");
        }
        throw new Error(data.error || "Failed to load media vault.");
      }
      setItems(data.items || []);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to load vault.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (saved) {
        setAdminPassword(saved);
        fetchVault(saved);
      }
    } catch {
      // ignore
    }
  }, [fetchVault]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim() || authLoading) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/media/verify.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "admin", secret: passwordInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Invalid admin password.");
      }
      setAdminPassword(passwordInput);
      try {
        sessionStorage.setItem(ADMIN_SESSION_KEY, passwordInput);
      } catch {
        // ignore
      }
      setPasswordInput("");
      await fetchVault(passwordInput);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setAdminPassword(null);
    setItems([]);
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const handleDownload = (item: MediaItem) => {
    // Native browser download (handles 2GB+ videos cleanly on mobile & desktop)
    const link = document.createElement("a");
    link.href = item.downloadUrl;
    link.download = item.originalName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Optimistically mark as downloaded & sync after short delay
    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? { ...it, downloaded: true, downloadedAt: new Date().toISOString() }
          : it
      )
    );
    showToast(`Downloading "${item.title}"...`);
    if (adminPassword) {
      setTimeout(() => fetchVault(adminPassword), 2000);
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete || !adminPassword || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/media/delete.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: adminPassword,
          ids: confirmDelete.ids,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Delete failed.");
      }
      setConfirmDelete(null);
      showToast(
        `Deleted ${data.deletedCount} file${data.deletedCount === 1 ? "" : "s"} (${formatBytes(
          data.freedBytes
        )} freed)`
      );
      await fetchVault(adminPassword);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  const copyCreatorLink = async () => {
    const url = `${window.location.origin}/imalsha-drop/`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showToast("Creator upload link copied!");
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      showToast(url);
    }
  };

  const filteredItems = items.filter((item) => {
    if (filter === "new") return !item.downloaded;
    if (filter === "downloaded") return item.downloaded;
    return true;
  });

  const downloadedItems = items.filter((i) => i.downloaded);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#050507] text-white selection:bg-[#d4af37] selection:text-black flex flex-col">
      {/* Subtle Ambient Gold Backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 right-1/4 w-[480px] h-[320px] rounded-full bg-[#d4af37]/10 blur-[120px]" />
        <div className="absolute bottom-0 left-0 w-[360px] h-[320px] rounded-full bg-violet-600/10 blur-[120px]" />
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#14141b]/95 border border-[#d4af37]/40 text-xs sm:text-sm font-medium text-[#fcf6ba] shadow-[0_12px_40px_rgba(0,0,0,0.75)] backdrop-blur-xl max-w-[90vw] text-center"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex flex-col">
        {!adminPassword ? (
          /* ==================== ADMIN LOGIN GATE ==================== */
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="my-auto w-full max-w-md mx-auto rounded-3xl bg-gradient-to-b from-white/[0.05] to-white/[0.02] border border-white/10 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.7)]"
          >
            <div className="text-center mb-6">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#d4af37]/20 to-amber-900/10 border border-[#d4af37]/35 flex items-center justify-center mb-4">
                <Shield className="w-7 h-7 text-[#fcf6ba]" />
              </div>
              <span className="inline-block text-[10px] font-semibold uppercase tracking-[0.22em] text-[#d4af37] mb-1">
                A H T K PATHMADEWA
              </span>
              <h1 className="text-2xl font-bold text-white">Media Vault Admin</h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                Download & manage uploaded creator videos from Hostinger.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2"
                >
                  Admin Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-password"
                    type={showPass ? "text" : "password"}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter admin password"
                    autoComplete="current-password"
                    className="w-full rounded-xl bg-white/[0.04] border border-white/10 focus:border-[#d4af37] focus:outline-none pl-10 pr-11 py-3.5 text-sm text-white placeholder:text-zinc-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-white transition"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading || !passwordInput.trim()}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#bf953f] via-[#e5c467] to-[#b38728] hover:brightness-110 active:scale-[0.99] disabled:opacity-50 text-black font-bold text-sm transition flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(212,175,55,0.22)]"
              >
                {authLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Unlocking Vault...
                  </>
                ) : (
                  "Unlock Media Vault"
                )}
              </button>
            </form>
          </motion.div>
        ) : (
          /* ==================== ADMIN VAULT DASHBOARD ==================== */
          <div className="space-y-6">
            {/* Top Bar */}
            <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#d4af37]/10 border border-[#d4af37]/30 mb-1.5">
                  <Sparkles className="w-3 h-3 text-[#fcf6ba]" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#fcf6ba]">
                    Social Media Command Vault
                  </span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  Creator Uploads
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                  Client: <span className="text-zinc-200 font-medium">Learn Japanese with Imalsha Ranathunga</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={copyCreatorLink}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#d4af37]/15 hover:bg-[#d4af37]/25 border border-[#d4af37]/35 text-xs font-semibold text-[#fcf6ba] transition active:scale-95"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? "Link Copied" : "Copy Upload Link"}
                </button>
                <button
                  type="button"
                  disabled={loadingList}
                  onClick={() => fetchVault(adminPassword)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 transition active:scale-95"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin" : ""}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 hover:border-rose-500/30 text-xs font-semibold text-zinc-300 hover:text-rose-200 transition active:scale-95"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Lock
                </button>
              </div>
            </header>

            {/* Telemetry Stats Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1.5">
                  <span>Total Files</span>
                  <Film className="w-4 h-4 text-[#d4af37]" />
                </div>
                <p className="text-2xl font-bold text-white tabular-nums">{stats.count}</p>
              </div>

              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1.5">
                  <span>New / Pending</span>
                  <Clock className="w-4 h-4 text-amber-400" />
                </div>
                <p className="text-2xl font-bold text-[#fcf6ba] tabular-nums">{stats.newCount}</p>
              </div>

              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1.5">
                  <span>Vault Storage</span>
                  <HardDrive className="w-4 h-4 text-violet-400" />
                </div>
                <p className="text-2xl font-bold text-white tabular-nums">
                  {formatBytes(stats.totalBytes)}
                </p>
              </div>

              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
                <div className="flex items-center justify-between text-zinc-400 text-xs mb-1.5">
                  <span>Downloaded</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-2xl font-bold text-emerald-300 tabular-nums">
                  {stats.downloadedCount}
                </p>
              </div>
            </div>

            {/* Filter Tabs + Bulk Cleanup */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex p-1 rounded-2xl bg-white/[0.04] border border-white/10 self-start">
                {(
                  [
                    { key: "all", label: `All (${stats.count})` },
                    { key: "new", label: `New (${stats.newCount})` },
                    { key: "downloaded", label: `Downloaded (${stats.downloadedCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                      filter === tab.key
                        ? "bg-gradient-to-r from-[#d4af37] to-[#ecd078] text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {downloadedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDelete({
                      mode: "bulk",
                      ids: downloadedItems.map((i) => i.id),
                      totalBytes: downloadedItems.reduce((sum, i) => sum + i.size, 0),
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-300 transition active:scale-95"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete All Downloaded ({downloadedItems.length})
                </button>
              )}
            </div>

            {/* Error State */}
            {listError && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs sm:text-sm text-rose-300 flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{listError}</span>
              </div>
            )}

            {/* Media List */}
            {loadingList && items.length === 0 ? (
              <div className="rounded-3xl bg-white/[0.02] border border-white/10 py-16 flex flex-col items-center justify-center text-zinc-400 gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-[#d4af37]" />
                <p className="text-sm">Loading media vault...</p>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="rounded-3xl bg-white/[0.02] border border-white/10 py-16 px-6 text-center flex flex-col items-center">
                <div className="w-14 h-14 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-center mb-4">
                  <Inbox className="w-7 h-7 text-zinc-500" />
                </div>
                <h2 className="text-base font-semibold text-white">No media files here</h2>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-sm">
                  {filter === "all"
                    ? "When Imalsha uploads videos via the Creator Studio link, they will appear here instantly."
                    : `No files match the "${filter}" filter.`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredItems.map((item) => (
                  <motion.article
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-3xl bg-gradient-to-b from-white/[0.045] to-white/[0.02] border border-white/10 hover:border-[#d4af37]/35 p-5 flex flex-col justify-between gap-4 transition"
                  >
                    <div className="space-y-3">
                      {/* Status & Platform Badges */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              item.downloaded
                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/25"
                                : "bg-[#d4af37]/20 text-[#fcf6ba] border border-[#d4af37]/40"
                            }`}
                          >
                            {item.downloaded ? "Downloaded" : "New Upload"}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.06] text-zinc-300 border border-white/10">
                            {item.platform}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400 tabular-nums">
                          {formatDate(item.uploadedAt)}
                        </span>
                      </div>

                      {/* Title & File Meta */}
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-[#d4af37]/10 border border-[#d4af37]/25 flex items-center justify-center shrink-0">
                          {item.mediaType === "image" ? (
                            <ImageIcon className="w-5 h-5 text-[#fcf6ba]" />
                          ) : (
                            <Film className="w-5 h-5 text-[#fcf6ba]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-bold text-white leading-snug break-words">
                            {item.title}
                          </h3>
                          <p className="text-xs text-zinc-400 truncate mt-0.5">
                            {item.originalName} •{" "}
                            <span className="text-[#d4af37] font-semibold">
                              {formatBytes(item.size)}
                            </span>
                          </p>
                        </div>
                      </div>

                      {/* Creator Notes */}
                      {item.notes && (
                        <div className="rounded-xl bg-black/40 border border-white/[0.07] px-3.5 py-2.5 text-xs text-zinc-300 leading-relaxed">
                          <span className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-0.5">
                            Creator Note
                          </span>
                          {item.notes}
                        </div>
                      )}
                    </div>

                    {/* Action Row */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="h-10 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-200 transition flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Play className="w-3.5 h-3.5 text-[#d4af37]" />
                        Preview
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        className="h-10 rounded-xl bg-gradient-to-r from-[#bf953f] via-[#e5c467] to-[#b38728] hover:brightness-110 text-black text-xs font-bold transition flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({
                            mode: "single",
                            item,
                            ids: [item.id],
                            totalBytes: item.size,
                          })
                        }
                        className="h-10 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-semibold text-rose-300 transition flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== INLINE VIDEO / IMAGE PREVIEW MODAL ==================== */}
      <AnimatePresence>
        {previewItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPreviewItem(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl rounded-3xl bg-[#0c0c12] border border-white/15 overflow-hidden shadow-2xl"
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
                <div className="min-w-0 pr-3">
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    {previewItem.title}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {formatBytes(previewItem.size)} • {previewItem.platform}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-black flex items-center justify-center max-h-[70vh]">
                {previewItem.mediaType === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewItem.previewUrl}
                    alt={previewItem.title}
                    className="max-h-[70vh] w-auto object-contain"
                  />
                ) : (
                  <video
                    src={previewItem.previewUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full max-h-[70vh] bg-black"
                  />
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDownload(previewItem)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#bf953f] to-[#e5c467] text-black text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Original
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
      <AnimatePresence>
        {confirmDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !deleting && setConfirmDelete(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#111118] border border-rose-500/30 p-6 shadow-2xl space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
                <Trash2 className="w-6 h-6 text-rose-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-white">
                  {confirmDelete.mode === "bulk"
                    ? `Delete ${confirmDelete.ids.length} Downloaded Files?`
                    : "Delete Video Permanently?"}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 leading-relaxed">
                  {confirmDelete.mode === "bulk"
                    ? `This will permanently remove all downloaded files from Hostinger and free up ${formatBytes(
                        confirmDelete.totalBytes
                      )}.`
                    : `"${confirmDelete.item?.title}" will be permanently removed from the server, freeing up ${formatBytes(
                        confirmDelete.totalBytes
                      )}.`}
                </p>
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(null)}
                  className="flex-1 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-semibold text-zinc-200 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={executeDelete}
                  className="flex-1 h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition flex items-center justify-center gap-1.5"
                >
                  {deleting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    "Yes, Delete"
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
