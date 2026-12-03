/**
 * Contract form model: values as the inputs hold them (strings), validation that mirrors the
 * API's rules (REG-01 required fields, notice 0–365, high tier needs a 120–180 day review), and
 * conversion to the create / update request bodies. The server re-checks everything; this only
 * gives faster, friendlier feedback.
 */

import type { Contract, ContractCreate, ContractStatus, ContractUpdate, Tier } from "@/api/types";

export interface ContractFormValues {
  contract_ref: string;
  title: string;
  erp_supplier_id: string;
  supplier_name: string;
  division: string;
  owner_id: string;
  start_date: string;
  end_date: string;
  notice_days: string;
  auto_renew: boolean;
  value: string;
  tier: Tier;
  review_lead_days: string;
  confidential: boolean;
  status: ContractStatus;
}

export type FormErrors = Partial<Record<keyof ContractFormValues, string>>;

export const EMPTY_FORM: ContractFormValues = {
  contract_ref: "",
  title: "",
  erp_supplier_id: "",
  supplier_name: "",
  division: "",
  owner_id: "",
  start_date: "",
  end_date: "",
  notice_days: "60",
  auto_renew: false,
  value: "",
  tier: "standard",
  review_lead_days: "",
  confidential: false,
  status: "active",
};

export function formFromContract(c: Contract): ContractFormValues {
  return {
    contract_ref: c.contract_ref,
    title: c.title,
    erp_supplier_id: c.supplier.erp_supplier_id,
    supplier_name: c.supplier.name,
    division: c.division,
    owner_id: String(c.owner.id),
    start_date: c.start_date,
    end_date: c.end_date,
    notice_days: String(c.notice_days),
    auto_renew: c.auto_renew,
    value: c.value,
    tier: c.tier,
    review_lead_days: c.review_lead_days == null ? "" : String(c.review_lead_days),
    confidential: c.confidential,
    status: c.status,
  };
}

const INT = /^\d+$/;
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;

export function validateContractForm(v: ContractFormValues, mode: "create" | "edit"): FormErrors {
  const e: FormErrors = {};
  if (mode === "create" && !v.contract_ref.trim()) e.contract_ref = "Contract ID is required";
  if (!v.title.trim()) e.title = "Title is required";
  if (!v.erp_supplier_id.trim()) e.erp_supplier_id = "Choose a supplier from the ERP list";
  if (!v.division.trim()) e.division = "Division is required";
  if (!v.owner_id) e.owner_id = "A named contract owner is required";
  if (!v.start_date) e.start_date = "Start date is required";
  if (!v.end_date) e.end_date = "End date is required";
  else if (v.start_date && v.end_date <= v.start_date) e.end_date = "End date must be after the start date";

  if (!v.notice_days.trim()) e.notice_days = "Notice period is required (0 if none)";
  else if (!INT.test(v.notice_days.trim()) || Number(v.notice_days) > 365) e.notice_days = "Notice period must be 0-365 days";

  if (!v.value.trim()) e.value = "Value is required";
  else if (!MONEY.test(v.value.trim())) e.value = "Enter an amount such as 48000 or 48000.00";

  if (v.tier === "high") {
    const lead = Number(v.review_lead_days);
    if (!INT.test(v.review_lead_days.trim()) || lead < 120 || lead > 180)
      e.review_lead_days = "High-tier contracts need a first review 120-180 days before expiry";
  }
  return e;
}

export function toCreateBody(v: ContractFormValues): ContractCreate {
  return {
    contract_ref: v.contract_ref.trim(),
    title: v.title.trim(),
    erp_supplier_id: v.erp_supplier_id.trim(),
    division: v.division.trim(),
    owner_id: Number(v.owner_id),
    start_date: v.start_date,
    end_date: v.end_date,
    notice_days: Number(v.notice_days),
    auto_renew: v.auto_renew,
    value: normaliseMoney(v.value),
    tier: v.tier,
    review_lead_days: v.tier === "high" ? Number(v.review_lead_days) : null,
    confidential: v.confidential,
  };
}

/** Only the fields that changed, so the audit log records exactly what was edited (REG-05). */
export function toUpdateBody(v: ContractFormValues, original: ContractFormValues): ContractUpdate {
  const next = { ...toCreateBody(v), status: v.status };
  const prev = { ...toCreateBody(original), status: original.status };
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    if (key === "contract_ref") continue;
    if (key === "value" ? Number(next.value) !== Number(prev.value) : next[key] !== prev[key]) body[key] = next[key];
  }
  return body as ContractUpdate;
}

function normaliseMoney(value: string): string {
  const n = Number(value.trim());
  return Number.isFinite(n) ? n.toFixed(2) : value.trim();
}

/** Server field names map 1:1 to form fields; anything unknown is shown at the top of the form. */
export function serverFieldErrors(fields: Record<string, string>): { known: FormErrors; other: string[] } {
  const known: FormErrors = {};
  const other: string[] = [];
  for (const [field, message] of Object.entries(fields)) {
    if (field in EMPTY_FORM) known[field as keyof ContractFormValues] = message;
    else other.push(message);
  }
  return { known, other };
}
