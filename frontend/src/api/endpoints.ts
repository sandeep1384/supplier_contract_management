/**
 * One function per REST endpoint (Solution Design, "API design – REST endpoints").
 * Grouped by resource; components use these through the React Query hooks in features/.
 */

import { request } from "./client";
import type {
  AdvanceResult,
  Alert,
  AuditEntry,
  AuditFilters,
  Clock,
  Contract,
  ContractCreate,
  ContractFilters,
  ContractListItem,
  ContractUpdate,
  DashboardSummary,
  Decision,
  DecisionIn,
  DelegationIn,
  ImportIssue,
  ImportResult,
  Me,
  OutboxMessage,
  Page,
  RunResult,
  Supplier,
  Task,
  TaskStatus,
  TokenOut,
  User,
} from "./types";

export const authApi = {
  login: (email: string) => request<TokenOut>("/auth/login", { method: "POST", body: { email } }),
  me: () => request<Me>("/auth/me"),
};

export const contractsApi = {
  list: (filters: ContractFilters = {}, signal?: AbortSignal) =>
    request<Page<ContractListItem>>("/contracts", { query: { ...filters }, signal }),
  get: (id: number) => request<Contract>(`/contracts/${id}`),
  create: (body: ContractCreate) => request<Contract>("/contracts", { method: "POST", body }),
  update: (id: number, body: ContractUpdate) => request<Contract>(`/contracts/${id}`, { method: "PUT", body }),
  alerts: (id: number) => request<Alert[]>(`/contracts/${id}/alerts`),
  decision: (id: number) => request<Decision>(`/contracts/${id}/decision`),
  decide: (id: number, body: DecisionIn) =>
    request<Decision>(`/contracts/${id}/decision`, { method: "POST", body }),
  audit: (id: number, page = 1, size = 50) =>
    request<Page<AuditEntry>>(`/contracts/${id}/audit`, { query: { page, size } }),
};

export const workspaceApi = {
  dashboard: () => request<DashboardSummary>("/dashboard/summary"),
  tasks: (status: TaskStatus = "open") => request<Task[]>("/tasks", { query: { status } }),
  setDelegation: (body: DelegationIn) => request<Me>("/users/me/delegation", { method: "PUT", body }),
  users: () => request<User[]>("/users"),
  suppliers: (q?: string, limit = 20) => request<Supplier[]>("/suppliers", { query: { q, limit } }),
  outbox: (params: { contract_id?: number; page?: number; size?: number } = {}) =>
    request<Page<OutboxMessage>>("/outbox", { query: params }),
};

export const adminApi = {
  clock: () => request<Clock>("/admin/clock"),
  advance: (days: number) => request<AdvanceResult>("/admin/clock/advance", { method: "POST", body: { days } }),
  runRenewals: () => request<RunResult>("/admin/renewals/run", { method: "POST" }),
  audit: (filters: AuditFilters = {}) => request<Page<AuditEntry>>("/audit", { query: { ...filters } }),
  importCsv: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>("/imports", { method: "POST", form });
  },
  importIssues: (batchId: string) => request<ImportIssue[]>(`/imports/${batchId}/issues`),
  dismissIssue: (batchId: string, issueId: number) =>
    request<void>(`/imports/${batchId}/issues/${issueId}`, { method: "DELETE" }),
};
