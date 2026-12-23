"use client";

import { useDepartmentsWithId } from "@/hooks/useDivisions";
import { useAllUsers } from "@/hooks/useUsers";
import { COMPANY_LABELS, type CompanyCode } from "@/types";

export default function HrDivisionsPage() {
  const { departments, isLoading } = useDepartmentsWithId();
  const { users } = useAllUsers();

  if (isLoading) {
    return (
      <div className="flex h-40 items-center justify-center">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const usersByDeptId: Record<string, number> = {};
  users.forEach((u) => {
    if (u.absensiStatus === "active" && u.departmentId) {
      usersByDeptId[u.departmentId] = (usersByDeptId[u.departmentId] ?? 0) + 1;
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold">Departemen &amp; Perusahaan</h2>
        <p className="text-sm text-muted-foreground">
          {departments.length} departemen aktif · Dikelola melalui Pengaturan Absensi
        </p>
      </div>

      {(["Nova", "TNT", "Hype"] as CompanyCode[]).map((comp) => {
        const list = departments.filter((d) => d.company === comp);
        if (list.length === 0) return null;
        return (
          <div key={comp} className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {COMPANY_LABELS[comp]} ({list.length})
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((dept) => (
                <div
                  key={dept.id}
                  className="rounded-xl border border-border bg-card px-4 py-3"
                >
                  <p className="text-sm font-semibold">{dept.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {usersByDeptId[dept.id] ?? 0} anggota aktif
                  </p>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
