import "server-only";
import { db } from "@/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { departments, kpiAssignments, users } from "@/db/schema";
import type { CompanyCode, DepartmentItem } from "@/types";

/**
 * Divisi/departemen per perusahaan (NovaCore Holding, TNT, HYPE).
 * Read: semua user login boleh (dipakai filter di mana-mana).
 * Write: hanya HR/Executive (dicek di Route Handler).
 */
export async function listDepartments(
  ids: string[] | null = null,
  options?: { company?: CompanyCode; includeArchived?: boolean },
): Promise<DepartmentItem[]> {
  const conds = [];
  if (ids) {
    if (ids.length === 0) return [];
    conds.push(inArray(departments.id, ids));
  }
  if (options?.company) {
    conds.push(eq(departments.company, options.company));
  }
  // Jika bukan explicit ids dan tidak minta arsip, tampilkan hanya yang aktif.
  if (!ids && !options?.includeArchived) {
    conds.push(eq(departments.isActive, true));
  }

  const rows = await db
    .select({
      id: departments.id,
      name: departments.name,
      company: departments.company,
      isActive: departments.isActive,
    })
    .from(departments)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(asc(departments.company), asc(departments.name));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    company: r.company as CompanyCode,
    isActive: r.isActive,
  }));
}

export async function listDepartmentNames(): Promise<string[]> {
  const rows = await listDepartments();
  return [...new Set(rows.map((r) => r.name))];
}

export async function createDepartment(
  name: string,
  company: CompanyCode = "Nova",
): Promise<DepartmentItem> {
  const [row] = await db
    .insert(departments)
    .values({ name, company, isActive: true })
    .returning({
      id: departments.id,
      name: departments.name,
      company: departments.company,
      isActive: departments.isActive,
    });
  return {
    id: row.id,
    name: row.name,
    company: row.company as CompanyCode,
    isActive: row.isActive,
  };
}

export async function updateDepartment(
  id: string,
  patch: string | { name?: string; company?: CompanyCode; isActive?: boolean },
): Promise<DepartmentItem | undefined> {
  const data = typeof patch === "string" ? { name: patch } : patch;
  const setObj: Record<string, unknown> = {};
  if (data.name !== undefined) setObj.name = data.name;
  if (data.company !== undefined) setObj.company = data.company;
  if (data.isActive !== undefined) setObj.isActive = data.isActive;

  const [row] = await db
    .update(departments)
    .set(setObj)
    .where(eq(departments.id, id))
    .returning({
      id: departments.id,
      name: departments.name,
      company: departments.company,
      isActive: departments.isActive,
    });

  if (row && data.company !== undefined) {
    // Sinkronkan company user yang berada di divisi ini
    await db
      .update(users)
      .set({ company: data.company, updatedAt: new Date() })
      .where(eq(users.departmentId, id));
  }

  return row
    ? {
        id: row.id,
        name: row.name,
        company: row.company as CompanyCode,
        isActive: row.isActive,
      }
    : undefined;
}

/**
 * Hapus divisi. Jika masih dipakai di history KPI atau user,
 * arsipkan (is_active = false) agar history masa lalu tidak putus.
 */
export async function deleteDepartment(
  id: string,
): Promise<{ archived: boolean }> {
  const [[kpiRef], [userRef]] = await Promise.all([
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(kpiAssignments)
      .where(eq(kpiAssignments.departmentId, id)),
    db
      .select({ cnt: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.departmentId, id)),
  ]);

  if ((kpiRef?.cnt ?? 0) > 0 || (userRef?.cnt ?? 0) > 0) {
    await db
      .update(departments)
      .set({ isActive: false })
      .where(eq(departments.id, id));
    return { archived: true };
  }

  await db.delete(departments).where(eq(departments.id, id));
  return { archived: false };
}
