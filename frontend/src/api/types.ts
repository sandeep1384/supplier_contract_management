/**
 * Types that mirror the FastAPI Pydantic schemas (backend/app/schemas).
 * Dates are ISO "YYYY-MM-DD" strings, timestamps are ISO date-times, money is a decimal string.
 */

export type ISODate = string;
export type ISODateTime = string;

export type Role = "procurement" | "owner" | "manager" | "leadership";
export type Tier = "standard" | "high";
export type ContractStatus = "active" | "closed";
export type DecisionType = "renew" | "renegotiate" | "exit";
export type TaskStatus = "open" | "done";
export type Severity = "low" | "medium" | "high" | "critical";
export type RenewalStatus =
  | "upcoming"
  | "decision_due"
  | "escalated"
  | "notice_missed"
  | "expired_undecided"
  | "decided"
  | "closed";

export const RENEWAL_WINDOWS = [30, 60, 90, 180] as const;
export type RenewalWindow = (typeof RENEWAL_WINDOWS)[number];

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface UserRef {
  id: number;
  name: string;
  email: string;
}

export interface PersonRef {
  id: number;
  name: string;
}

export interface User extends UserRef {
  role: Role;
  division: string | null;
}

export interface Me extends User {
  out_of_office: boolean;
  manager: UserRef | null;
  delegate: UserRef | null;
}

export interface TokenOut {
  access_token: string;
  token_type: "bearer";
  user: Me;
}

export interface Supplier {
  id: number;
  erp_supplier_id: string;
  name: string;
}

export interface Decision {
  id: number;
  contract_id: number;
  term_end_date: ISODate;
  decision: DecisionType;
  reason: string;
  decided_by: PersonRef & { on_behalf_of: PersonRef | null };
  decided_at: ISODateTime;
  next_step: string;
}

export interface RenewalInfo {
  status: RenewalStatus;
  severity: Severity;
  next_deadline: ISODate;
  days_to_next_deadline: number;
  escalation_date: ISODate;
  decision: Decision | null;
}

export type AlertState = "planned" | "sent" | "skipped";

export interface Alert {
  kind: string;
  milestone_date: ISODate;
  status: AlertState;
  sent_on: ISODate | null;
  recipients: string[];
}

export interface Contract {
  id: number;
  contract_ref: string;
  title: string;
  division: string;
  start_date: ISODate;
  end_date: ISODate;
  notice_days: number;
  notice_deadline: ISODate;
  auto_renew: boolean;
  value: string;
  tier: Tier;
  review_lead_days: number | null;
  confidential: boolean;
  status: ContractStatus;
  created_at: ISODateTime;
  supplier: Supplier;
  owner: UserRef;
  renewal: RenewalInfo;
  permissions: { can_edit: boolean; can_decide: boolean };
  alerts: Alert[];
}

export interface ContractListItem {
  id: number;
  contract_ref: string;
  title: string;
  supplier_name: string;
  owner_name: string;
  division: string;
  end_date: ISODate;
  notice_deadline: ISODate;
  auto_renew: boolean;
  tier: Tier;
  renewal_status: RenewalStatus;
  severity: Severity;
  days_to_next_deadline: number;
}

export interface ContractCreate {
  contract_ref: string;
  title: string;
  erp_supplier_id: string;
  division: string;
  owner_id: number;
  start_date: ISODate;
  end_date: ISODate;
  notice_days: number;
  auto_renew: boolean;
  value: string;
  tier: Tier;
  review_lead_days: number | null;
  confidential: boolean;
}

export type ContractUpdate = Partial<Omit<ContractCreate, "contract_ref">> & {
  status?: ContractStatus;
};

export interface ContractFilters {
  window?: RenewalWindow;
  division?: string;
  status?: RenewalStatus;
  owner_id?: number;
  q?: string;
  page?: number;
  size?: number;
}

export interface DecisionIn {
  decision: DecisionType;
  reason: string;
}

export interface Task {
  id: number;
  contract: {
    id: number;
    contract_ref: string;
    title: string;
    end_date: ISODate;
    notice_deadline: ISODate;
  };
  assignee: PersonRef;
  due_date: ISODate;
  status: TaskStatus;
  term_end_date: ISODate;
  escalated_on: ISODate | null;
  escalated_to: PersonRef | null;
  closed_on: ISODate | null;
  overdue: boolean;
  relation: "owner" | "delegate" | "escalation";
}

export interface DashboardSummary {
  business_date: ISODate;
  notice_due_30: number;
  upcoming: number;
  decision_due: number;
  escalated: number;
  notice_missed: number;
  expired_undecided: number;
  decided: number;
  due_in_days: Record<string, number>;
}

export interface OutboxMessage {
  id: number;
  contract_id: number | null;
  to_email: string;
  subject: string;
  body: string;
  sent_on: ISODate;
}

export interface AuditEntry {
  id: number;
  logged_at: ISODateTime;
  business_date: ISODate;
  actor_id: number | null;
  actor_name: string | null;
  action: string;
  contract_id: number | null;
  details: Record<string, unknown>;
}

export interface AuditFilters {
  action?: string;
  from?: ISODate;
  to?: ISODate;
  page?: number;
  size?: number;
}

export interface ImportIssue {
  id: number;
  batch_id: string;
  row_no: number;
  raw_row: Record<string, string>;
  problems: string[];
  created_at: ISODateTime;
}

export interface ImportResult {
  batch_id: string;
  rows: number;
  created: number;
  flagged: number;
  issues: ImportIssue[];
}

export interface Clock {
  business_date: ISODate;
  demo_mode: boolean;
}

export interface AdvanceResult {
  business_date: ISODate;
  days_run: number;
  alerts_sent: number;
}

export interface RunResult {
  business_date: ISODate;
  contracts_checked: number;
  alerts_sent: number;
  escalations: number;
}

export interface DelegationIn {
  out_of_office: boolean;
  delegate_id: number | null;
}
