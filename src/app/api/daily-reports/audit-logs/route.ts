import {
  withAuth,
  requireKpiRole,
  ValidationError,
} from "@/server/dal/guards";
import { deleteDailyReportAuditLogs } from "@/server/dal/assignments";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/daily-reports/audit-logs
 *
 * Request body atau query params:
 *   dailyReportId: string
 *   revertValue?: boolean (apakah nilai laporan dikembalikan ke angka awal sebelum diedit)
 *
 * Otorisasi: Khusus Executive & Developer.
 */
export async function DELETE(request: Request) {
  return withAuth(async () => {
    await requireKpiRole("executive", "developer");

    let dailyReportId: string | null = null;
    let revertValue = false;

    const url = new URL(request.url);
    if (url.searchParams.has("dailyReportId")) {
      dailyReportId = url.searchParams.get("dailyReportId");
    }
    if (url.searchParams.has("revertValue")) {
      revertValue = url.searchParams.get("revertValue") === "true";
    }

    if (!dailyReportId && request.headers.get("content-type")?.includes("application/json")) {
      const body = (await request.json().catch(() => ({}))) as {
        dailyReportId?: string;
        revertValue?: boolean;
      };
      if (body.dailyReportId) dailyReportId = String(body.dailyReportId);
      if (body.revertValue !== undefined) revertValue = Boolean(body.revertValue);
    }

    if (!dailyReportId) {
      throw new ValidationError("Parameter 'dailyReportId' wajib diisi.");
    }

    const result = await deleteDailyReportAuditLogs(dailyReportId, revertValue);

    return {
      ok: true,
      restoredValue: result.restoredValue,
    };
  });
}
