"use client";

import { useDepartmentsWithId } from "@/hooks/useDivisions";
import { useAllUsers } from "@/hooks/useUsers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { COMPANY_LABELS, getKpiRole, type CompanyCode } from "@/types";

export default function ExecutiveDivisionsPage() {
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
  const headByDeptId: Record<string, string> = {};
  users.forEach((u) => {
    if (u.absensiStatus !== "active") return;
    if (u.departmentId) {
      usersByDeptId[u.departmentId] = (usersByDeptId[u.departmentId] ?? 0) + 1;
      if (getKpiRole(u) === "head" && !headByDeptId[u.departmentId]) {
        headByDeptId[u.departmentId] = u.name;
      }
    }
    if (getKpiRole(u) === "head" && Array.isArray(u.managedDepartments)) {
      u.managedDepartments.forEach((deptId) => {
        if (!headByDeptId[deptId]) headByDeptId[deptId] = u.name;
      });
    }
  });

  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold">Departemen &amp; Perusahaan</h2>
      {(["Nova", "TNT", "Hype"] as CompanyCode[]).map((comp) => {
        const list = departments.filter((d) => d.company === comp);
        if (list.length === 0) return null;
        return (
          <div key={comp} className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {COMPANY_LABELS[comp]} ({list.length})
            </h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((dept) => (
                <Card key={dept.id}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold">{dept.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1 text-sm">
                    <p className="text-muted-foreground">
                      Head: {headByDeptId[dept.id] ?? "—"}
                    </p>
                    <p className="text-muted-foreground">
                      Anggota: {usersByDeptId[dept.id] ?? 0}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
