/** Synthetic API payloads shaped exactly like the FastAPI responses. */

import type { Contract, ContractListItem, DashboardSummary, Me, Page, Task, User } from "@/api/types";

export const API = "http://api.test/api/v1";

export const priya: Me = {
  id: 1,
  name: "Priya Shah",
  email: "priya.shah@northstar.example",
  role: "procurement",
  division: "Procurement",
  out_of_office: false,
  manager: null,
  delegate: null,
};

export const ravi: Me = {
  id: 9,
  name: "Ravi Menon",
  email: "ravi.menon@northstar.example",
  role: "owner",
  division: "IT",
  out_of_office: false,
  manager: { id: 4, name: "Grace Liu", email: "grace.liu@northstar.example" },
  delegate: { id: 10, name: "Sara Kim", email: "sara.kim@northstar.example" },
};

export const helen: Me = {
  id: 3,
  name: "Helen Carter",
  email: "helen.carter@northstar.example",
  role: "leadership",
  division: null,
  out_of_office: false,
  manager: null,
  delegate: null,
};

const sara: User = { id: 10, name: "Sara Kim", email: "sara.kim@northstar.example", role: "owner", division: "IT" };

export const users: User[] = [priya, helen, ravi, sara].map(
  ({ id, name, email, role, division }): User => ({ id, name, email, role, division }),
);

export const contract: Contract = {
  id: 1,
  contract_ref: "NS-IT-0001",
  title: "IT Support Services",
  division: "IT",
  start_date: "2023-11-01",
  end_date: "2026-10-31",
  notice_days: 60,
  notice_deadline: "2026-09-01",
  auto_renew: true,
  value: "480000.00",
  tier: "high",
  review_lead_days: 150,
  confidential: false,
  status: "active",
  created_at: "2026-05-01T09:00:00Z",
  supplier: { id: 1, erp_supplier_id: "SUP-10001", name: "Corelink Support Services Ltd" },
  owner: { id: 9, name: "Ravi Menon", email: "ravi.menon@northstar.example" },
  renewal: {
    status: "decision_due",
    severity: "medium",
    next_deadline: "2026-09-01",
    days_to_next_deadline: 90,
    escalation_date: "2026-08-18",
    decision: null,
  },
  permissions: { can_edit: true, can_decide: true },
  alerts: [
    { kind: "EARLY_REVIEW", milestone_date: "2026-06-03", status: "sent", sent_on: "2026-06-03", recipients: ["ravi.menon@northstar.example"] },
    { kind: "EXPIRY_90", milestone_date: "2026-08-02", status: "planned", sent_on: null, recipients: [] },
  ],
};

export const listItem: ContractListItem = {
  id: 1,
  contract_ref: "NS-IT-0001",
  title: "IT Support Services",
  supplier_name: "Corelink Support Services Ltd",
  owner_name: "Ravi Menon",
  division: "IT",
  end_date: "2026-10-31",
  notice_deadline: "2026-09-01",
  auto_renew: true,
  tier: "high",
  renewal_status: "decision_due",
  severity: "medium",
  days_to_next_deadline: 90,
};

export function page<T>(items: T[], extra: Partial<Page<T>> = {}): Page<T> {
  return { items, page: 1, size: 25, total: items.length, ...extra };
}

export const summary: DashboardSummary = {
  business_date: "2026-06-03",
  notice_due_30: 2,
  upcoming: 40,
  decision_due: 9,
  escalated: 1,
  notice_missed: 1,
  expired_undecided: 0,
  decided: 3,
  due_in_days: { "30": 3, "60": 7, "90": 12, "180": 25 },
};

export const task: Task = {
  id: 5,
  contract: { id: 1, contract_ref: "NS-IT-0001", title: "IT Support Services", end_date: "2026-10-31", notice_deadline: "2026-09-01" },
  assignee: { id: 9, name: "Ravi Menon" },
  due_date: "2026-08-18",
  status: "open",
  term_end_date: "2026-10-31",
  escalated_on: null,
  escalated_to: null,
  closed_on: null,
  overdue: false,
  relation: "owner",
};
