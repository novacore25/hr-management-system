-- Migration 0026: Tambah tabel daily_report_audit_logs untuk mencatat riwayat edit/koreksi laporan harian KPI
-- Menjamin setiap perubahan nilai aktual atau catatan oleh Executive/Admin terdokumentasi lengkap (actor, previous value, new value, reason).

CREATE TABLE IF NOT EXISTS "daily_report_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "daily_report_id" uuid NOT NULL REFERENCES "daily_reports"("id") ON DELETE CASCADE,
  "assignment_id" uuid NOT NULL REFERENCES "kpi_assignments"("id") ON DELETE CASCADE,
  "actor_id" varchar(255) NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "actor_name" varchar(255) NOT NULL,
  "actor_role" varchar(50) NOT NULL,
  "previous_value" numeric(20, 6) NOT NULL,
  "new_value" numeric(20, 6) NOT NULL,
  "previous_notes" text,
  "new_notes" text,
  "reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "daily_report_audit_logs_report_idx" ON "daily_report_audit_logs" ("daily_report_id");
CREATE INDEX IF NOT EXISTS "daily_report_audit_logs_assignment_idx" ON "daily_report_audit_logs" ("assignment_id");
CREATE INDEX IF NOT EXISTS "daily_report_audit_logs_created_idx" ON "daily_report_audit_logs" ("created_at");

COMMENT ON TABLE "daily_report_audit_logs" IS 'Audit log riwayat koreksi/update nilai laporan harian KPI oleh Executive/Admin.';
