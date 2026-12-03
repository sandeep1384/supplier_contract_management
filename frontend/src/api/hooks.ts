/** Shared, cross-feature queries: directory lookups and the business clock. */

import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DEFAULT_DIVISIONS } from "@/lib/domain";
import { adminApi, workspaceApi } from "./endpoints";
import { queryKeys } from "./queryKeys";

export function useUsers() {
  return useQuery({ queryKey: queryKeys.users, queryFn: workspaceApi.users, staleTime: 10 * 60_000 });
}

/** People who can own a contract (owners and managers). */
export function useOwnerOptions() {
  const users = useUsers();
  const owners = useMemo(
    () => (users.data ?? []).filter((u) => u.role === "owner" || u.role === "manager"),
    [users.data],
  );
  return { ...users, owners };
}

/** Pilot divisions plus any division found on a user, sorted. */
export function useDivisions(): string[] {
  const users = useUsers();
  return useMemo(() => {
    const set = new Set(DEFAULT_DIVISIONS);
    for (const u of users.data ?? []) if (u.division && u.role !== "procurement") set.add(u.division);
    return [...set].sort();
  }, [users.data]);
}

export function useSuppliers(q: string) {
  return useQuery({
    queryKey: queryKeys.suppliers(q),
    queryFn: () => workspaceApi.suppliers(q || undefined),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

export function useClock() {
  return useQuery({ queryKey: queryKeys.clock, queryFn: adminApi.clock, staleTime: 60_000 });
}

/** Today's simulated business date, or undefined while loading. */
export function useBusinessDate(): string | undefined {
  return useClock().data?.business_date;
}
