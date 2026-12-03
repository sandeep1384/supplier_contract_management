/**
 * Every React Query cache key in one place, so invalidation after a mutation is explicit
 * and a new screen cannot accidentally share or miss a key.
 */

import type { AuditFilters, ContractFilters, TaskStatus } from "./types";

export const queryKeys = {
  me: ["me"] as const,
  clock: ["clock"] as const,
  dashboard: ["dashboard"] as const,
  users: ["users"] as const,
  suppliers: (q: string) => ["suppliers", q] as const,

  contracts: {
    all: ["contracts"] as const,
    list: (filters: ContractFilters) => ["contracts", "list", filters] as const,
    detail: (id: number) => ["contracts", "detail", id] as const,
    audit: (id: number, page: number) => ["contracts", "audit", id, page] as const,
  },

  tasks: (status: TaskStatus) => ["tasks", status] as const,
  outbox: (params: { contract_id?: number; page?: number }) => ["outbox", params] as const,
  audit: (filters: AuditFilters) => ["audit", filters] as const,
  importIssues: (batchId: string) => ["imports", batchId] as const,
};
