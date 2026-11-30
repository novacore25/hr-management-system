import { readFileSync, existsSync } from "node:fs";
import { formatDateTimeDisplay } from "../src/lib/utils";

console.log("=== VERIFIKASI FITUR EDIT KPI EXECUTIVE & AUDIT LOG HISTORY ===");
let pass = 0;
let fail = 0;

function assert(name: string, ok: boolean, detail = "") {
  if (ok) {
    console.log(`  PASS  ${name}`);
    pass++;
  } else {
    console.error(`  FAIL  ${name} — ${detail}`);
    fail++;
  }
}

// 1. File Migrasi SQL 0026
console.log("\n1. File Migrasi SQL 0026");
assert(
  "File drizzle/0026_daily_report_audit_logs.sql harus ada",
  existsSync("drizzle/0026_daily_report_audit_logs.sql"),
);

const migrationSql = readFileSync("drizzle/0026_daily_report_audit_logs.sql", "utf8");
assert(
  "Migration membuat tabel daily_report_audit_logs",
  migrationSql.includes('CREATE TABLE IF NOT EXISTS "daily_report_audit_logs"'),
);
assert(
  "Migration memiliki kolom foreign key daily_report_id & assignment_id & actor_id",
  migrationSql.includes('"daily_report_id" uuid NOT NULL REFERENCES "daily_reports"("id")') &&
    migrationSql.includes('"assignment_id" uuid NOT NULL REFERENCES "kpi_assignments"("id")') &&
    migrationSql.includes('"actor_id" varchar(255) NOT NULL REFERENCES "users"("id")'),
);
assert(
  "Migration memiliki kolom previous_value, new_value, reason",
  migrationSql.includes('"previous_value" numeric(20, 6) NOT NULL') &&
    migrationSql.includes('"new_value" numeric(20, 6) NOT NULL') &&
    migrationSql.includes('"reason" text'),
);

// 2. Skema Drizzle & Types
console.log("\n2. Skema Drizzle & Types");
const schemaTs = readFileSync("src/db/schema.ts", "utf8");
assert(
  "src/db/schema.ts mengekspor dailyReportAuditLogs",
  schemaTs.includes("export const dailyReportAuditLogs = pgTable("),
);

const typesTs = readFileSync("src/types/index.ts", "utf8");
assert(
  "src/types/index.ts mengekspor DailyReportAuditLog",
  typesTs.includes("export interface DailyReportAuditLog {"),
);
assert(
  "DailyReport memiliki field opsional auditLogs",
  typesTs.includes("auditLogs?: DailyReportAuditLog[];"),
);

// 3. Helper utils formatDateTimeDisplay
console.log("\n3. Helper formatDateTimeDisplay");
const dtTest = formatDateTimeDisplay("2026-11-30T18:45:00.000Z");
assert(
  "formatDateTimeDisplay memformat tanggal & waktu ke bahasa Indonesia",
  typeof dtTest === "string" && dtTest.length > 5 && dtTest !== "-",
  `hasil: ${dtTest}`,
);

// 4. DAL assignments.ts & API daily-reports
console.log("\n4. Backend DAL & API Route");
const dalTs = readFileSync("src/server/dal/assignments.ts", "utf8");
assert(
  "DAL assignments.ts mengimpor dailyReportAuditLogs",
  dalTs.includes("dailyReportAuditLogs,"),
);
assert(
  "DAL assignments.ts memiliki fungsi toAuditLog",
  dalTs.includes("function toAuditLog("),
);
assert(
  "DAL assignments.ts menyertakan auditLogs di listReportsInRange",
  dalTs.includes("dailyReportAuditLogs.dailyReportId, reportIds"),
);
assert(
  "updateDailyReport mencatat actor & reason ke dailyReportAuditLogs",
  dalTs.includes("await db.insert(dailyReportAuditLogs).values({") &&
    dalTs.includes("reason: actor.reason ?? null"),
);

const apiRouteTs = readFileSync("src/app/api/daily-reports/route.ts", "utf8");
assert(
  "PATCH /api/daily-reports menerima reason dan meneruskan actor ke updateDailyReport",
  apiRouteTs.includes("const { id, value, notes, reason } = await request.json();") &&
    apiRouteTs.includes("role: profile.kpiRole,"),
);

// 5. Antarmuka DailyActivityFeed.tsx
console.log("\n5. Antarmuka UI DailyActivityFeed.tsx");
const feedTs = readFileSync("src/components/kpi/DailyActivityFeed.tsx", "utf8");
assert(
  "DailyActivityFeed memeriksa peran isExecutive",
  feedTs.includes("const isExecutive = userRole === \"executive\" || userRole === \"developer\";"),
);
assert(
  "Tombol Edit hanya muncul jika isExecutive",
  feedTs.includes("{isExecutive && (") && feedTs.includes("<span>Edit</span>"),
);
assert(
  "Terdapat tombol dropdown Riwayat Update dengan ikon History",
  feedTs.includes("Riwayat Update ({r.auditLogs!.length})") &&
    feedTs.includes("<History"),
);
assert(
  "Modal Koreksi Laporan KPI untuk Executive tersedia dengan validasi alasan",
  feedTs.includes("Koreksi Laporan KPI (Executive)") &&
    feedTs.includes("Alasan Perubahan / Koreksi") &&
    feedTs.includes("Nilai Aktual Baru"),
);

// 6. Antarmuka DailyReportsViewer.tsx (Overview KPI)
console.log("\n6. Antarmuka UI DailyReportsViewer.tsx (Overview KPI)");
const viewerTs = readFileSync("src/components/kpi/DailyReportsViewer.tsx", "utf8");
assert(
  "DailyReportsViewer memeriksa peran isExecutive",
  viewerTs.includes("const isExecutive = userRole === \"executive\" || userRole === \"developer\";"),
);
assert(
  "DailyReportsViewer memiliki tombol Edit ikon Pencil untuk Executive",
  viewerTs.includes("{isExecutive && (") && viewerTs.includes("<Pencil className=\"h-3 w-3\" />"),
);
assert(
  "DailyReportsViewer TIDAK menampilkan dropdown riwayat (riwayat terpusat di Activity)",
  !viewerTs.includes("Riwayat Update (") && !viewerTs.includes("<History"),
);
assert(
  "DailyReportsViewer memiliki Modal Koreksi Laporan KPI dengan validasi alasan",
  viewerTs.includes("Koreksi Laporan KPI (Executive)") &&
    viewerTs.includes("Alasan Perubahan / Koreksi"),
);

// 7. Fitur Hapus Riwayat & Rollback ke Normal
console.log("\n7. Fitur Hapus Riwayat & Rollback ke Normal");
assert(
  "DAL assignments.ts memiliki fungsi deleteDailyReportAuditLogs",
  dalTs.includes("export async function deleteDailyReportAuditLogs("),
);
assert(
  "deleteDailyReportAuditLogs mendukung revertToOriginal dan recalcAssignmentTotals",
  dalTs.includes("if (revertToOriginal && logs.length > 0)") &&
    dalTs.includes("await recalcAssignmentTotals(originalLog.assignmentId)"),
);

assert(
  "Route Handler DELETE /api/daily-reports/audit-logs tersedia",
  existsSync("src/app/api/daily-reports/audit-logs/route.ts"),
);
const auditRouteTs = readFileSync("src/app/api/daily-reports/audit-logs/route.ts", "utf8");
assert(
  "DELETE audit-logs dijaga ketat requireKpiRole('executive', 'developer')",
  auditRouteTs.includes("await requireKpiRole(\"executive\", \"developer\");"),
);

assert(
  "DailyActivityFeed.tsx menyediakan tombol Hapus Riwayat / Balikkan ke Normal",
  feedTs.includes("Hapus Riwayat / Balikkan ke Normal") &&
    feedTs.includes("handleOpenDeleteHistory"),
);
assert(
  "Modal Hapus Riwayat menyediakan opsi checkbox kembalikan nilai ke angka semula",
  feedTs.includes("Kembalikan nilai laporan ke angka semula") &&
    feedTs.includes("revertToOriginal"),
);

console.log(`\n=== HASIL: ${pass} pass, ${fail} fail ===`);
if (fail > 0) process.exit(1);
