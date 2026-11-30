"use client";

import { useMemo, useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAllUsers } from "@/hooks/useUsers";
import { useDailyReportsInRange } from "@/hooks/useDailyReports";
import { useDepartments } from "@/hooks/useDivisions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  cn,
  formatNumber,
  formatCurrency,
  formatPercentage,
  formatDateDisplay,
  formatDateTimeDisplay,
  getBrandColor,
  cleanKpiTitle,
  todayISODate,
} from "@/lib/utils";
import {
  Calendar,
  MessageSquare,
  Search,
  Pencil,
  History,
  ChevronDown,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getKpiRole } from "@/types";
import type { DailyReport, KPI } from "@/types";

const typeLabel: Record<string, string> = {
  result: "Result",
  activity: "Activity",
  quality: "Quality",
  lead_tim: "Lead Tim",
  hr: "HR",
};

const typeColor: Record<string, string> = {
  result: "text-blue-700 bg-blue-50 border-blue-200",
  activity: "text-amber-700 bg-amber-50 border-amber-200",
  quality: "text-purple-700 bg-purple-50 border-purple-200",
  lead_tim: "text-sky-700 bg-sky-50 border-sky-200",
  hr: "text-emerald-700 bg-emerald-50 border-emerald-200",
};

type PresetKey = "today" | "yesterday" | "last3" | "last7" | "thisMonth" | "custom";

function shiftDate(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function firstDayOfMonth(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

function presetRange(key: PresetKey): { start: string; end: string } {
  const today = todayISODate();
  switch (key) {
    case "today":     return { start: today, end: today };
    case "yesterday": { const y = shiftDate(today, -1); return { start: y, end: y }; }
    case "last3":     return { start: shiftDate(today, -2), end: today };
    case "last7":     return { start: shiftDate(today, -6), end: today };
    case "thisMonth": return { start: firstDayOfMonth(today), end: today };
    default:          return { start: today, end: today };
  }
}

function formatValue(value: number, unit: string): string {
  if (unit === "currency") return formatCurrency(value);
  if (unit === "percentage") return formatPercentage(value);
  return formatNumber(value);
}

export function DailyActivityFeed() {
  const today = todayISODate();
  const { user } = useAuth();
  const userRole = user ? getKpiRole(user) : null;
  const isExecutive = userRole === "executive" || userRole === "developer";

  const [preset, setPreset] = useState<PresetKey>("today");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState<string>("");
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);

  // State untuk dropdown audit log per baris
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());

  // State untuk modal edit laporan KPI (Executive)
  const [editingReport, setEditingReport] = useState<DailyReport | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editReason, setEditReason] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // State untuk modal hapus riwayat / rollback nilai normal
  const [deletingHistoryReport, setDeletingHistoryReport] = useState<DailyReport | null>(null);
  const [revertToOriginal, setRevertToOriginal] = useState(true);
  const [isDeletingHistory, setIsDeletingHistory] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const { users } = useAllUsers();
  const { departments } = useDepartments();

  const { reports, isLoading, refresh } = useDailyReportsInRange(startDate, endDate, {
    scope: "all",
  });

  const userMap = useMemo(() => Object.fromEntries(users.map((u) => [u.id, u])), [users]);

  const months = useMemo(() => {
    const out: Array<{ year: number; month: number }> = [];
    const start = new Date(startDate + "T00:00:00");
    const end = new Date(endDate + "T00:00:00");
    let d = new Date(start.getFullYear(), start.getMonth(), 1);
    while (d <= end && out.length < 24) {
      out.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    }
    return out;
  }, [startDate, endDate]);

  const [kpiMap, setKpiMap] = useState<Record<string, KPI>>({});

  useEffect(() => {
    if (months.length === 0) return;
    let cancelled = false;

    async function loadKpis() {
      const results = await Promise.all(
        months.map(({ year, month }) =>
          fetch(
            `/api/kpis?year=${year}&month=${month}&includeTrash=1`,
            { credentials: "include", cache: "no-store" },
          )
            .then((r) => (r.ok ? r.json() : { ok: false, data: null }))
            .catch(() => ({ ok: false, data: null })),
        ),
      );

      if (cancelled) return;

      const map: Record<string, KPI> = {};
      for (const res of results) {
        for (const k of (res?.data?.kpis ?? []) as KPI[]) {
          map[k.id] = k;
        }
      }
      setKpiMap(map);
    }

    void loadKpis();
    return () => {
      cancelled = true;
    };
  }, [months]);

  function applyPreset(key: PresetKey) {
    setPreset(key);
    if (key !== "custom") {
      const { start, end } = presetRange(key);
      setStartDate(start);
      setEndDate(end);
    }
  }

  function toggleLog(reportId: string) {
    setExpandedLogs((prev) => {
      const next = new Set(prev);
      if (next.has(reportId)) next.delete(reportId);
      else next.add(reportId);
      return next;
    });
  }

  function handleOpenEdit(report: DailyReport) {
    setEditingReport(report);
    setEditValue(String(report.actualValue));
    setEditNotes(report.notes || "");
    setEditReason("");
    setSaveError("");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingReport) return;
    const num = Number(editValue);
    if (!Number.isFinite(num) || num < 0) {
      setSaveError("Nilai harus berupa angka valid dan tidak boleh negatif.");
      return;
    }
    if (!editReason.trim()) {
      setSaveError("Alasan perubahan / koreksi wajib diisi untuk riwayat audit.");
      return;
    }

    setIsSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/daily-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingReport.id,
          value: num,
          notes: editNotes.trim() || null,
          reason: editReason.trim(),
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setSaveError(json.error || "Gagal mengoreksi laporan KPI.");
        return;
      }

      toast.success("Laporan KPI berhasil dikoreksi dan log tercatat.");
      const updatedId = editingReport.id;
      setEditingReport(null);
      setExpandedLogs((prev) => new Set(prev).add(updatedId));
      if (refresh) await refresh();
    } catch (err) {
      console.error("Gagal edit laporan harian", err);
      setSaveError("Terjadi kesalahan jaringan.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleOpenDeleteHistory(report: DailyReport) {
    setDeletingHistoryReport(report);
    setRevertToOriginal(true);
    setDeleteError("");
  }

  async function handleConfirmDeleteHistory() {
    if (!deletingHistoryReport) return;
    setIsDeletingHistory(true);
    setDeleteError("");

    try {
      const res = await fetch("/api/daily-reports/audit-logs", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dailyReportId: deletingHistoryReport.id,
          revertValue: revertToOriginal,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setDeleteError(json.error || "Gagal menghapus riwayat laporan.");
        return;
      }

      toast.success(
        revertToOriginal
          ? "Riwayat update berhasil dihapus dan nilai laporan dikembalikan ke angka semula."
          : "Riwayat update berhasil dibersihkan."
      );

      const targetId = deletingHistoryReport.id;
      setDeletingHistoryReport(null);
      setExpandedLogs((prev) => {
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });

      if (refresh) await refresh();
    } catch (err) {
      console.error("Gagal menghapus riwayat audit", err);
      setDeleteError("Terjadi kesalahan jaringan.");
    } finally {
      setIsDeletingHistory(false);
    }
  }

  const filteredReports = useMemo(() => {
    let list = reports;

    if (departmentFilter) {
      list = list.filter((r) => {
        const user = userMap[r.userId];
        return (
          (user?.department ?? "") === departmentFilter ||
          (kpiMap[r.kpiId]?.department ?? "") === departmentFilter
        );
      });
    }

    if (onlyWithNotes) list = list.filter((r) => r.notes && r.notes.trim().length > 0);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const user = userMap[r.userId];
        const kpi = kpiMap[r.kpiId];
        return (
          (user?.name ?? "").toLowerCase().includes(q) ||
          (kpi?.title ?? "").toLowerCase().includes(q) ||
          (r.notes ?? "").toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [reports, departmentFilter, onlyWithNotes, search, userMap, kpiMap]);

  const groupedByDate = useMemo(() => {
    const map: Record<string, DailyReport[]> = {};
    filteredReports.forEach((r) => {
      if (!map[r.date]) map[r.date] = [];
      map[r.date].push(r);
    });
    return Object.entries(map).sort(([a], [b]) => (a < b ? 1 : -1));
  }, [filteredReports]);

  const totalReports = filteredReports.length;
  const totalWithNotes = filteredReports.filter((r) => r.notes && r.notes.trim().length > 0).length;

  const presets: { key: PresetKey; label: string }[] = [
    { key: "today", label: "Hari Ini" },
    { key: "yesterday", label: "Kemarin" },
    { key: "last3", label: "3 Hari" },
    { key: "last7", label: "7 Hari" },
    { key: "thisMonth", label: "Bulan Ini" },
    { key: "custom", label: "Kustom" },
  ];

  return (
    <div className="space-y-4">
      {/* Preset buttons */}
      <div className="flex flex-wrap gap-1.5">
        {presets.map(({ key, label }) => (
          <Button
            key={key}
            size="sm"
            variant={preset === key ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => applyPreset(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* Custom date range */}
      {preset === "custom" && (
        <div className="flex items-center gap-2 flex-wrap">
          <div className="space-y-1">
            <Label className="text-xs">Dari</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-8 text-sm w-[140px]" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sampai</Label>
            <Input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className="h-8 text-sm w-[140px]" />
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Cari nama, KPI, catatan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <option value="">Semua Divisi</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <button
          onClick={() => setOnlyWithNotes((v) => !v)}
          className={`flex items-center gap-1.5 rounded-md border px-2 h-8 text-xs transition-colors ${onlyWithNotes ? "bg-primary text-primary-foreground border-primary" : "border-input text-muted-foreground hover:bg-accent"}`}
        >
          <MessageSquare className="h-3 w-3" />
          Ada Catatan
        </button>
      </div>

      {/* Stats */}
      <div className="text-xs text-muted-foreground">
        {totalReports} laporan · {totalWithNotes} dengan catatan
      </div>

      {/* Report list */}
      {isLoading ? (
        <div className="flex h-32 items-center justify-center">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-border">
          <p className="text-sm text-muted-foreground">Tidak ada laporan</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([date, dateReports]) => (
            <div key={date}>
              <div className="flex items-center gap-2 mb-2">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground">
                  {formatDateDisplay(date)} · {dateReports.length} laporan
                </span>
              </div>
              <div className="space-y-2">
                {dateReports.map((r) => {
                  const u = userMap[r.userId];
                  const kpi = kpiMap[r.kpiId];
                  const hasAuditLogs = !!(r.auditLogs && r.auditLogs.length > 0);
                  const isLogExpanded = expandedLogs.has(r.id);

                  return (
                    <div key={r.id} className="rounded-lg border border-border bg-card px-3.5 py-3 transition-colors hover:border-border/80">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-foreground">{u?.name ?? r.userId}</span>
                            <span className="text-xs text-muted-foreground">{u?.department ?? "—"}</span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap my-1.5">
                            {kpi?.type && (
                              <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-medium", typeColor[kpi.type])}>
                                {typeLabel[kpi.type] || kpi.type}
                              </span>
                            )}
                            <span className={cn("text-[10px] px-1.5 py-0.5 rounded border font-semibold", getBrandColor(kpi?.brand))}>
                              {kpi?.brand || "Umum"}
                            </span>
                            <span className="text-xs text-muted-foreground font-medium truncate">
                              {cleanKpiTitle(kpi?.title) || r.kpiId}
                            </span>
                          </div>
                          {r.notes && (
                            <p className="text-xs text-foreground/80 mt-1 flex items-start gap-1">
                              <MessageSquare className="h-3 w-3 mt-0.5 shrink-0 text-muted-foreground" />
                              <span>{r.notes}</span>
                            </p>
                          )}
                        </div>

                        {/* Nilai & Tombol Edit khusus Executive */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <p className="text-base font-bold tabular-nums text-foreground">
                            {formatValue(r.actualValue, kpi?.unit ?? "number")}
                          </p>
                          {isExecutive && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenEdit(r)}
                              className="h-7 px-2.5 text-xs gap-1 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                              title="Koreksi laporan harian KPI ini"
                            >
                              <Pencil className="h-3 w-3 text-muted-foreground" />
                              <span>Edit</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Dropdown Riwayat Update jika pernah diedit */}
                      {hasAuditLogs && (
                        <div className="mt-2.5 pt-2 border-t border-dashed border-border/70">
                          <button
                            type="button"
                            onClick={() => toggleLog(r.id)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/90 px-2 py-0.5 rounded transition-colors"
                          >
                            <History className="h-3 w-3 text-amber-600" />
                            <span>Riwayat Update ({r.auditLogs!.length})</span>
                            <ChevronDown className={cn("h-3 w-3 transition-transform duration-200", isLogExpanded && "rotate-180")} />
                          </button>

                          {isLogExpanded && (
                            <div className="mt-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[11px] pb-1">
                                <span className="font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                                  <History className="h-3 w-3 text-amber-600" /> Log Riwayat Perubahan
                                </span>
                                {isExecutive && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDeleteHistory(r)}
                                    className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700 hover:underline font-medium cursor-pointer"
                                    title="Hapus riwayat perubahan ini agar kembali normal"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Hapus Riwayat / Balikkan ke Normal</span>
                                  </button>
                                )}
                              </div>
                              <div className="space-y-1.5 pl-2.5 border-l-2 border-amber-400">
                                {r.auditLogs!.map((log) => (
                                  <div key={log.id} className="text-xs bg-muted/40 border border-border/60 rounded-md p-2.5 space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px]">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-foreground">{log.actorName}</span>
                                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                                          {log.actorRole}
                                        </span>
                                      </div>
                                      <span className="text-muted-foreground text-[10px]">{formatDateTimeDisplay(log.createdAt)}</span>
                                    </div>
                                    <div className="flex items-center gap-2 text-xs">
                                      <span className="text-muted-foreground">Nilai:</span>
                                      <span className="line-through text-red-500 font-mono">
                                        {formatValue(log.previousValue, kpi?.unit ?? "number")}
                                      </span>
                                      <span className="text-muted-foreground">➔</span>
                                      <span className="font-bold text-emerald-600 font-mono">
                                        {formatValue(log.newValue, kpi?.unit ?? "number")}
                                      </span>
                                    </div>
                                    {log.reason && (
                                      <p className="text-[11px] text-foreground/80 bg-background/80 rounded px-2 py-1 border border-border/50">
                                        <span className="font-semibold text-muted-foreground mr-1">Alasan:</span>
                                        "{log.reason}"
                                      </p>
                                    )}
                                    {log.newNotes !== log.previousNotes && (
                                      <p className="text-[11px] text-muted-foreground">
                                        <span className="font-medium">Catatan baru:</span> "{log.newNotes || "-"}"
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Koreksi Laporan KPI untuk Executive */}
      <Dialog open={!!editingReport} onOpenChange={(open) => !open && setEditingReport(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Pencil className="h-4 w-4 text-primary" />
              Koreksi Laporan KPI (Executive)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Perubahan nilai akan langsung memperbarui total capaian KPI staf dan otomatis tercatat ke riwayat audit.
            </DialogDescription>
          </DialogHeader>

          {editingReport && (
            <form onSubmit={handleSaveEdit} className="space-y-4 pt-1">
              <div className="rounded-lg bg-muted/50 border border-border/80 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Karyawan:</span>
                  <span className="font-semibold text-foreground">
                    {userMap[editingReport.userId]?.name ?? editingReport.userId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Divisi:</span>
                  <span>{userMap[editingReport.userId]?.department ?? "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tanggal:</span>
                  <span className="font-medium">{formatDateDisplay(editingReport.date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Indikator KPI:</span>
                  <span className="font-medium text-right max-w-[200px] truncate">
                    {cleanKpiTitle(kpiMap[editingReport.kpiId]?.title) || editingReport.kpiId}
                  </span>
                </div>
              </div>

              {saveError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
                  {saveError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="edit-val" className="text-xs font-semibold">
                  Nilai Aktual Baru <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="edit-val"
                  type="number"
                  step="any"
                  min="0"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  placeholder="Masukkan angka aktual baru..."
                  required
                  className="h-9"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-reason" className="text-xs font-semibold">
                  Alasan Perubahan / Koreksi <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="edit-reason"
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Contoh: Koreksi rekapan manual tanggal 27 Nov"
                  required
                  className="h-9 text-xs"
                />
                <p className="text-[10px] text-muted-foreground">
                  Alasan ini akan tersimpan permanen di riwayat update untuk transparansi audit.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-notes" className="text-xs font-semibold">
                  Catatan Laporan (Opsional)
                </Label>
                <Textarea
                  id="edit-notes"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Keterangan tambahan laporan..."
                  rows={2}
                  className="text-xs"
                />
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingReport(null)}
                  disabled={isSaving}
                  className="h-8 text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={isSaving}
                  className="h-8 text-xs font-semibold"
                >
                  {isSaving ? "Menyimpan..." : "Simpan Perubahan"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Hapus Riwayat / Balikkan ke Normal */}
      <Dialog open={!!deletingHistoryReport} onOpenChange={(open) => !open && setDeletingHistoryReport(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-red-700">
              <Trash2 className="h-4 w-4 text-red-600" />
              Hapus Riwayat & Kembalikan ke Normal
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Hapus catatan riwayat perubahan pada laporan ini agar kembali bersih seperti semula.
            </DialogDescription>
          </DialogHeader>

          {deletingHistoryReport && (
            <div className="space-y-4 pt-1">
              <div className="rounded-lg bg-muted/50 border border-border/80 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Karyawan:</span>
                  <span className="font-semibold text-foreground">
                    {userMap[deletingHistoryReport.userId]?.name ?? deletingHistoryReport.userId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tanggal:</span>
                  <span className="font-medium">{formatDateDisplay(deletingHistoryReport.date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nilai Saat Ini:</span>
                  <span className="font-bold text-foreground">
                    {formatValue(deletingHistoryReport.actualValue, kpiMap[deletingHistoryReport.kpiId]?.unit ?? "number")}
                  </span>
                </div>
                {deletingHistoryReport.auditLogs && deletingHistoryReport.auditLogs.length > 0 && (
                  <div className="flex justify-between border-t border-border/50 pt-1.5 mt-1.5">
                    <span className="text-muted-foreground">Nilai Asli Semula:</span>
                    <span className="font-bold text-emerald-700">
                      {formatValue(
                        [...deletingHistoryReport.auditLogs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0].previousValue,
                        kpiMap[deletingHistoryReport.kpiId]?.unit ?? "number",
                      )}
                    </span>
                  </div>
                )}
              </div>

              {deleteError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
                  {deleteError}
                </div>
              )}

              {/* Opsi Revert ke nilai asli */}
              <div className="flex items-start gap-2.5 p-3 rounded-lg border border-border bg-card">
                <input
                  type="checkbox"
                  id="revert-val"
                  checked={revertToOriginal}
                  onChange={(e) => setRevertToOriginal(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                />
                <div className="text-xs space-y-0.5">
                  <label htmlFor="revert-val" className="font-semibold text-foreground cursor-pointer">
                    Kembalikan nilai laporan ke angka semula
                  </label>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {revertToOriginal
                      ? "Nilai laporan akan otomatis di-rollback ke angka asli sebelum diedit dan total capaian KPI dihitung ulang."
                      : "Nilai saat ini tetap dipertahankan, hanya riwayat catatan edit yang dihapus bersih."}
                  </p>
                </div>
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDeletingHistoryReport(null)}
                  disabled={isDeletingHistory}
                  className="h-8 text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleConfirmDeleteHistory}
                  disabled={isDeletingHistory}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isDeletingHistory ? "Menghapus..." : "Ya, Hapus Riwayat"}</span>
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
