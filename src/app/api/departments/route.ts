import { withAuth, requireUser, requireKpiRole } from "@/server/dal/guards";
import {
  listDepartments,
  listDepartmentNames,
  createDepartment,
  updateDepartment,
  deleteDepartment,
} from "@/server/dal/departments";
import type { CompanyCode } from "@/types";

export const dynamic = "force-dynamic";

const VALID_COMPANIES: CompanyCode[] = ["Nova", "TNT", "Hype"];

function parseCompany(raw: unknown): CompanyCode | undefined {
  if (typeof raw !== "string") return undefined;
  return VALID_COMPANIES.includes(raw as CompanyCode)
    ? (raw as CompanyCode)
    : undefined;
}

/** GET /api/departments */
export async function GET(request: Request) {
  return withAuth(async () => {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope");
    const company = parseCompany(searchParams.get("company"));
    const includeArchived = searchParams.get("includeArchived") === "1";

    if (scope === "managed") {
      const profile = await requireKpiRole("head", "hr", "executive");

      const isSuperRole = ["hr", "executive", "developer"].includes(
        profile.kpiRole,
      );
      const managed = Array.isArray(profile.managedDepartments)
        ? profile.managedDepartments
        : [];

      return {
        departments: await listDepartments(isSuperRole ? null : managed, {
          company,
          includeArchived,
        }),
      };
    }

    await requireUser();
    const namesOnly = searchParams.get("names") === "1";
    return {
      departments: namesOnly
        ? undefined
        : await listDepartments(null, { company, includeArchived }),
      names: namesOnly ? await listDepartmentNames() : undefined,
    };
  });
}

/** POST /api/departments — buat divisi baru. HR/Executive only. */
export async function POST(request: Request) {
  return withAuth(async () => {
    await requireKpiRole("hr", "executive");
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const company = parseCompany(body.company) ?? "Nova";

    if (!name) {
      return Response.json(
        { ok: false, error: "Nama divisi wajib diisi." },
        { status: 400 },
      );
    }
    return { department: await createDepartment(name, company) };
  });
}

/** PATCH /api/departments — ubah nama, perusahaan, atau status arsip. HR/Executive only. */
export async function PATCH(request: Request) {
  return withAuth(async () => {
    await requireKpiRole("hr", "executive");
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    const name = typeof body.name === "string" ? body.name.trim() : undefined;
    const company = parseCompany(body.company);
    const isActive =
      typeof body.isActive === "boolean" ? body.isActive : undefined;

    if (!id || (name === undefined && company === undefined && isActive === undefined)) {
      return Response.json(
        { ok: false, error: "Parameter 'id' dan minimal satu field perubahan wajib diisi." },
        { status: 400 },
      );
    }
    if (name !== undefined && !name) {
      return Response.json(
        { ok: false, error: "Nama divisi tidak boleh kosong." },
        { status: 400 },
      );
    }

    return {
      department: await updateDepartment(id, { name, company, isActive }),
    };
  });
}

/** DELETE /api/departments — hapus atau arsipkan divisi. HR/Executive only. */
export async function DELETE(request: Request) {
  return withAuth(async () => {
    await requireKpiRole("hr", "executive");
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return Response.json(
        { ok: false, error: "Parameter 'id' wajib diisi." },
        { status: 400 },
      );
    }
    const res = await deleteDepartment(id);
    return { deleted: id, archived: res.archived };
  });
}
