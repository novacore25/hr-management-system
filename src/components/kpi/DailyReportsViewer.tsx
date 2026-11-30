"use client";

import { useCallback, useMemo, useState } from "react";
import { MessageSquare, Pencil } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useApiQuery } from "@/hooks/useApi";
import { withQuery } from "@/lib/api-client";
import {
  cn,
  formatDateDisplay,
  formatNumber,
  formatPercentage,
  formatCurrency,
} from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getKpiRole } from "@/types";
import type { Period } from "@/components/kpi/PeriodPicker";
import type { DailyReport } from "@/types";

function formatValue(value: number, unit: string) {
  if (unit === "currency") return formatCurrency(value);
  if (unit === "percentage") return formatPercentage(value);
  return formatNumber(value);
}

// Helpers for date ranges
function todayISODate() {
  const d = new Date();
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function firstDayOfMonth(year: number, month: number) {
  const y = String(year);
  const m = String(month).padStart(2, "0");
  return `${y}-${m}-01`;
}

function lastDayOfMonth(year: number, month: number) {
  const d = new Date(year, month, 0);
  const y = String(d.getFullYear());
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

interface DailyReportsViewerProps {
  assignmentId: string;
  period: Period;
  currentYear: number;
  currentMonth: number;
  unit: string;
  kpiTitle?: string;
  userName?: string;
}

export function DailyReportsViewer({
  assignmentId,
  period,
  currentYear,
  currentMonth,
  unit,
  kpiTitle,
  userName,
}: DailyReportsViewerProps) {
  const { user } = useAuth();
  const userRole = user ? getKpiRole(user) : null;
  const isExecutive = userRole === "executive" || userRole === "developer";

  const today = todayISODate();

  const rangeStart =
    period.type === "range" ? period.start : firstDayOfMonth(currentYear, currentMonth);
  const monthEnd = lastDayOfMonth(currentYear, currentMonth);
  const rangeEnd =
    period.type === "range" ? period.end : today < monthEnd ? today : monthEnd;

  const { data, isLoading, refetch } = useApiQuery<{ reports: DailyReport[] }>(
    useCallback(
      () =>
        withQuery("/api/daily-reports", {
          assignmentId,
          from: rangeStart,
          to: rangeEnd,
        }),
      [assignmentId, rangeStart, rangeEnd],
    ),
    [assignmentId, rangeStart, rangeEnd],
  );

  const reports = useMemo(
    () =>
      [...(data?.reports ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [data],
  );

  // State modal koreksi laporan untuk Executive
  const [editingReport, setEditingReport] = useState<DailyReport | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editReason, setEditReason] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  function handleOpenEdit(r: DailyReport) {
    setEditingReport(r);
    setEditValue(String(r.actualValue));
    setEditNotes(r.notes || "");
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
      setSaveError("Alasan perubahan / koreksi wajib diisi.");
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

      toast.success("Laporan KPI berhasil dikoreksi dan log audit tercatat.");
      setEditingReport(null);
      if (refetch) await refetch();
    } catch (err) {
      console.error("Gagal edit laporan harian", err);
      setSaveError("Terjadi kesalahan jaringan.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-medium uppercase tracking-wide mb-2">
        <MessageSquare className="h-3 w-3" />
        Rincian Harian
        {!isLoading && reports.length > 0 && (
          <span className="text-foreground">({reports.length})</span>
        )}
      </div>

      {isLoading ? (
        <p className="text-[11px] text-muted-foreground italic mt-1 animate-pulse">
          Memuat laporan...
        </p>
      ) : reports.length === 0 ? (
        <p className="text-[11px] text-muted-foreground italic mt-1">
          Belum ada laporan di periode ini
        </p>
      ) : (
        <div className="space-y-3 max-h-48 overflow-y-auto pr-1 border-l-2 border-slate-100 ml-1.5 pl-3 py-1">
          {reports.map((r) => {
            const isPositive = r.actualValue > 0;
            return (
              <div key={r.id} className="relative group">
                <div className="absolute -left-[17px] top-1.5 h-2 w-2 rounded-full bg-slate-300 ring-2 ring-white" />
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-medium bg-white border border-slate-200 text-slate-500 px-1.5 py-0.5 rounded shadow-sm">
                      {formatDateDisplay(r.date)}
                    </span>
                    <span className={cn("text-[11px] font-bold", isPositive ? "text-teal-600" : "text-slate-400")}>
                      {isPositive ? "+" : ""}{formatValue(r.actualValue, unit)}
                    </span>
                  </div>
                  {isExecutive && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleOpenEdit(r)}
                      className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
                      title="Koreksi angka tanggal ini"
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {r.notes && r.notes.trim().length > 0 && (
                  <div className="mt-1 relative">
                    <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-amber-300 rounded-full" />
                    <p className="text-[11px] text-muted-foreground italic bg-amber-50/50 py-1 px-2 rounded-r-md ml-1 break-words">
                      "{r.notes}"
                    </p>
                  </div>
                )}
              </div>
            );
          })}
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
              Perubahan nilai akan langsung memperbarui capaian KPI staf dan otomatis tercatat ke riwayat audit.
            </DialogDescription>
          </DialogHeader>

          {editingReport && (
            <form onSubmit={handleSaveEdit} className="space-y-4 pt-1">
              <div className="rounded-lg bg-muted/50 border border-border/80 p-3 space-y-1.5 text-xs">
                {userName && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Karyawan:</span>
                    <span className="font-semibold text-foreground">{userName}</span>
                  </div>
                )}
                {kpiTitle && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Indikator KPI:</span>
                    <span className="font-medium text-right max-w-[200px] truncate">{kpiTitle}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tanggal:</span>
                  <span className="font-medium">{formatDateDisplay(editingReport.date)}</span>
                </div>
              </div>

              {saveError && (
                <div className="rounded-md bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
                  {saveError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="rv-val" className="text-xs font-semibold">
                  Nilai Aktual Baru <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rv-val"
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
                <Label htmlFor="rv-reason" className="text-xs font-semibold">
                  Alasan Perubahan / Koreksi <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rv-reason"
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Contoh: Koreksi rekapan manual tanggal 27 Nov"
                  required
                  className="h-9 text-xs"
                />
                <p className="text-[10px] text-muted-foreground">
                  Alasan akan tersimpan permanen di riwayat audit untuk transparansi.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rv-notes" className="text-xs font-semibold">
                  Catatan Laporan (Opsional)
                </Label>
                <Textarea
                  id="rv-notes"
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
    </>
  );
}
