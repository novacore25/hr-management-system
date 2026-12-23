"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { usePolling } from "@/lib/use-polling";
import {
  COMPANY_SHORT_LABELS,
  type CompanyCode,
  type DepartmentItem,
} from "@/types";

export function formatDepartmentLabel(
  name: string,
  company?: CompanyCode | null,
): string {
  if (!company) return name;
  return `${COMPANY_SHORT_LABELS[company] ?? company} · ${name}`;
}

/**
 * Daftar nama divisi unik.
 * Data dari server (src/server/dal/departments.ts).
 */
export function useDepartments() {
  const [departments, setDepartments] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    try {
      const res = await apiFetch<{ names: string[] }>("/api/departments?names=1");
      setDepartments(res.names ?? []);
      setError(null);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Gagal memuat daftar divisi.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  usePolling(refetch, 60_000);

  return { departments, isLoading, error };
}

/** Daftar divisi lengkap dengan id & company — untuk form, filter, dan grouping. */
export function useDepartmentsWithId(options?: {
  company?: CompanyCode;
  includeArchived?: boolean;
}) {
  const [items, setItems] = useState<DepartmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const company = options?.company;
  const includeArchived = options?.includeArchived;

  const refetch = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (company) qs.set("company", company);
      if (includeArchived) qs.set("includeArchived", "1");
      const query = qs.toString() ? `?${qs.toString()}` : "";
      const res = await apiFetch<{ departments: DepartmentItem[] }>(
        `/api/departments${query}`,
      );
      setItems(res.departments ?? []);
    } catch {
      setItems([]);
    } finally {
      setIsLoading(false);
    }
  }, [company, includeArchived]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  usePolling(refetch, 60_000);

  return { departments: items, isLoading, refetch };
}
