/**
 * NovaCore HR Management System — Drizzle Schema
 *
 * Sumber: supabase/schema.sql + absensi-schema.sql + payroll-schema.sql
 *        + supabase/migrations/*.sql
 *
 * CATATAN PENTING SOAL AUTENTIKASI:
 * Schema ini TIDAK memakai `auth.users` Supabase. Autentikasi ditangani
 * Auth.js v5, tabelnya ada di bawah (`users`, `accounts`, `sessions`,
 * `verificationTokens`). `users.id` = Auth.js user id (text UUID).
 *
 * ATURAN KERAS:
 * - File ini hanya boleh di-import dari `src/db/` dan `src/server/`.
 * - DILARANG di-import dari `src/app/` atau `src/components/`.
 *   Browser TIDAK BOLEH menyentuh database. Semua lewat DAL.
 */

import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  numeric,
  boolean,
  date,
  time,
  jsonb,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ═══════════════════════════════════════════════════════════════
// ENUMS
// ═══════════════════════════════════════════════════════════════

/** Sistem KPI: hierarki developer > executive > hr > head > tim */
export const kpiRoleEnum = pgEnum("kpi_role", [
  "tim",
  "head",
  "hr",
  "executive",
  "developer",
]);

/** Sistem absensi: sumbu INDEPENDEN dari kpi_role (lihat catatan Phase 0) */
export const absensiRoleEnum = pgEnum("absensi_role", ["staff", "admin"]);

export const absensiStatusEnum = pgEnum("absensi_status", [
  "active",
  "pending",
  "rejected",
  "resigned",
  "deleted",
]);

export const kpiTypeEnum = pgEnum("kpi_type", [
  "result",
  "activity",
  "quality",
  "lead_tim",
  "hr",
]);

export const kpiUnitEnum = pgEnum("kpi_unit", [
  "number",
  "currency",
  "percentage",
]);

export const kpiPeriodEnum = pgEnum("kpi_period", [
  "daily",
  "weekly",
  "monthly",
]);

export const assignmentStatusEnum = pgEnum("assignment_status", [
  "active",
  "hold",
  "cancelled",
  "completed",
]);

export const performanceCategoryEnum = pgEnum("performance_category", [
  "excellent",
  "good",
  "warning",
  "critical",
]);

export const attendanceStatusEnum = pgEnum("attendance_status", [
  "on_time",
  "late",
  "very_late",
  "auto_checkout",
]);

export const attendanceTypeEnum = pgEnum("attendance_type", ["WFO", "WFA"]);

export const lateReasonStatusEnum = pgEnum("late_reason_status", [
  "pending",
  "accepted",
  "rejected",
]);

/**
 * Tipe cuti.
 *
 * "urgent" (cuti mendesak) DITERIMA tapi tidak ditawarkan di form.
 * Fiturnya pernah ada lalu dihapus kebijakan HR. Enum tetap memuatnya
 * supaya 1 pengajuan historis di Supabase yang memakainya tetap bisa
 * dimuat -- kalau enum-nya sempit, satu baris itu membuat seluruh
 * migrasi gagal.
 *
 * Aplikasi yang masih jalan di Supabase juga tidak punya "urgent" di
 * form-nya, jadi bentuk form kita sama persis.
 */
export const leaveTypeEnum = pgEnum("leave_type", [
  "leave",
  "sick",
  "wfa",
  "urgent",
]);

/**
 * Status cuti.
 *
 * "approved_executive" = sudah disetujui eksekutif, menunggu HR final.
 * WAJIB ada untuk alur persetujuan 2 tahap (Executive -> HR).
 * Tanpa nilai ini, permintaan yang disetujui tahap 1 tidak punya
 * tempat untuk berhenti dan pengajuan akan langsung lompat ke final --
 * persetujuan 2 tahap berubah jadi 1 tahap tanpa error.
 */
export const leaveStatusEnum = pgEnum("leave_status", [
  "pending",
  "approved_executive",
  "approved",
  "rejected",
  "cancelled",
]);

export const payrollStatusEnum = pgEnum("payroll_status", ["draft", "published"]);

export const companyEnum = pgEnum("company", ["TNT", "Hype", "Nova"]);

export const letterTypeCategoryEnum = pgEnum("letter_type_category", [
  "PKL",
  "SP.KMKP",
  "SK.PCK",
]);

// ═══════════════════════════════════════════════════════════════
// AUTH.JS v5 TABLES
// Di-generate otomatis oleh Auth.js. JANGAN ubah struktur kolomnya.
// ═══════════════════════════════════════════════════════════════

export const users = pgTable("users", {
  // Sama dengan Auth.js user id
  // CATATAN: kolom Auth.js WAJIB tipe `text`, bukan `varchar`,
  // supaya cocok dengan DefaultPostgresUsersTable.
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true }),
  name: text("name").notNull(),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),

  // ── Profil ──────────────────────────────────────────────────
  kpiRole: kpiRoleEnum("kpi_role").notNull().default("tim"),
  absensiRole: absensiRoleEnum("absensi_role").notNull().default("staff"),
  absensiStatus: absensiStatusEnum("absensi_status").notNull().default("pending"),
  departmentId: uuid("department_id").references(() => departments.id, {
    onDelete: "set null",
  }),
  company: companyEnum("company").notNull().default("Nova"),
  position: text("position"),
  photoUrl: text("photo_url"),
  managedDepartments: jsonb("managed_departments").$type<string[]>().default([]),

  // ── Absensi ─────────────────────────────────────────────────
  leaveQuota: integer("leave_quota").notNull().default(12),
  sickQuota: integer("sick_quota").notNull().default(14),
  isHidden: boolean("is_hidden").notNull().default(false),

  // ── Profil HR (dipakai halaman /absensi/profile) ───────────
  nik: varchar("nik", { length: 32 }),
  birthPlace: text("birth_place"),
  birthDate: date("birth_date"),
  gender: varchar("gender", { length: 16 }),
  religion: varchar("religion", { length: 32 }),
  maritalStatus: varchar("marital_status", { length: 32 }),
  address: text("address"),
  city: varchar("city", { length: 100 }),
  district: varchar("district", { length: 100 }),
  village: varchar("village", { length: 100 }),
  province: varchar("province", { length: 100 }),
  postalCode: varchar("postal_code", { length: 10 }),
  phone: varchar("phone", { length: 32 }),
  emergencyName: text("emergency_name"),
  emergencyPhone: varchar("emergency_phone", { length: 32 }),
  emergencyRelation: varchar("emergency_relation", { length: 50 }),
  npwp: varchar("npwp", { length: 32 }),

  // ── Data ketenagakerjaan (dipakai halaman /absensi/admin/staff) ────
  joinDate: date("join_date"),
  employmentStatus: varchar("employment_status", { length: 32 }),
  contractEndDate: date("contract_end_date"),
  bankName: varchar("bank_name", { length: 100 }),
  bankAccountNumber: varchar("bank_account_number", { length: 64 }),
  bankAccountName: varchar("bank_account_name", { length: 255 }),

  // Kolom dari Supabase yang belum ada di skema kita. Migrasi 0014.
  // Tipe, DEFAULT, dan NULLABILITY diambil apa adanya dari
  // information_schema Supabase.
  //
  // Sebagian besar tidak dipakai UI sekarang, tapi datanya ada di
  // produksi: 66 user, saldo urgent total 39. Kalau kolomnya tidak
  // ada, data itu hilang diam-diam saat migrasi.

  /** Nomor KTP. */
  addressKtp: text("address_ktp"),
  /** Nama divisi versi teks (duplikat dari departmentId). */
  department: text("department"),
  emergencyContact: text("emergency_contact"),
  /** Nomor WhatsApp (terpisah dari `phone`). */
  phoneWa: text("phone_wa"),
  /** Status kepegawaian versi teks. Default Supabase: 'active'. */
  status: text("status").default("active"),
  /** Tempat, tanggal lahir (gabungan). */
  ttl: text("ttl"),
  /**
   * Sisa jatah cuti mendesak.
   *
   * Tidak dipakai alur mana pun sekarang, tapi angkanya nyata: total
   * 66 kuota, terpakai 39.
   */
  urgentBalance: integer("urgent_balance").notNull().default(0),
  /** Jatah cuti mendesak per user. Default Supabase: 1. */
  urgentQuota: integer("urgent_quota").notNull().default(1),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refreshToken: text("refresh_token"),
    accessToken: text("access_token"),
    expiresAt: integer("expires_at"),
    tokenType: text("token_type"),
    scope: text("scope"),
    idToken: text("id_token"),
    sessionState: text("session_state"),
  },
);
// CATATAN: composite unique (provider, provider_account_id) dibuat lewat
// SQL di drizzle/0004_auth_constraints.sql — Auth.js mensyaratkan tabelnya
// tanpa index callback demi kompatibilitas tipe adapter.

export const sessions = pgTable(
  "sessions",
  {
    sessionToken: text("session_token").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
);
// Index sessions_user_idx dibuat di drizzle/0004_auth_constraints.sql

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
);
// Composite PK (identifier, token) dibuat di drizzle/0004_auth_constraints.sql

// ═══════════════════════════════════════════════════════════════
// ORGANISASI
// ═══════════════════════════════════════════════════════════════

export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    company: companyEnum("company").notNull().default("Nova"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    uniqueCompanyName: uniqueIndex("departments_company_name_unique").on(
      t.company,
      t.name,
    ),
  }),
);

// ═══════════════════════════════════════════════════════════════
// MODUL KPI
// ═══════════════════════════════════════════════════════════════

export const kpis = pgTable(
  "kpis",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    description: text("description"),
    type: kpiTypeEnum("type").notNull().default("result"),
    unit: kpiUnitEnum("unit").notNull().default("number"),
    period: kpiPeriodEnum("period").notNull().default("monthly"),

    /**
     * INVARIAN KRITIS:
     * kpis.monthlyTarget = TOTAL target untuk KPI ini (jumlah semua assignee)
     * kpi_assignments.monthlyTarget = target PER ORANG
     * Jangan pernah konversi keduanya.
     */
    monthlyTarget: numeric("monthly_target", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),

    year: integer("year").notNull(),
    month: integer("month").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("draft"),
    /**
     * Brand / sub-divisi (TNT, Iswhite, Syb, Msglow, Nairaisday, Umum).
     *
     * Ditambahkan di migrasi 0011. Halaman /dashboard/executive/quality
     * sudah membaca dan merender kolom ini sejak lama, tapi kolomnya tidak
     * pernah ada di schema Drizzle — jadi label brand tidak pernah muncul.
     */
    brand: varchar("brand", { length: 64 }),
    /**
     * Kolom warisan dari Supabase. Migrasi 0014.
     *
     * WARISAN: CHECK constraint Supabase membatasi nilainya ke
     * 'quantity' atau 'quality', dan semua 2018 baris bernilai
     * 'quantity'. Tidak dipakai kode mana pun.
     */
    category: varchar("category", { length: 32 }).notNull().default("quantity"),
    /** Nama divisi versi teks (duplikat dari departmentId). */
    department: text("department"),
    createdBy: varchar("created_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    departmentId: uuid("department_id").references(() => departments.id, {
      onDelete: "set null",
    }),

    // Soft delete: null = aktif
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    hideActual: boolean("hide_actual").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    periodIdx: index("kpis_period_idx").on(t.year, t.month),
    deptIdx: index("kpis_dept_idx").on(t.departmentId),
    deletedIdx: index("kpis_deleted_idx").on(t.deletedAt),
  }),
);

export const kpiAssignments = pgTable(
  "kpi_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kpiId: uuid("kpi_id")
      .notNull()
      .references(() => kpis.id, { onDelete: "cascade" }),
    /** Denormalisasi dari KPI —/history tidak berubah */
    kpiType: kpiTypeEnum("kpi_type").notNull(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    departmentId: uuid("department_id").references(() => departments.id, {
      onDelete: "set null",
    }),

    /** Target PER ORANG */
    monthlyTarget: numeric("monthly_target", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),

    // numeric(20,6), bukan numeric(15,2). Diperlebar di 0017.
    // Data sebenarnya mencapai 2290286108 -- 10 digit sebelum titik
    // dengan 4 desimal -- jadi numeric(15,2) membulatkan, dan
    // numeric(15,6) gagal karena hanya muat 9 digit sebelum titik.
    // Angkanya diukur dari data, bukan dikira-kira.
    actualTotal: numeric("actual_total", { precision: 20, scale: 6 })
      .notNull()
      .default("0"),

    /**
     * ⚠️ INI PACE RATE, BUKAN COMPLETION RATE!
     * = (actual_total / expectedTotal) * 100
     * expectedTotal = monthlyTarget / workingDaysTotal * workingDaysElapsed
     *
     * UI harus menampilkan COMPLETION = actual_total / monthly_target * 100
     * (dihitung client-side), bukan kolom ini.
     *
     * Precision 15, bukan 7. Karena expectedTotal bisa 0 (workingDaysElapsed
     * tidak pernah diisi, lihat AGENTS.md §3.6), pace rate meledak. Di data
     * nyata ada 3 baris sebesar 891707.64% -- numeric(7,2) hanya muat sampai
     * 99999.99. Mempersempit lagi akan memotong angka itu saat casting, dan
     * pemotongan diam-diam adalah kehilangan data.
     */
    achievementPercentage: numeric("achievement_percentage", {
      precision: 15,
      scale: 2,
    })
      .notNull()
      .default("0"),

    expectedTotal: numeric("expected_total", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    currentDailyTarget: numeric("current_daily_target", {
      precision: 15,
      scale: 2,
    })
      .notNull()
      .default("0"),

    workingDaysTotal: integer("working_days_total").notNull().default(0),
    workingDaysElapsed: integer("working_days_elapsed").notNull().default(0),
    workingDaysRemaining: integer("working_days_remaining").notNull().default(0),
    activeDays: integer("active_days").notNull().default(0),

    status: assignmentStatusEnum("status").notNull().default("active"),
    performanceCategory: performanceCategoryEnum("performance_category")
      .notNull()
      .default("warning"),

    qualityNotes: text("quality_notes"),
    /** Catatan umum penugasan. Warisan Supabase, belum dipakai UI. */
    notes: text("notes"),
    /** Bobot per penugasan. Warisan Supabase, default 0. */
    weight: numeric("weight", { precision: 7, scale: 2 }).notNull().default("0"),

    year: integer("year").notNull(),
    month: integer("month").notNull(),

    heldAt: timestamp("held_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),

    assignedBy: varchar("assigned_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    /** Mencegah assignment duplikat untuk KPI+user+periode yang sama */
    uniquePeriod: uniqueIndex("kpi_assignments_unique").on(
      t.userId,
      t.kpiId,
      t.year,
      t.month,
    ),
    userPeriodIdx: index("kpi_assignments_user_period_idx").on(
      t.userId,
      t.year,
      t.month,
    ),
    deptPeriodIdx: index("kpi_assignments_dept_period_idx").on(
      t.departmentId,
      t.year,
      t.month,
    ),
  }),
);

export const dailyReports = pgTable(
  "daily_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => kpiAssignments.id, { onDelete: "cascade" }),
    kpiId: uuid("kpi_id")
      .notNull()
      .references(() => kpis.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    // numeric(20,6), bukan numeric(15,2). Diperlebar di 0017.
    // Nilai seperti 0.9167 dan 2.875 -- hasil rata-rata yang
    // disengaja -- ikut terpotong jadi 0.92 dan 2.88 saat migrasi.
    value: numeric("value", { precision: 20, scale: 6 }).notNull().default("0"),
    notes: text("notes"),
    isHolidayRollover: boolean("is_holiday_rollover").notNull().default(false),
    originalDate: date("original_date"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    /** Cegah double input per assignment per tanggal */
    uniquePerDay: uniqueIndex("daily_reports_unique").on(t.assignmentId, t.date),
    userDateIdx: index("daily_reports_user_date_idx").on(t.userId, t.date),
  }),
);

export const dailyReportAuditLogs = pgTable(
  "daily_report_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dailyReportId: uuid("daily_report_id")
      .notNull()
      .references(() => dailyReports.id, { onDelete: "cascade" }),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => kpiAssignments.id, { onDelete: "cascade" }),
    actorId: varchar("actor_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorName: varchar("actor_name", { length: 255 }).notNull(),
    actorRole: varchar("actor_role", { length: 50 }).notNull(),
    previousValue: numeric("previous_value", { precision: 20, scale: 6 }).notNull(),
    newValue: numeric("new_value", { precision: 20, scale: 6 }).notNull(),
    previousNotes: text("previous_notes"),
    newNotes: text("new_notes"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    reportIdx: index("daily_report_audit_logs_report_idx").on(t.dailyReportId),
    assignmentIdx: index("daily_report_audit_logs_assignment_idx").on(t.assignmentId),
    createdIdx: index("daily_report_audit_logs_created_idx").on(t.createdAt),
  }),
);

export const monthlyScores = pgTable(
  "monthly_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => kpiAssignments.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    actualTotal: numeric("actual_total", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    monthlyTarget: numeric("monthly_target", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    /** Untuk KPI quality: completion rate (bukan pace) */
    achievementPercentage: numeric("achievement_percentage", {
      precision: 7,
      scale: 2,
    })
      .notNull()
      .default("0"),
    notes: text("notes"),
    /**
     * Catatan evaluasi. Warisan Supabase. Migrasi 0014.
     *
     * BEDA dari kpi_assignments.quality_notes: yang itu sudah dipakai,
     * yang ini tidak. Keduanya dipertahankan supaya tidak ada yang
     * hilang.
     */
    qualityNotes: text("quality_notes"),
    inputtedBy: varchar("inputted_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    uniquePeriod: uniqueIndex("monthly_scores_unique").on(
      t.assignmentId,
      t.year,
      t.month,
    ),
  }),
);

/**
 * Bobot skor per user.
 *
 * Lima kolom ini HARUS sama persis dengan yang dipakai
 * calcWeightedScore() di src/lib/utils.ts:
 *   result, activity, quality  -> 70% bobot performa
 *   leadTim, hr                -> 30% bobot kepribadian
 */
export const kpiSettings = pgTable("kpi_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /**
   * Kolom warisan dari Supabase. Migrasi 0014.
   *
   * Di Supabase `id` adalah primary key-nya; di sini primary key tetap
   * `user_id` supaya kode yang sudah ada tidak berubah, jadi `id`
   * hanya perlu UNIQUE.
   *
   * PENTING: DEFAULT harus ikut. Versi pertama migrasi menambah kolom
   * tanpa DEFAULT lalu hanya mengisi baris yang sudah ada -- hasilnya
   * setiap INSERT baru gagal dengan "null value in column id", yang
   * muncul sebagai 500 di /api/kpi-settings, jauh dari penyebabnya.
   */
  id: uuid("id").notNull().defaultRandom(),
  /**
   * Bobot "quantity". WARISAN: semua 46 baris bernilai 60, diisi oleh
   * trigger `create_default_kpi_settings` yang tidak pernah dipakai.
   *
   * Tidak ikut dihitung calcWeightedScore(). Lima bobot yang dipakai
   * adalah result/activity/quality/leadTim/hr.
   *
   * Tipe integer, bukan numeric: di Supabase kolomnya numeric, tapi
   * nilai satu-satunya 60. Skema ditulis integer supaya cocok dengan
   * database.
   */
  quantityWeight: integer("quantity_weight").notNull().default(60),
  performanceWeight: integer("performance_weight").notNull().default(70),
  personalityWeight: integer("personality_weight").notNull().default(30),
  resultWeight: integer("result_weight").notNull().default(50),
  activityWeight: integer("activity_weight").notNull().default(30),
  qualityWeight: integer("quality_weight").notNull().default(20),
  leadTimWeight: integer("lead_tim_weight").notNull().default(50),
  hrWeight: integer("hr_weight").notNull().default(50),
  updatedBy: text("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const kpiHistories = pgTable(
  "kpi_histories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id").references(
      () => kpiAssignments.id,
      { onDelete: "cascade" },
    ),
    userId: varchar("user_id", { length: 255 }).references(() => users.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 64 }).notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    triggeredBy: varchar("triggered_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    assignmentIdx: index("kpi_histories_assignment_idx").on(t.assignmentId),
  }),
);

/**
 * Laporan bug / usulan fitur dari menu "Lapor Bug / Fitur".
 *
 * CATATAN: `assignmentId` nullable dan TIDAK dipakai aplikasi mana pun.
 * Schema lama memodelkan tabel ini sebagai "catatan untuk satu assignment
 * KPI" dengan `assignment_id NOT NULL`, padahal pemanggil sebenarnya
 * (FeedbackModal) tidak pernah mengisinya — jadi setiap insert gagal.
 * Diperbaiki di migrasi 0012; kolomnya sengaja dibiarkan ada supaya tidak
 * ada baris lama yang hilang.
 */
export const feedbacks = pgTable(
  "feedbacks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Tidak dipakai — lihat catatan di atas tabel ini. */
    assignmentId: uuid("assignment_id").references(() => kpiAssignments.id, {
      onDelete: "cascade",
    }),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Nama & divisi & role saat laporan dibuat — sengaja didenormalisasi. */
    userName: text("user_name").notNull().default(""),
    department: text("department"),
    role: varchar("role", { length: 32 }),
    type: varchar("type", { length: 16 }).notNull().default("other"),
    message: text("message").notNull(),
    status: varchar("status", { length: 32 }).notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    assignmentIdx: index("feedbacks_assignment_idx").on(t.assignmentId),
    createdIdx: index("feedbacks_created_at_idx").on(t.createdAt),
  }),
);

// ═══════════════════════════════════════════════════════════════
// MODUL ABSENSI
// ═══════════════════════════════════════════════════════════════

export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    checkIn: time("check_in"),
    checkOut: time("check_out"),
    status: attendanceStatusEnum("status").notNull().default("on_time"),
    type: attendanceTypeEnum("type").notNull().default("WFO"),
    locationIn: jsonb("location_in").$type<{
      lat: number;
      lng: number;
      accuracy?: number;
      capturedAt?: string;
      locationName?: string;
    }>(),
    locationStatus: text("location_status"),
    /** Disimpan sebagai MENIT KETERLAMBATAN, bukan nominal rupiah */
    lateFine: integer("late_fine").notNull().default(0),
    lateReason: text("late_reason").notNull().default(""),
    lateReasonStatus: lateReasonStatusEnum("late_reason_status"),
    radiusPenalty: integer("radius_penalty").notNull().default(0),
    earlyCheckout: boolean("early_checkout").notNull().default(false),
    earlyReason: text("early_reason").notNull().default(""),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    /** Cegah absen ganda per hari */
    uniquePerDay: uniqueIndex("attendance_unique").on(t.userId, t.date),
    dateIdx: index("attendance_date_idx").on(t.date),
  }),
);

export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: leaveTypeEnum("type").notNull(),
    dates: text("dates").array().notNull().default(sql`'{}'::text[]`),
    reason: text("reason").notNull().default(""),
    status: leaveStatusEnum("status").notNull().default("pending"),
    processedBy: text("processed_by"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    deductedSick: integer("deducted_sick").notNull().default(0),
    deductedLeave: integer("deducted_leave").notNull().default(0),
    /** Potongan dari kuota cuti mendesak. */
    deductedUrgent: integer("deducted_urgent").notNull().default(0),

    // Persetujuan 2 tahap: Executive lalu HR. Migrasi 0014.
    // Mengikuti supabase/migrations/20260925_leave_requests_two_layer_approval.sql
    // di aplikasi lama.
    //
    // CATATAN TIPE: di Supabase kolom *_approved_by bertipe uuid, tapi
    // users.id di skema kita bertipe TEXT. Foreign key tidak bisa
    // menyambung uuid ke text, jadi kolomnya varchar.
    //
    // CATATAN NAMA: kolom *_by menyimpan UUID user, kolom *_by_name
    // menyimpan NAMA. Riwayat di UI menampilkan NAMA, jadi keduanya
    // wajib ada. Satu tanpa yang lain menghasilkan baris kosong di
    // riwayat, bukan error.

    executiveStatus: varchar("executive_status", { length: 32 }).default("pending"),
    executiveApprovedBy: varchar("executive_approved_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    executiveApprovedByName: text("executive_approved_by_name"),
    executiveApprovedAt: timestamp("executive_approved_at", { withTimezone: true }),
    executiveNotes: text("executive_notes"),

    hrStatus: varchar("hr_status", { length: 32 }).default("pending"),
    hrApprovedBy: varchar("hr_approved_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    hrApprovedByName: text("hr_approved_by_name"),
    hrApprovedAt: timestamp("hr_approved_at", { withTimezone: true }),
    hrNotes: text("hr_notes"),

    rejectionStage: varchar("rejection_stage", { length: 32 }),
    rejectionReason: text("rejection_reason"),
    rejectedBy: text("rejected_by"),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    cancellationRequested: boolean("cancellation_requested")
      .notNull()
      .default(false),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userStatusIdx: index("leave_requests_user_status_idx").on(
      t.userId,
      t.status,
    ),
  }),
);

export const holidays = pgTable("holidays", {
  id: uuid("id").primaryKey().defaultRandom(),
  date: date("date").notNull().unique(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const absensiSettings = pgTable("absensi_settings", {
  id: integer("id").primaryKey().default(1),
  workStart: varchar("work_start", { length: 8 }).notNull().default("08:00"),
  workEnd: varchar("work_end", { length: 8 }).notNull().default("18:00"),
  maxLate: varchar("max_late", { length: 8 }).notNull().default("08:15"),
  maxTimeSick: varchar("max_time_sick", { length: 8 }).notNull().default("12:00"),
  maxTimeLeave: varchar("max_time_leave", { length: 8 }).notNull().default("23:59"),
  maxTimeWfa: varchar("max_time_wfa", { length: 8 }).notNull().default("12:00"),
  officeLat: numeric("office_lat", { precision: 12, scale: 8 })
    .notNull()
    .default("-6.241586"),
  officeLng: numeric("office_lng", { precision: 12, scale: 8 })
    .notNull()
    .default("106.628055"),
  officeRadius: integer("office_radius").notNull().default(100),
  lastSyncDate: date("last_sync_date"),
  /**
   * Jatah cuti mendesak default per user. Migrasi 0014.
   * Tidak ada reset otomatis di kode mana pun; nilainya NULL di
   * produksi, sama seperti di Supabase.
   */
  defaultUrgentQuota: integer("default_urgent_quota").notNull().default(1),
  lastUrgentResetMonth: text("last_urgent_reset_month"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const absensiLogs = pgTable(
  "absensi_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**actor = auth.uid() — bukan input dari client (anti-palsu audit log) */
    actor: varchar("actor", { length: 255 }).notNull().default("SYSTEM"),
    action: varchar("action", { length: 64 }).notNull(),
    targetUserId: varchar("target_user_id", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    details: text("details"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    createdIdx: index("absensi_logs_created_idx").on(t.createdAt),
  }),
);

export const officeLocations = pgTable("office_locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  lat: numeric("lat", { precision: 12, scale: 8 }).notNull(),
  lng: numeric("lng", { precision: 12, scale: 8 }).notNull(),
  radius: integer("radius").notNull().default(100),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const departmentLocations = pgTable(
  "department_locations",
  {
    departmentId: uuid("department_id")
      .notNull()
      .references(() => departments.id, { onDelete: "cascade" }),
    officeLocationId: uuid("office_location_id")
      .notNull()
      .references(() => officeLocations.id, { onDelete: "cascade" }),
    /** Warisan Supabase (default now()). Migrasi 0014. */
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (t) => ({
    pk: uniqueIndex("department_locations_pk").on(
      t.departmentId,
      t.officeLocationId,
    ),
  }),
);

// ═══════════════════════════════════════════════════════════════
// MODUL LEMBUR
// ═══════════════════════════════════════════════════════════════

export const overtimeRequests = pgTable(
  "overtime_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    // ── Tahap 1: Pengajuan ────────────────────────────────────
    requestDate: date("request_date").notNull(),
    overtimeDate: date("overtime_date").notNull(),
    requestedStartTime: time("requested_start_time").notNull(),
    requestedEndTime: time("requested_end_time").notNull(),
    requestedDurationMinutes: integer("requested_duration_minutes")
      .notNull()
      .default(0),
    tasks: jsonb("tasks").$type<Array<{ name: string; detail?: string }>>(),
    staffNotes: text("staff_notes"),

    // ── Tahap 2: Persetujuan jadwal ───────────────────────────
    status: varchar("status", { length: 32 }).notNull().default("pending"),
    approvedStartTime: time("approved_start_time"),
    approvedEndTime: time("approved_end_time"),
    approvedDurationMinutes: integer("approved_duration_minutes"),
    approvedBy: varchar("approved_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    approvalDate: timestamp("approval_date", { withTimezone: true }),
    approvalNotes: text("approval_notes"),
    rejectionReason: text("rejection_reason"),

    // ── Tahap 3: Laporan hasil kerja ──────────────────────────
    actualStartTime: time("actual_start_time"),
    actualEndTime: time("actual_end_time"),
    actualDurationMinutes: integer("actual_duration_minutes"),
    reportSubmittedAt: timestamp("report_submitted_at", { withTimezone: true }),
    taskReports: jsonb("task_reports").$type<
      Array<{ name: string; detail?: string }>
    >(),
    staffReportNotes: text("staff_report_notes"),
    /** URL foto bukti — nanti pindah ke Cloudflare R2 */
    proofImages: text("proof_images").array().default(sql`'{}'::text[]`),

    // ── Tahap 4: Finalisasi & hitung gaji ─────────────────────
    finalDurationMinutes: integer("final_duration_minutes"),
    finalizedBy: varchar("finalized_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    finalizedDate: date("finalized_date"),
    finalNotes: text("final_notes"),

    isHoliday: boolean("is_holiday").notNull().default(false),
    dayType: varchar("day_type", { length: 16 }).notNull().default("weekday"),
    hourlyBaseRate: numeric("hourly_base_rate", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    totalOvertimePay: numeric("total_overtime_pay", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),

    /**
     * Tarif dan hasil jam pertama vs jam berikutnya. Migrasi 0014.
     *
     * WARISAN dari aplikasi lama: tarif disimpan per transaksi.
     * Aplikasi kita menghitungnya di server (lihat
     * src/server/dal/overtime.ts) dan TIDAK membaca kolom ini -- itu
     * memang benar, karena tarif yang dikirim browser bisa dipalsukan
     * (AGENTS.md 3.14).
     *
     * Disimpan supaya riwayat lama tidak hilang.
     */
    firstHourRate: numeric("first_hour_rate", { precision: 15, scale: 2 }).default("0"),
    firstHourPay: numeric("first_hour_pay", { precision: 15, scale: 2 }).default("0"),
    subsequentHourRate: numeric("subsequent_hour_rate", {
      precision: 15,
      scale: 2,
    }).default("0"),
    subsequentHourPay: numeric("subsequent_hour_pay", {
      precision: 15,
      scale: 2,
    }).default("0"),
    calculationBreakdown: jsonb("calculation_breakdown").$type<{
      baseSalary?: number;
      hourlyBaseRate?: number;
      multiplier?: number;
      isOverride?: boolean;
      maxPayCap?: number | null;
      budgetSaved?: number;
      depnFormula?: string;
      depnakerFormula?: boolean;
      totalDurationMinutes?: number;
      /** Gaji sebelum plafon diterapkan — disimpan supaya bisa diaudit. */
      uncappedTotalPay?: number;
      isCapped?: boolean;
      /** Angka yang benar-benar dibayarkan. */
      totalOvertimePay?: number;
      /** Wajib diisi kalau `isOverride` true — supaya bisa ditelusuri. */
      overrideReason?: string | null;
    }>(),

    // ── Tahap 5: Jadwal & Realisasi Pencairan Payroll (Kebijakan >30 hari) ──
    payoutMonth: integer("payout_month"),
    payoutYear: integer("payout_year"),
    payoutStatus: varchar("payout_status", { length: 32 })
      .notNull()
      .default("pending_payout"),
    payoutScheduledAt: timestamp("payout_scheduled_at", { withTimezone: true }),
    payoutScheduledBy: varchar("payout_scheduled_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    userDateIdx: index("overtime_requests_user_date_idx").on(
      t.userId,
      t.overtimeDate,
    ),
    statusIdx: index("overtime_requests_status_idx").on(t.status),
    dateIdx: index("overtime_requests_date_idx").on(t.overtimeDate),
    payoutIdx: index("overtime_requests_payout_idx").on(
      t.payoutYear,
      t.payoutMonth,
      t.payoutStatus,
    ),
  }),
);

// ═══════════════════════════════════════════════════════════════
// MODUL PAYROLL
// ═══════════════════════════════════════════════════════════════

export const payrollStaffSettings = pgTable("payroll_staff_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: varchar("user_id", { length: 255 })
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  contractPosition: text("contract_position").notNull().default(""),
  company: companyEnum("company").notNull().default("Nova"),
  defaultBaseSalary: numeric("default_base_salary", { precision: 15, scale: 2 })
    .notNull()
    .default("0"),
  defaultMobilityAllowance: numeric("default_mobility_allowance", {
    precision: 15,
    scale: 2,
  })
    .notNull()
    .default("0"),
  notes: text("notes").default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const payrolls = pgTable(
  "payrolls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: varchar("user_id", { length: 255 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: integer("month").notNull(),
    year: integer("year").notNull(),

    baseSalary: numeric("base_salary", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    mobilityAllowance: numeric("mobility_allowance", {
      precision: 15,
      scale: 2,
    })
      .notNull()
      .default("0"),
    performanceBonus: numeric("performance_bonus", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    overtimePay: numeric("overtime_pay", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),

    deductions: numeric("deductions", { precision: 15, scale: 2 })
      .notNull()
      .default("0"),
    deductionsDetail: jsonb("deductions_detail").$type<
      Array<{ type: string; name: string; amount: number }>
    >(),
    additionsDetail: jsonb("additions_detail").$type<
      Array<{ type: string; name: string; amount: number }>
    >(),

    systemOvertimeMinutes: integer("system_overtime_minutes").notNull().default(0),
    payrollOvertimeMinutes: integer("payroll_overtime_minutes")
      .notNull()
      .default(0),
    overtimeRate: numeric("overtime_rate", { precision: 15, scale: 2 }),
    overtimeDetail: jsonb("overtime_detail").$type<
      Array<{
        overtimeId: string;
        date: string;
        dayType: string;
        minutes: number;
        amount: number;
      }>
    >(),
    overtimeNotes: text("overtime_notes"),

    /**
     * Berapa hari orang ini lembur pada periode ini.
     *
     * Dihitung dari `overtime_requests` yang sudah `finalized`. Kolom ini
     * sebelumnya ada di `types/index.ts` dan dihitung di halaman, tapi
     * tidak pernah dikirim dalam payload apa pun — jadi nilainya selalu
     * hilang begitu halaman dimuat ulang. Ditambahkan di migrasi 0013.
     */
    systemOvertimeDays: integer("system_overtime_days"),

    /** Catatan potongan. Dikirim `publishRow()`. Migrasi 0013. */
    deductionNotes: text("deduction_notes"),

    // Snapshot —agar slip gaji tidak berubah jika data karyawan berubah
    snapshotName: varchar("snapshot_name", { length: 255 }),
    snapshotPosition: text("snapshot_position"),
    snapshotCompany: companyEnum("snapshot_company"),

    notes: text("notes"),
    status: payrollStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    uniquePeriod: uniqueIndex("payrolls_unique").on(t.userId, t.month, t.year),
  }),
);

export const payrollDeductionTypes = pgTable("payroll_deduction_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const payrollAdditionTypes = pgTable("payroll_addition_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ═══════════════════════════════════════════════════════════════
// MODUL SURAT
// ═══════════════════════════════════════════════════════════════

export const letterTypes = pgTable("letter_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  code: text("code").notNull(),
  /** URL template DOCX di object storage (diisi di Fase 4d). */
  templateUrl: text("template_url"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const companyLetters = pgTable(
  "company_letters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    company: text("company").notNull(),
    letterTypeId: uuid("letter_type_id")
      .notNull()
      .references(() => letterTypes.id, { onDelete: "cascade" }),
    runningNumber: integer("running_number").notNull(),
    /**
     * Bulan dalam bentuk ROMAWI ("I".."XII"), karena nomor surat resmi
     * memakai format `001/ST/HR-TNT/X/2026`.
     */
    month: text("month").notNull(),
    year: integer("year").notNull(),
    fullNumber: text("full_number").notNull(),
    issuedTo: varchar("issued_to", { length: 255 }).references(() => users.id, {
      onDelete: "set null",
    }),
    fileUrl: text("file_url"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    /**
     * Urutan nomor adalah per (perusahaan, tipe surat, tahun) — BUKAN per
     * bulan. Indeks lama (company, year, month, running_number) salah:
     * dua tipe surat berbeda di bulan yang sama bisa sama-sama punya
     * running_number = 1 dan bentrok.
     */
    uniqueNumber: uniqueIndex("company_letters_number_unique").on(
      t.company,
      t.year,
      t.letterTypeId,
      t.runningNumber,
    ),
  }),
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Department = typeof departments.$inferSelect;
export type Kpi = typeof kpis.$inferSelect;
export type KpiAssignment = typeof kpiAssignments.$inferSelect;
export type Attendance = typeof attendance.$inferSelect;
export type LeaveRequest = typeof leaveRequests.$inferSelect;
export type OvertimeRequest = typeof overtimeRequests.$inferSelect;
export type Payroll = typeof payrolls.$inferSelect;

// ═══════════════════════════════════════════════════════════════
// CLIENTS & DOCUMENT CONTRACTS (PKS KLIEN MCN)
// ═══════════════════════════════════════════════════════════════

/** Master profil brand / klien perusahaan. */
export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    brandName: text("brand_name"),
    entityType: text("entity_type").default("PT").notNull(),
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
    bankName: text("bank_name"),
    bankAccountNo: text("bank_account_no"),
    bankAccountName: text("bank_account_name"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    nameIdx: index("clients_name_idx").on(t.name),
    brandIdx: index("clients_brand_idx").on(t.brandName),
  }),
);

/** Riwayat kontak dan penandatangan klien (bisa dipilih per perjanjian). */
export const clientContacts = pgTable(
  "client_contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    signeeName: text("signee_name").notNull(),
    signeePosition: text("signee_position").notNull(),
    signeeBasis: text("signee_basis").default("Direksi").notNull(),
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
    isPrimary: boolean("is_primary").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    clientContactIdx: index("client_contacts_client_id_idx").on(t.clientId),
  }),
);

/** Arsip kontrak digital PKS Klien MCN dengan snapshot utuh. */
export const clientContracts = pgTable(
  "client_contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    letterId: uuid("letter_id").references(() => companyLetters.id, {
      onDelete: "set null",
    }),
    contractType: text("contract_type").default("PKS_KLIEN_MCN").notNull(),
    contractNumber: text("contract_number").notNull(),
    company: text("company").notNull(),
    signDate: date("sign_date").notNull(),
    startDate: date("start_date"),
    endDate: date("end_date"),
    contractValue: numeric("contract_value", { precision: 15, scale: 2 }).notNull(),
    taxType: text("tax_type").default("pph_0_5").notNull(),
    taxAmount: numeric("tax_amount", { precision: 15, scale: 2 })
      .default("0")
      .notNull(),
    totalAmount: numeric("total_amount", { precision: 15, scale: 2 }).notNull(),
    programName: text("program_name")
      .default("Live Exclusive Creator MCN")
      .notNull(),
    platform: text("platform").default("TikTok Live").notNull(),
    creators: jsonb("creators"),
    totalSessions: integer("total_sessions").default(20).notNull(),
    sessionDuration: integer("session_duration").default(120).notNull(),
    bankDetails: jsonb("bank_details"),
    signeeName: text("signee_name").notNull(),
    signeePosition: text("signee_position").notNull(),
    clientAddress: text("client_address"),
    tntSigneeName: text("tnt_signee_name").default("RUBEN ARIANTO").notNull(),
    tntSigneePosition: text("tnt_signee_position")
      .default("DIREKTUR UTAMA")
      .notNull(),
    courtJurisdiction: text("court_jurisdiction")
      .default("Pengadilan Negeri Tangerang")
      .notNull(),
    documentPayload: jsonb("document_payload").notNull(),
    status: text("status").default("active").notNull(),
    notes: text("notes"),
    createdBy: varchar("created_by", { length: 255 }).references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => ({
    contractClientIdx: index("client_contracts_client_id_idx").on(t.clientId),
    contractNumIdx: index("client_contracts_num_idx").on(t.contractNumber),
  }),
);

export type Client = typeof clients.$inferSelect;
export type NewClient = typeof clients.$inferInsert;
export type ClientContact = typeof clientContacts.$inferSelect;
export type NewClientContact = typeof clientContacts.$inferInsert;
export type ClientContract = typeof clientContracts.$inferSelect;
export type NewClientContract = typeof clientContracts.$inferInsert;
export type KpiRole = (typeof kpiRoleEnum.enumValues)[number];
export type AbsensiRole = (typeof absensiRoleEnum.enumValues)[number];
