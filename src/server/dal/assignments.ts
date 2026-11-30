import "server-only";
import { db } from "@/db";
import { and, eq, inArray, isNull, sql, desc, asc, gte, lte } from "drizzle-orm";
import {
  kpiAssignments,
  kpis,
  users,
  departments,
  dailyReports,
  dailyReportAuditLogs,
  monthlyScores,
  kpiHistories,
  kpiSettings,
} from "@/db/schema";
import {
  getPerformanceCategory,
  getWorkingDaysInMonth,
  getWorkingDaysElapsed,
} from "@/lib/performance";
import { ValidationError } from "./guards";
import type {
  KpiAssignmentWithDetails,
  AssignmentStatus,
  PerformanceCategory,
  QualityMonthScore,
} from "@/types";

// ─────────────────────────────────────────────────────────────
// Shape assignment yang dikirim ke UI.
// Field yang tidak ada di DB diisi default supaya 60 halaman
// lama tidak perlu diubah.
// ─────────────────────────────────────────────────────────────

type AssignmentRow = typeof kpiAssignments.$inferSelect & {
  kpiTitle: string | null;
  kpiDescription: string | null;
  kpiUnit: string | null;
  kpiPeriod: string | null;
  kpiStatus: string | null;
  kpiDepartmentId: string | null;
  kpiHideActual: boolean | null;
  kpiBrand: string | null;
  kpiDeletedAt: Date | null;
  userName: string | null;
  userPhoto: string | null;
  userKpiRole: string | null;
  departmentName: string | null;
};

function toAssignment(
  row: AssignmentRow,
  scores: Record<string, QualityMonthScore>,
): KpiAssignmentWithDetails {
  const kpi = {
    id: row.kpiId,
    title: row.kpiTitle ?? "(KPI dihapus)",
    description: row.kpiDescription ?? "",
    type: row.kpiType,
    unit: row.kpiUnit as never,
    period: row.kpiPeriod as never,
    status: (row.kpiStatus ?? "active") as never,
    department: row.departmentName ?? "",
    brand: row.kpiBrand ?? undefined,
    createdBy: "",
    monthlyTarget: 0,
    year: row.year,
    month: row.month,
    deletedAt: row.kpiDeletedAt ? row.kpiDeletedAt.toISOString() : null,
    hideActual: row.kpiHideActual ?? false,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  const user = {
    id: row.userId,
    name: row.userName ?? "",
    email: "",
    kpiRole: (row.userKpiRole ?? "tim") as never,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    department: row.departmentName,
    position: null,
    photoUrl: row.userPhoto,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    absensiRole: "staff" as const,
    absensiStatus: "active" as const,
    leaveQuota: 0,
    sickQuota: 0,
    isHidden: false,
  };

  const monthKey = `${row.year}-${String(row.month).padStart(2, "0")}`;
  const monthScore = scores[monthKey];
  const isSpecialType =
    row.kpiType === "quality" ||
    row.kpiType === "lead_tim" ||
    row.kpiType === "hr";

  const actualTotal =
    isSpecialType &&
    monthScore?.actualTotal !== undefined &&
    monthScore.actualTotal !== null
      ? monthScore.actualTotal
      : Number(row.actualTotal);

  const target = Number(row.monthlyTarget);
  const achievementPercentage =
    target > 0
      ? (actualTotal / target) * 100
      : isSpecialType &&
        monthScore?.achievementPercentage !== undefined &&
        monthScore.achievementPercentage !== null
        ? monthScore.achievementPercentage
        : Number(row.achievementPercentage);

  return {
    id: row.id,
    kpiId: row.kpiId,
    kpiType: row.kpiType,
    userId: row.userId,
    department: row.departmentName ?? "",
    status: row.status,
    monthlyTarget: Number(row.monthlyTarget),
    currentDailyTarget: Number(row.currentDailyTarget),
    actualTotal,
    expectedTotal: Number(row.expectedTotal),
    achievementPercentage,
    performanceCategory: getPerformanceCategory(
      achievementPercentage,
    ) as PerformanceCategory,
    workingDaysTotal: row.workingDaysTotal,
    workingDaysElapsed: row.workingDaysElapsed,
    workingDaysRemaining: row.workingDaysRemaining,
    activeDays: row.activeDays,
    qualityNotes:
      monthScore?.qualityNotes ||
      row.qualityNotes ||
      "",
    year: row.year,
    month: row.month,
    heldAt: row.heldAt ? row.heldAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    kpi,
    user,
    monthlyScores: scores,
  } as unknown as KpiAssignmentWithDetails;
}

const assignmentSelect = {
  id: kpiAssignments.id,
  kpiId: kpiAssignments.kpiId,
  kpiType: kpiAssignments.kpiType,
  userId: kpiAssignments.userId,
  departmentId: kpiAssignments.departmentId,
  monthlyTarget: kpiAssignments.monthlyTarget,
  currentDailyTarget: kpiAssignments.currentDailyTarget,
  actualTotal: kpiAssignments.actualTotal,
  expectedTotal: kpiAssignments.expectedTotal,
  achievementPercentage: kpiAssignments.achievementPercentage,
  performanceCategory: kpiAssignments.performanceCategory,
  workingDaysTotal: kpiAssignments.workingDaysTotal,
  workingDaysElapsed: kpiAssignments.workingDaysElapsed,
  workingDaysRemaining: kpiAssignments.workingDaysRemaining,
  activeDays: kpiAssignments.activeDays,
  qualityNotes: kpiAssignments.qualityNotes,
  year: kpiAssignments.year,
  month: kpiAssignments.month,
  status: kpiAssignments.status,
  heldAt: kpiAssignments.heldAt,
  cancelledAt: kpiAssignments.cancelledAt,
  completedAt: kpiAssignments.completedAt,
  createdAt: kpiAssignments.createdAt,
  updatedAt: kpiAssignments.updatedAt,
  kpiTitle: kpis.title,
  kpiDescription: kpis.description,
  kpiUnit: kpis.unit,
  kpiPeriod: kpis.period,
  kpiStatus: kpis.status,
  kpiDepartmentId: kpis.departmentId,
  kpiHideActual: kpis.hideActual,
  kpiBrand: kpis.brand,
  kpiDeletedAt: kpis.deletedAt,
  userName: users.name,
  userPhoto: users.photoUrl,
  userKpiRole: users.kpiRole,
  departmentName: departments.name,
};

/** Skor quality per bulan untuk sekumpulan assignment. */
async function loadScores(
  assignmentIds: string[],
): Promise<Record<string, Record<string, QualityMonthScore>>> {
  if (assignmentIds.length === 0) return {};

  const rows = await db
    .select()
    .from(monthlyScores)
    .where(inArray(monthlyScores.assignmentId, assignmentIds));

  const out: Record<string, Record<string, QualityMonthScore>> = {};
  for (const r of rows) {
    const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
    (out[r.assignmentId] ??= {})[key] = {
      actualTotal: Number(r.actualTotal),
      achievementPercentage: Number(r.achievementPercentage),
      performanceCategory: getPerformanceCategory(
        Number(r.achievementPercentage),
      ),
      qualityNotes: r.notes ?? "",
      updatedAt: r.updatedAt.toISOString(),
    };
  }
  return out;
}

async function hydrate(
  rows: AssignmentRow[],
): Promise<KpiAssignmentWithDetails[]> {
  const scores = await loadScores(rows.map((r) => r.id));
  return rows.map((r) => toAssignment(r, scores[r.id] ?? {}));
}

// ─────────────────────────────────────────────────────────────
// QUERY
// ─────────────────────────────────────────────────────────────

/** Assignment milik satu user pada satu periode. */
export async function listUserAssignments(
  userId: string,
  year: number,
  month: number,
  statuses: AssignmentStatus[],
): Promise<KpiAssignmentWithDetails[]> {
  const rows = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(
      and(
        eq(kpiAssignments.userId, userId),
        eq(kpiAssignments.year, year),
        eq(kpiAssignments.month, month),
        inArray(kpiAssignments.status, statuses),
        isNull(kpis.deletedAt),
      ),
    )
    .orderBy(desc(kpiAssignments.createdAt));

  return hydrate(rows as AssignmentRow[]);
}

/** Semua assignment pada satu periode (untuk HR/Executive). */
export async function listAllAssignments(
  year: number,
  month: number,
  statuses?: AssignmentStatus[],
): Promise<KpiAssignmentWithDetails[]> {
  const conds = [
    eq(kpiAssignments.year, year),
    eq(kpiAssignments.month, month),
  ];
  conds.push(isNull(kpis.deletedAt));
  if (statuses?.length) conds.push(inArray(kpiAssignments.status, statuses));

  const rows = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(and(...conds))
    .orderBy(desc(kpiAssignments.createdAt));

  return hydrate(rows as AssignmentRow[]);
}

/** Assignment milik satu divisi. */
export async function listDepartmentAssignments(
  deptId: string,
  year: number,
  month: number,
  statuses?: AssignmentStatus[],
): Promise<KpiAssignmentWithDetails[]> {
  const conds = [
    eq(kpiAssignments.departmentId, deptId),
    eq(kpiAssignments.year, year),
    eq(kpiAssignments.month, month),
  ];
  conds.push(isNull(kpis.deletedAt));
  if (statuses?.length) conds.push(inArray(kpiAssignments.status, statuses));

  const rows = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(and(...conds))
    .orderBy(desc(kpiAssignments.createdAt));

  return hydrate(rows as AssignmentRow[]);
}

/**
 * Assignment milik divisi yang dikelola Head, plus assignment Head sendiri.
 *
 * `managedDepartmentIds` SELALU berasal dari `users.managed_departments` di
 * server. Halaman /dashboard/head/penugasan dan /dashboard/hr/assignments
 * sebelumnya mengambil daftar itu dari `AuthContext` di browser lalu
 * menyaring daftar user di client sebelum menanyakan — jadi Head tinggal
 * mengubah nilai itu untuk melihat divisi orang lain.
 *
 * Assignment milik Head sendiri sering tidak punya `department_id` (dia
 * undivided), jadi tanpa `OR user_id` dia tidak akan melihat KPI-nya
 * sendiri.
 */
export async function listManagedAssignments(
  managedDepartmentIds: string[],
  year: number,
  month: number,
  statuses: AssignmentStatus[],
  selfUserId: string,
): Promise<KpiAssignmentWithDetails[]> {
  const conds = [
    eq(kpiAssignments.year, year),
    eq(kpiAssignments.month, month),
    inArray(kpiAssignments.status, statuses),
  ];

  conds.push(isNull(kpis.deletedAt));

  if (managedDepartmentIds.length === 0) {
    // Tidak mengelola satu divisi pun: hanya assignment miliknya sendiri.
    conds.push(eq(kpiAssignments.userId, selfUserId));
  } else {
    conds.push(
      sql`(${kpiAssignments.departmentId} IN (${managedDepartmentIds})
        OR ${kpiAssignments.userId} = ${selfUserId})`,
    );
  }

  const rows = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(and(...conds))
    .orderBy(desc(kpiAssignments.createdAt));

  return hydrate(rows as AssignmentRow[]);
}

/**
 * Assignment untuk user yang login, dalam rentang bulan.
 * Dipakai halaman /dashboard/tim?mode=range
 */
export async function listUserAssignmentsInRange(
  userId: string,
  fromYear: number,
  fromMonth: number,
  toYear: number,
  toMonth: number,
): Promise<KpiAssignmentWithDetails[]> {
  const rows = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(
      and(
        eq(kpiAssignments.userId, userId),
        isNull(kpis.deletedAt),
        inArray(kpiAssignments.status, [
          "active",
          "completed",
          "hold",
          "cancelled",
        ]),
        sql`(${kpiAssignments.year} > ${fromYear}
             OR (${kpiAssignments.year} = ${fromYear} AND ${kpiAssignments.month} >= ${fromMonth}))`,
        sql`(${kpiAssignments.year} < ${toYear}
             OR (${kpiAssignments.year} = ${toYear} AND ${kpiAssignments.month} <= ${toMonth}))`,
      ),
    )
    .orderBy(desc(kpiAssignments.year), desc(kpiAssignments.month));

  return hydrate(rows as AssignmentRow[]);
}

export async function findAssignmentById(
  id: string,
): Promise<KpiAssignmentWithDetails | null> {
  const [row] = await db
    .select(assignmentSelect)
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .innerJoin(users, eq(kpiAssignments.userId, users.id))
    .leftJoin(departments, eq(kpiAssignments.departmentId, departments.id))
    .where(eq(kpiAssignments.id, id))
    .limit(1);

  return row ? toAssignment(row as AssignmentRow, {}) : null;
}

/**
 * Pemilik sebuah assignment beserta divisi mentahnya.
 *
 * `KpiAssignmentWithDetails` hanya membawa NAMA divisi, sedangkan
 * otorisasi harus membandingkan **id** dengan `users.managed_departments`.
 * Karena itu query terpisah, bukan nameof(long field).
 */
export async function getAssignmentOwner(
  id: string,
): Promise<{ userId: string; departmentId: string | null } | null> {
  const [row] = await db
    .select({
      userId: kpiAssignments.userId,
      departmentId: kpiAssignments.departmentId,
    })
    .from(kpiAssignments)
    .where(eq(kpiAssignments.id, id))
    .limit(1);

  return row ?? null;
}

// ─────────────────────────────────────────────────────────────
// WRITE
// ─────────────────────────────────────────────────────────────

export type NewAssignmentInput = {
  kpiId: string;
  userId: string;
  departmentId: string | null;
  monthlyTarget: number;
  year: number;
  month: number;
  workingDaysTotal: number;
  assignedBy: string;
};

/**
 * Buat banyak assignment sekaligus.
 * Assignment duplikat (user + kpi + periode) di-skip dengan
 * `onConflictDoNothing` — bukan error, supaya bulk import tidak
 * gagal di tengah jalan.
 */
export async function createAssignments(
  inputs: NewAssignmentInput[],
): Promise<{ created: number; skipped: number }> {
  if (inputs.length === 0) return { created: 0, skipped: 0 };

  const now = new Date();

  const rows = inputs.map((i) => ({
    kpiId: i.kpiId,
    // Placeholder, dikoreksi dari tabel kpis di bawah.
    kpiType: "result" as typeof kpiAssignments.kpiType.enumValues[number],
    userId: i.userId,
    departmentId: i.departmentId,
    monthlyTarget: String(i.monthlyTarget),
    actualTotal: "0",
    expectedTotal: "0",
    achievementPercentage: "0",
    currentDailyTarget: String(
      i.workingDaysTotal > 0 ? i.monthlyTarget / i.workingDaysTotal : 0,
    ),
    workingDaysTotal: i.workingDaysTotal,
    workingDaysElapsed: 0,
    workingDaysRemaining: i.workingDaysTotal,
    activeDays: 0,
    status: "active" as const,
    performanceCategory: "warning" as const,
    year: i.year,
    month: i.month,
    assignedBy: i.assignedBy,
    createdAt: now,
    updatedAt: now,
  }));

  // Ambil kpiType + periode asli dari tabel kpis
  const kpiIds = [...new Set(inputs.map((i) => i.kpiId))];
  const kpiRows = await db
    .select({
      id: kpis.id,
      type: kpis.type,
      title: kpis.title,
      period: kpis.period,
      year: kpis.year,
      month: kpis.month,
    })
    .from(kpis)
    .where(inArray(kpis.id, kpiIds));
  const kpiById = new Map(kpiRows.map((r) => [r.id, r]));

  // KPI yang tidak ada tidak boleh ikut ter-insert. Dulu halaman menulis
  // begitu saja; klausa FK hanya menahan kalau constraint-nya benar-benar
  // ada, dan `onConflictDoNothing` di bawah bisa menyembunyikan kegagalannya
  // jadi "created: 0" — bukan error yang jelas.
  const unknown = kpiIds.filter((id) => !kpiById.has(id));
  if (unknown.length === kpiIds.length) {
    throw new ValidationError("KPI yang dipilih tidak ditemukan.");
  }

  for (const r of rows) {
    const kpi = kpiById.get(r.kpiId);
    if (!kpi) {
      throw new ValidationError(
        `KPI ${r.kpiId} tidak ditemukan. Muat ulang halaman lalu coba lagi.`,
      );
    }

    // Tiap baris `kpis` sudah terikat ke satu periode (year, month).
    // Assignment untuk periode lain membuat `kpis.monthlyTarget` — yang
    // di-recalc dari SUM seluruh assignment KPI itu tanpa filter periode —
    // jadi angkanya bercampur bulan. formerly form "Tugaskan KPI" bisa
    // menulis ke periode yang salah dan target KPI-level langsung rusak.
    if (kpi.year !== r.year || kpi.month !== r.month) {
      throw new ValidationError(
        `KPI "${kpi.title}" milik periode ${kpi.year}-${kpi.month}, bukan ${r.year}-${r.month}. Pilih KPI untuk periode tersebut.`,
      );
    }

    r.kpiType = kpi.type;
    if (kpi.period === "daily") {
      // Untuk KPI bertipe daily, target harian adalah nilai target itu sendiri
      r.currentDailyTarget = r.monthlyTarget;
    }
  }

  const inserted = await db
    .insert(kpiAssignments)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: kpiAssignments.id });

  // KPI yang tadinya draft/hold diaktifkan, kalau ada assignment baru.
  // formerly ini dilakukan halaman dengan `update({ status: "active" }).in("id", ...)`
  // dari browser, terpisah dari insert — kalau request kedua gagal, KPI
  // tetap draft padahal sudah ada assignment aktif.
  const touchedKpiIds = [...new Set(inputs.map((i) => i.kpiId))];
  if (inserted.length > 0) {
    await db
      .update(kpis)
      .set({ status: "active", updatedAt: new Date() })
      .where(
        and(
          inArray(kpis.id, touchedKpiIds),
          inArray(kpis.status, ["draft", "hold"]),
        ),
      );
  }

  // Recalc target tiap KPI yang terpengaruh
  for (const id of touchedKpiIds) {
    await recalcKpiTargetSafe(id);
  }

  return { created: inserted.length, skipped: rows.length - inserted.length };
}

async function recalcKpiTargetSafe(kpiId: string) {
  const [row] = await db
    .select({
      total: sql<number>`coalesce(sum(${kpiAssignments.monthlyTarget}), 0)`,
    })
    .from(kpiAssignments)
    .where(
      and(eq(kpiAssignments.kpiId, kpiId), sql`${kpiAssignments.status} <> 'cancelled'`),
    );
  await db
    .update(kpis)
    .set({ monthlyTarget: String(Number(row?.total ?? 0)), updatedAt: new Date() })
    .where(eq(kpis.id, kpiId));
}

/** Berapa assignment aktif (active/hold) milik sebuah KPI. */
export async function countActiveAssignments(kpiId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(kpiAssignments)
    .where(
      and(
        eq(kpiAssignments.kpiId, kpiId),
        inArray(kpiAssignments.status, ["active", "hold"]),
      ),
    );
  return Number(row?.n ?? 0);
}

/**
 * Batalkan seluruh assignment aktif milik sebuah KPI.
 *
 * Dipakai bersama soft-delete KPI. formerly halaman
 * /dashboard/head/kpi-setup melakukan dua update dari browser — cancel
 * assignment dulu, baru set `deleted_at` — tanpa memeriksa hasilnya.
 * Kalau langkah pertama gagal, KPI terhapus tapi penugasannya tetap aktif
 * dan tidak terlihat di mana pun.
 */
export async function cancelAssignmentsForKpi(
  kpiId: string,
  actorId?: string,
): Promise<number> {
  const now = new Date();
  const safeActorId =
    actorId && typeof actorId === "string" && actorId.trim().length > 0
      ? actorId.trim()
      : null;

  const cancelled = await db
    .update(kpiAssignments)
    .set({ status: "cancelled", cancelledAt: now, updatedAt: now })
    .where(
      and(
        eq(kpiAssignments.kpiId, kpiId),
        sql`${kpiAssignments.status} <> 'cancelled'`,
      ),
    )
    .returning({ id: kpiAssignments.id, userId: kpiAssignments.userId });

  for (const a of cancelled) {
    try {
      await db.insert(kpiHistories).values({
        assignmentId: a.id,
        userId: a.userId,
        action: "status_cancelled",
        oldValue: { status: "active_or_hold" },
        newValue: { status: "cancelled", reason: "kpi_deleted" },
        triggeredBy: safeActorId,
        createdAt: now,
      });
    } catch (e) {
      console.warn(
        `[cancelAssignmentsForKpi] Catat audit history gagal untuk assignment ${a.id}:`,
        e,
      );
    }
  }

  return cancelled.length;
}

/** Ubah status assignment + tulis audit log. */
export async function setAssignmentStatus(
  id: string,
  status: AssignmentStatus,
  actorId: string,
): Promise<void> {
  const [before] = await db
    .select()
    .from(kpiAssignments)
    .where(eq(kpiAssignments.id, id))
    .limit(1);

  if (!before) throw new Error("Assignment tidak ditemukan.");

  const now = new Date();
  const patch: Record<string, unknown> = { status, updatedAt: now };
  if (status === "hold") patch.heldAt = now;
  if (status === "cancelled") patch.cancelledAt = now;
  if (status === "completed") patch.completedAt = now;

  await db.update(kpiAssignments).set(patch).where(eq(kpiAssignments.id, id));

  await db.insert(kpiHistories).values({
    assignmentId: id,
    userId: before.userId,
    action: `status_${status}`,
    oldValue: { status: before.status },
    newValue: { status },
    triggeredBy: actorId,
    createdAt: now,
  });
}

/** Ubah status multiple assignments sekaligus + audit log. */
export async function bulkSetAssignmentStatus(
  ids: string[],
  status: AssignmentStatus,
  actorId: string,
): Promise<number> {
  if (ids.length === 0) return 0;

  const records = await db
    .select({
      id: kpiAssignments.id,
      userId: kpiAssignments.userId,
      status: kpiAssignments.status,
    })
    .from(kpiAssignments)
    .where(inArray(kpiAssignments.id, ids));

  if (records.length === 0) return 0;

  // Hanya ubah status yang relevan:
  // - Tutup semua ('hold'): hanya ubah penugasan yang sedang 'active'
  // - Buka semua ('active'): hanya ubah penugasan yang sedang 'hold'
  // Penugasan yang sudah 'cancelled' (dibatalkan) atau 'completed' TIDAK BOLEH tersentuh!
  const toUpdate = records.filter((r) => {
    if (status === "hold") return r.status === "active";
    if (status === "active") return r.status === "hold";
    return r.status !== status && r.status !== "cancelled";
  });
  if (toUpdate.length === 0) return 0;

  const now = new Date();
  const patch: Record<string, unknown> = { status, updatedAt: now };
  if (status === "hold") patch.heldAt = now;
  if (status === "cancelled") patch.cancelledAt = now;
  if (status === "completed") patch.completedAt = now;

  const updateIds = toUpdate.map((r) => r.id);
  await db
    .update(kpiAssignments)
    .set(patch)
    .where(inArray(kpiAssignments.id, updateIds));

  await db.insert(kpiHistories).values(
    toUpdate.map((r) => ({
      assignmentId: r.id,
      userId: r.userId,
      action: `status_${status}`,
      oldValue: { status: r.status },
      newValue: { status },
      triggeredBy: actorId,
      createdAt: now,
    })),
  );

  return toUpdate.length;
}

/** Tutup atau buka semua assignment milik satu karyawan pada periode tertentu. */
export async function setUserAssignmentsStatus(
  userId: string,
  year: number,
  month: number,
  status: AssignmentStatus,
  actorId: string,
  departmentIds?: string[],
): Promise<number> {
  const conditions = [
    eq(kpiAssignments.userId, userId),
    eq(kpiAssignments.year, year),
    eq(kpiAssignments.month, month),
  ];

  if (departmentIds && departmentIds.length > 0) {
    conditions.push(inArray(kpiAssignments.departmentId, departmentIds));
  }

  const records = await db
    .select({
      id: kpiAssignments.id,
      userId: kpiAssignments.userId,
      status: kpiAssignments.status,
    })
    .from(kpiAssignments)
    .where(and(...conditions));

  if (records.length === 0) return 0;

  // Hanya ubah status yang relevan:
  // - Tutup semua ('hold'): hanya ubah penugasan yang sedang 'active'
  // - Buka semua ('active'): hanya ubah penugasan yang sedang 'hold'
  // Penugasan yang sudah 'cancelled' (dibatalkan) atau 'completed' TIDAK BOLEH tersentuh!
  const toUpdate = records.filter((r) => {
    if (status === "hold") return r.status === "active";
    if (status === "active") return r.status === "hold";
    return r.status !== status && r.status !== "cancelled";
  });
  if (toUpdate.length === 0) return 0;

  const now = new Date();
  const patch: Record<string, unknown> = { status, updatedAt: now };
  if (status === "hold") patch.heldAt = now;
  if (status === "cancelled") patch.cancelledAt = now;
  if (status === "completed") patch.completedAt = now;

  const updateIds = toUpdate.map((r) => r.id);
  await db
    .update(kpiAssignments)
    .set(patch)
    .where(inArray(kpiAssignments.id, updateIds));

  await db.insert(kpiHistories).values(
    toUpdate.map((r) => ({
      assignmentId: r.id,
      userId: r.userId,
      action: `status_${status}`,
      oldValue: { status: r.status },
      newValue: { status },
      triggeredBy: actorId,
      createdAt: now,
    })),
  );

  return toUpdate.length;
}

/** Tutup atau buka assignment untuk beberapa karyawan sekaligus pada periode tertentu. */
export async function setUsersAssignmentsStatus(
  userIds: string[],
  year: number,
  month: number,
  status: AssignmentStatus,
  actorId: string,
  departmentIds?: string[],
): Promise<number> {
  if (userIds.length === 0) return 0;

  const conditions = [
    inArray(kpiAssignments.userId, userIds),
    eq(kpiAssignments.year, year),
    eq(kpiAssignments.month, month),
  ];

  if (departmentIds && departmentIds.length > 0) {
    conditions.push(inArray(kpiAssignments.departmentId, departmentIds));
  }

  const records = await db
    .select({
      id: kpiAssignments.id,
      userId: kpiAssignments.userId,
      status: kpiAssignments.status,
    })
    .from(kpiAssignments)
    .where(and(...conditions));

  if (records.length === 0) return 0;

  // Hanya ubah status yang relevan:
  // - Tutup semua ('hold'): hanya ubah penugasan yang sedang 'active'
  // - Buka semua ('active'): hanya ubah penugasan yang sedang 'hold'
  // Penugasan yang sudah 'cancelled' (dibatalkan) atau 'completed' TIDAK BOLEH tersentuh!
  const toUpdate = records.filter((r) => {
    if (status === "hold") return r.status === "active";
    if (status === "active") return r.status === "hold";
    return r.status !== status && r.status !== "cancelled";
  });
  if (toUpdate.length === 0) return 0;

  const now = new Date();
  const patch: Record<string, unknown> = { status, updatedAt: now };
  if (status === "hold") patch.heldAt = now;
  if (status === "cancelled") patch.cancelledAt = now;
  if (status === "completed") patch.completedAt = now;

  const updateIds = toUpdate.map((r) => r.id);
  await db
    .update(kpiAssignments)
    .set(patch)
    .where(inArray(kpiAssignments.id, updateIds));

  await db.insert(kpiHistories).values(
    toUpdate.map((r) => ({
      assignmentId: r.id,
      userId: r.userId,
      action: `status_${status}`,
      oldValue: { status: r.status },
      newValue: { status },
      triggeredBy: actorId,
      createdAt: now,
    })),
  );

  return toUpdate.length;
}

/** Ubah target per orang. Total KPI ikut di-recalc. */
export async function setAssignmentTarget(
  id: string,
  monthlyTarget: number,
  actorId: string,
): Promise<void> {
  const [before] = await db
    .select()
    .from(kpiAssignments)
    .where(eq(kpiAssignments.id, id))
    .limit(1);

  if (!before) throw new Error("Assignment tidak ditemukan.");

  await db
    .update(kpiAssignments)
    .set({ monthlyTarget: String(monthlyTarget), updatedAt: new Date() })
    .where(eq(kpiAssignments.id, id));

  await db.insert(kpiHistories).values({
    assignmentId: id,
    userId: before.userId,
    action: "target_changed",
    oldValue: { monthlyTarget: Number(before.monthlyTarget) },
    newValue: { monthlyTarget },
    triggeredBy: actorId,
    createdAt: new Date(),
  });

  await recalcAssignmentTotals(id);
  await recalcKpiTargetSafe(before.kpiId);
}

export async function deleteAssignment(id: string): Promise<void> {
  const [before] = await db
    .select({ kpiId: kpiAssignments.kpiId })
    .from(kpiAssignments)
    .where(eq(kpiAssignments.id, id))
    .limit(1);

  await db.delete(kpiAssignments).where(eq(kpiAssignments.id, id));
  if (before) await recalcKpiTargetSafe(before.kpiId);
}

// ─────────────────────────────────────────────────────────────
// DAILY REPORTS
// ─────────────────────────────────────────────────────────────

/**
 * Berapa hari kerja yang sudah lewat untuk satu periode.
 *
 * PENTING: kolom `working_days_elapsed` TIDAK PERNAH diisi di mana pun —
 * tidak ada trigger, tidak ada kode yang menulisnya.默认值 0, jadi
 * expectedTotal selalu 0, jadi pacePct selalu 0.
 *
 * Akibatnya achievementPercentage untuk KPI bertipe `result` / `activity`
 * SELALU 0, berapa pun laporan yang sudah diisi. Tidak ada error, tidak
 * ada warning — angkanya просто 0.
 *
 * Jadi dihitung di sini dari periode assignment dan tanggal hari ini.
 * Nilai yang tersimpan di kolom dipakai sebagai batas atas kalau ada,
 * supaya data yang sudah benar tidak tertimpa.
 */
function elapsedWorkingDays(
  year: number,
  month: number,
  stored: number,
): number {
  const today = new Date();
  const isCurrentMonth =
    year === today.getFullYear() && month === today.getMonth() + 1;
  const isPast =
    year < today.getFullYear() ||
    (year === today.getFullYear() && month < today.getMonth() + 1);

  // Bulan lalu atau lebih lama: seluruh hari kerja sudah lewat.
  if (isPast) return getWorkingDaysInMonth(year, month);

  // Bulan depan: belum ada yang lewat.
  if (!isCurrentMonth) return 0;

  const computed = getWorkingDaysElapsed(year, month, today.getDate());

  // Kalau kolomnya punya angka yang lebih besar (mis. diimpor), hormati.
  return Math.max(computed, stored);
}

type DailyReportRow = typeof dailyReports.$inferSelect;
type DailyReportAuditLogRow = typeof dailyReportAuditLogs.$inferSelect;

function toAuditLog(row: DailyReportAuditLogRow) {
  return {
    id: row.id,
    dailyReportId: row.dailyReportId,
    assignmentId: row.assignmentId,
    actorId: row.actorId,
    actorName: row.actorName,
    actorRole: row.actorRole,
    previousValue: Number(row.previousValue),
    newValue: Number(row.newValue),
    previousNotes: row.previousNotes ?? null,
    newNotes: row.newNotes ?? null,
    reason: row.reason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toReport(
  row: DailyReportRow,
  auditLogs: DailyReportAuditLogRow[] = [],
) {
  return {
    id: row.id,
    assignmentId: row.assignmentId,
    kpiId: row.kpiId,
    userId: row.userId,
    // Kolom `date` dari Drizzle sudah berupa string "YYYY-MM-DD"
    date: String(row.date),
    actualValue: Number(row.value),
    notes: row.notes ?? "",
    department: "",
    isHolidayRollover: row.isHolidayRollover,
    originalDate: row.originalDate ? String(row.originalDate) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    auditLogs: auditLogs.map(toAuditLog),
  };
}

/** Semua laporan untuk satu assignment. */
export async function listReportsForAssignment(
  assignmentId: string,
  userId: string,
): Promise<ReturnType<typeof toReport>[]> {
  const rows = await db
    .select()
    .from(dailyReports)
    .where(
      and(
        eq(dailyReports.assignmentId, assignmentId),
        eq(dailyReports.userId, userId),
      ),
    )
    .orderBy(desc(dailyReports.date));

  if (rows.length === 0) return [];

  const reportIds = rows.map((r) => r.id);
  const auditRows = await db
    .select()
    .from(dailyReportAuditLogs)
    .where(inArray(dailyReportAuditLogs.dailyReportId, reportIds))
    .orderBy(desc(dailyReportAuditLogs.createdAt));

  const logsByReport = new Map<string, DailyReportAuditLogRow[]>();
  for (const log of auditRows) {
    const list = logsByReport.get(log.dailyReportId) ?? [];
    list.push(log);
    logsByReport.set(log.dailyReportId, list);
  }

  return rows.map((r) => toReport(r, logsByReport.get(r.id) ?? []));
}

/** Laporan dalam rentang tanggal (opsional filter user/assignment). */
export async function listReportsInRange(
  from: string,
  to: string,
  userId?: string,
  assignmentIds?: string[],
): Promise<ReturnType<typeof toReport>[]> {
  const conds = [
    gte(dailyReports.date, from),
    lte(dailyReports.date, to),
  ];
  if (userId) conds.push(eq(dailyReports.userId, userId));
  if (assignmentIds?.length) {
    conds.push(inArray(dailyReports.assignmentId, assignmentIds));
  }

  const rows = await db
    .select()
    .from(dailyReports)
    .where(and(...conds))
    .orderBy(desc(dailyReports.date));

  if (rows.length === 0) return [];

  const reportIds = rows.map((r) => r.id);
  const auditRows = await db
    .select()
    .from(dailyReportAuditLogs)
    .where(inArray(dailyReportAuditLogs.dailyReportId, reportIds))
    .orderBy(desc(dailyReportAuditLogs.createdAt));

  const logsByReport = new Map<string, DailyReportAuditLogRow[]>();
  for (const log of auditRows) {
    const list = logsByReport.get(log.dailyReportId) ?? [];
    list.push(log);
    logsByReport.set(log.dailyReportId, list);
  }

  return rows.map((r) => toReport(r, logsByReport.get(r.id) ?? []));
}

/**
 * Tambah / perbarui laporan harian untuk satu assignment + tanggal.
 * Memakai upsert karena ada unique constraint (assignment_id, date).
 * Setelah simpan, total assignment dihitung ulang (pengganti trigger DB).
 */
export async function upsertDailyReport(params: {
  assignmentId: string;
  kpiId: string;
  userId: string;
  date: string;
  value: number;
  notes?: string | null;
}): Promise<void> {
  const now = new Date();

  await db
    .insert(dailyReports)
    .values({
      assignmentId: params.assignmentId,
      kpiId: params.kpiId,
      userId: params.userId,
      date: params.date,
      value: String(params.value),
      notes: params.notes ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [dailyReports.assignmentId, dailyReports.date],
      set: {
        value: String(params.value),
        notes: params.notes ?? null,
        updatedAt: now,
      },
    });

  await recalcAssignmentTotals(params.assignmentId);
}

export async function findDailyReportById(
  id: string,
): Promise<{ id: string; userId: string; assignmentId: string; value: string; notes: string | null } | null> {
  const [row] = await db
    .select({
      id: dailyReports.id,
      userId: dailyReports.userId,
      assignmentId: dailyReports.assignmentId,
      value: dailyReports.value,
      notes: dailyReports.notes,
    })
    .from(dailyReports)
    .where(eq(dailyReports.id, id))
    .limit(1);

  return row ?? null;
}

/**
 * Koreksi nilai satu laporan yang sudah ada, lalu recalc total assignment.
 *
 * formerly halaman /dashboard/tim/history melakukan
 * `daily_reports.update({ value, notes }).eq("id", id)` dari browser tanpa
 * menyentuh `kpi_assignments` — sehingga skor KPI di dashboard tetap memakai
 * total lama. Angka yang tampil di riwayat dan angka yang dipakai rekap
 * jadi berbeda.
 */
export async function updateDailyReport(
  id: string,
  value: number,
  notes: string | null,
  actor?: {
    id: string;
    name: string;
    role: string;
    reason?: string | null;
  },
): Promise<void> {
  const [before] = await db
    .select({
      id: dailyReports.id,
      assignmentId: dailyReports.assignmentId,
      value: dailyReports.value,
      notes: dailyReports.notes,
    })
    .from(dailyReports)
    .where(eq(dailyReports.id, id))
    .limit(1);

  if (!before) throw new ValidationError("Laporan tidak ditemukan.");

  await db
    .update(dailyReports)
    .set({ value: String(value), notes, updatedAt: new Date() })
    .where(eq(dailyReports.id, id));

  if (actor) {
    await db.insert(dailyReportAuditLogs).values({
      dailyReportId: id,
      assignmentId: before.assignmentId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      previousValue: before.value,
      newValue: String(value),
      previousNotes: before.notes,
      newNotes: notes,
      reason: actor.reason ?? null,
      createdAt: new Date(),
    });
  }

  await recalcAssignmentTotals(before.assignmentId);
}

export async function deleteDailyReport(
  assignmentId: string,
  date: string,
): Promise<void> {
  await db
    .delete(dailyReports)
    .where(and(eq(dailyReports.assignmentId, assignmentId), eq(dailyReports.date, date)));
  await recalcAssignmentTotals(assignmentId);
}

/**
 * Hapus seluruh riwayat audit log untuk satu laporan harian.
 * Jika `revertToOriginal` bernilai true, nilai laporan akan di-rollback ke angka asli
 * (previous_value pada audit log pertama) dan total assignment dihitung ulang.
 */
export async function deleteDailyReportAuditLogs(
  dailyReportId: string,
  revertToOriginal = false,
): Promise<{ restoredValue: number | null }> {
  const logs = await db
    .select()
    .from(dailyReportAuditLogs)
    .where(eq(dailyReportAuditLogs.dailyReportId, dailyReportId))
    .orderBy(asc(dailyReportAuditLogs.createdAt));

  let restoredValue: number | null = null;

  if (revertToOriginal && logs.length > 0) {
    const originalLog = logs[0];
    restoredValue = Number(originalLog.previousValue);

    await db
      .update(dailyReports)
      .set({
        value: String(originalLog.previousValue),
        notes: originalLog.previousNotes,
        updatedAt: new Date(),
      })
      .where(eq(dailyReports.id, dailyReportId));

    await recalcAssignmentTotals(originalLog.assignmentId);
  }

  await db
    .delete(dailyReportAuditLogs)
    .where(eq(dailyReportAuditLogs.dailyReportId, dailyReportId));

  return { restoredValue };
}

/**
 * Hitung ulang actualTotal + achievementPercentage (completion rate).
 *
 * Opsi A: COMPLETION RATE = (actual / monthlyTarget) * 100.
 * Kolom expectedTotal dan currentDailyTarget tetap dijaga akurat
 * untuk progress marker harian di UI.
 *
 * Ini pengganti trigger PostgreSQL `recalculate_assignment_totals`.
 */
export async function recalcAssignmentTotals(assignmentId: string): Promise<void> {
  const [a] = await db
    .select({
      id: kpiAssignments.id,
      kpiId: kpiAssignments.kpiId,
      kpiType: kpiAssignments.kpiType,
      monthlyTarget: kpiAssignments.monthlyTarget,
      actualTotal: kpiAssignments.actualTotal,
      year: kpiAssignments.year,
      month: kpiAssignments.month,
      workingDaysTotal: kpiAssignments.workingDaysTotal,
      workingDaysElapsed: kpiAssignments.workingDaysElapsed,
      kpiPeriod: kpis.period,
    })
    .from(kpiAssignments)
    .innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))
    .where(eq(kpiAssignments.id, assignmentId))
    .limit(1);

  if (!a) return;

  const isEvaluation =
    a.kpiType === "quality" || a.kpiType === "lead_tim" || a.kpiType === "hr";

  let total: number;

  if (isEvaluation) {
    const [ms] = await db
      .select({ actualTotal: monthlyScores.actualTotal })
      .from(monthlyScores)
      .where(
        and(
          eq(monthlyScores.assignmentId, assignmentId),
          eq(monthlyScores.year, a.year),
          eq(monthlyScores.month, a.month),
        ),
      )
      .limit(1);

    total = ms?.actualTotal != null ? Number(ms.actualTotal) : Number(a.actualTotal || 0);
  } else {
    const [agg] = await db
      .select({ total: sql<number>`coalesce(sum(${dailyReports.value}), 0)` })
      .from(dailyReports)
      .where(eq(dailyReports.assignmentId, assignmentId));

    total = Number(agg?.total ?? 0);
  }

  const monthlyTarget = Number(a.monthlyTarget);
  const isDaily = a.kpiPeriod === "daily";
  const wdTotal = a.workingDaysTotal || 1;

  let expectedTotal: number;
  let wdElapsed: number;
  let wdRemaining: number;

  if (isDaily) {
    // KPI harian: target berlaku penuh untuk tugas itu sendiri
    expectedTotal = monthlyTarget;
    wdElapsed = a.workingDaysTotal || 1;
    wdRemaining = 0;
  } else {
    wdElapsed = elapsedWorkingDays(a.year, a.month, a.workingDaysElapsed);
    expectedTotal = wdElapsed > 0 ? (monthlyTarget / wdTotal) * wdElapsed : 0;
    wdRemaining = Math.max(wdTotal - wdElapsed, 0);
  }

  // Completion Rate (aktual / target bulanan penuh)
  const completionPct = monthlyTarget > 0 ? (total / monthlyTarget) * 100 : 0;
  const currentDailyTarget = isDaily ? monthlyTarget : (wdTotal > 0 ? monthlyTarget / wdTotal : 0);

  await db
    .update(kpiAssignments)
    .set({
      actualTotal: String(total),
      expectedTotal: String(expectedTotal),
      currentDailyTarget: String(currentDailyTarget),
      workingDaysElapsed: wdElapsed,
      workingDaysRemaining: wdRemaining,
      achievementPercentage: completionPct.toFixed(2),
      performanceCategory: getPerformanceCategory(completionPct) as never,
      updatedAt: new Date(),
    })
    .where(eq(kpiAssignments.id, assignmentId));

  if (isEvaluation) {
    await db
      .update(monthlyScores)
      .set({
        monthlyTarget: String(monthlyTarget),
        achievementPercentage: completionPct.toFixed(2),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(monthlyScores.assignmentId, assignmentId),
          eq(monthlyScores.year, a.year),
          eq(monthlyScores.month, a.month),
        ),
      );
  }
}

// ─────────────────────────────────────────────────────────────
// KPI SETTINGS (bobot skor per user)
// ─────────────────────────────────────────────────────────────

/** Bobot default kalau user belum punya setelan (sama dengan DEFAULT_KPI_WEIGHTS). */
export const DEFAULT_WEIGHTS = {
  performance: 70,
  personality: 30,
  result: 50,
  activity: 30,
  quality: 20,
  leadTim: 50,
  hr: 50,
};

export type KpiSettingsShape = typeof DEFAULT_WEIGHTS;

export async function getUserWeights(userId: string): Promise<KpiSettingsShape> {
  const [row] = await db
    .select()
    .from(kpiSettings)
    .where(eq(kpiSettings.userId, userId))
    .limit(1);

  if (!row) return DEFAULT_WEIGHTS;

  return {
    performance: row.performanceWeight ?? DEFAULT_WEIGHTS.performance,
    personality: row.personalityWeight ?? DEFAULT_WEIGHTS.personality,
    result: row.resultWeight,
    activity: row.activityWeight,
    quality: row.qualityWeight,
    leadTim: row.leadTimWeight,
    hr: row.hrWeight,
  };
}

/** Semua bobot — untuk dashboard HR/Head/Executive. */
export async function getAllWeights(): Promise<
  Record<string, KpiSettingsShape>
> {
  const rows = await db.select().from(kpiSettings);
  const out: Record<string, KpiSettingsShape> = {};
  for (const r of rows) {
    out[r.userId] = {
      performance: r.performanceWeight ?? DEFAULT_WEIGHTS.performance,
      personality: r.personalityWeight ?? DEFAULT_WEIGHTS.personality,
      result: r.resultWeight,
      activity: r.activityWeight,
      quality: r.qualityWeight,
      leadTim: r.leadTimWeight,
      hr: r.hrWeight,
    };
  }
  return out;
}

/** Simpan bobot user. */
export async function setUserWeights(
  userId: string,
  weights: Partial<KpiSettingsShape>,
  actorId: string,
): Promise<KpiSettingsShape> {
  const patch = {
    ...(weights.performance !== undefined
      ? { performanceWeight: weights.performance }
      : {}),
    ...(weights.personality !== undefined
      ? { personalityWeight: weights.personality }
      : {}),
    ...(weights.result !== undefined ? { resultWeight: weights.result } : {}),
    ...(weights.activity !== undefined
      ? { activityWeight: weights.activity }
      : {}),
    ...(weights.quality !== undefined
      ? { qualityWeight: weights.quality }
      : {}),
    ...(weights.leadTim !== undefined
      ? { leadTimWeight: weights.leadTim }
      : {}),
    ...(weights.hr !== undefined ? { hrWeight: weights.hr } : {}),
  };

  await db
    .insert(kpiSettings)
    .values({
      userId,
      performanceWeight: weights.performance ?? DEFAULT_WEIGHTS.performance,
      personalityWeight: weights.personality ?? DEFAULT_WEIGHTS.personality,
      resultWeight: weights.result ?? DEFAULT_WEIGHTS.result,
      activityWeight: weights.activity ?? DEFAULT_WEIGHTS.activity,
      qualityWeight: weights.quality ?? DEFAULT_WEIGHTS.quality,
      leadTimWeight: weights.leadTim ?? DEFAULT_WEIGHTS.leadTim,
      hrWeight: weights.hr ?? DEFAULT_WEIGHTS.hr,
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: kpiSettings.userId,
      set: { ...patch, updatedBy: actorId, updatedAt: new Date() },
    });

  return getUserWeights(userId);
}

/**
 * Terapkan bobot yang sama ke seluruh staf aktif.
 *
 * formerly ini di-loop di browser dengan upsert per user, jadi
 * hanya afectan staf yang kebetulan termuat di tab aktif. Sekarang
 * satu operasi server untuk semua staf aktif.
 *
 * Returns jumlah user yang diperbarui.
 */
export async function applyWeightsToActiveStaff(
  weights: KpiSettingsShape,
  actorId: string,
): Promise<number> {
  const active = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.absensiStatus, "active"));

  if (active.length === 0) return 0;

  const now = new Date();
  const values = active.map((u) => ({
    userId: u.id,
    performanceWeight: weights.performance ?? DEFAULT_WEIGHTS.performance,
    personalityWeight: weights.personality ?? DEFAULT_WEIGHTS.personality,
    resultWeight: weights.result,
    activityWeight: weights.activity,
    qualityWeight: weights.quality,
    leadTimWeight: weights.leadTim,
    hrWeight: weights.hr,
    updatedBy: actorId,
    updatedAt: now,
  }));

  await db
    .insert(kpiSettings)
    .values(values)
    .onConflictDoUpdate({
      target: kpiSettings.userId,
      set: {
        performanceWeight: weights.performance ?? DEFAULT_WEIGHTS.performance,
        personalityWeight: weights.personality ?? DEFAULT_WEIGHTS.personality,
        resultWeight: weights.result,
        activityWeight: weights.activity,
        qualityWeight: weights.quality,
        leadTimWeight: weights.leadTim,
        hrWeight: weights.hr,
        updatedBy: actorId,
        updatedAt: now,
      },
    });

  return active.length;
}