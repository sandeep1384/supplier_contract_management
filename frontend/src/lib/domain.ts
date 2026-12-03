/**
 * Display metadata for domain values: renewal status, severity, decisions, alert kinds,
 * audit actions and roles. Labels only — every business rule stays in the backend.
 */

import type { DecisionType, RenewalStatus, Role, Severity } from "@/api/types";

/** Tone drives colour; every tone is always shown with an icon and a label, never colour alone. */
export type Tone = "neutral" | "info" | "good" | "warning" | "serious" | "critical";

export interface StatusMeta {
  label: string;
  tone: Tone;
  description: string;
}

export const RENEWAL_STATUS: Record<RenewalStatus, StatusMeta> = {
  upcoming: {
    label: "Upcoming",
    tone: "neutral",
    description: "No reminder is due yet for this term.",
  },
  decision_due: {
    label: "Decision pending",
    tone: "warning",
    description: "Reminders have started. Nothing renews until a person records a decision.",
  },
  escalated: {
    label: "Escalated",
    tone: "serious",
    description: "No decision after the escalation date: the owner's manager has been notified.",
  },
  notice_missed: {
    label: "Notice missed",
    tone: "critical",
    description: "The notice deadline passed with no decision recorded.",
  },
  expired_undecided: {
    label: "Expired, undecided",
    tone: "critical",
    description: "The end date passed with no decision recorded.",
  },
  decided: {
    label: "Decided",
    tone: "good",
    description: "A Renew, Renegotiate or Exit decision is recorded for this term.",
  },
  closed: {
    label: "Closed",
    tone: "neutral",
    description: "The contract is closed in the register.",
  },
};

/** Order used by filters, legends and the dashboard: most urgent first. */
export const RENEWAL_STATUS_ORDER: RenewalStatus[] = [
  "notice_missed",
  "expired_undecided",
  "escalated",
  "decision_due",
  "upcoming",
  "decided",
  "closed",
];

export const SEVERITY: Record<Severity, { label: string; tone: Tone }> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "warning" },
  high: { label: "High", tone: "serious" },
  critical: { label: "Critical", tone: "critical" },
};

export const DECISIONS: Record<DecisionType, { label: string; description: string; tone: Tone }> = {
  renew: {
    label: "Renew",
    description: "Continue with this supplier on the current terms.",
    tone: "good",
  },
  renegotiate: {
    label: "Renegotiate",
    description: "Keep the supplier but change price, scope or terms.",
    tone: "info",
  },
  exit: {
    label: "Exit",
    description: "Serve notice and end the contract at the end of the term.",
    tone: "critical",
  },
};

export const ROLES: Record<Role, { label: string; description: string }> = {
  procurement: { label: "Procurement", description: "Manages the register, imports and the demo clock" },
  owner: { label: "Contract owner", description: "Records decisions for their own contracts" },
  manager: { label: "Business manager", description: "Escalation point for their team" },
  leadership: { label: "Leadership", description: "Read-only view of all non-confidential contracts" },
};

/** EXPIRY_90 -> "90 days to expiry"; offsets are configurable, so parse rather than enumerate. */
export function alertKindLabel(kind: string): string {
  const expiry = /^EXPIRY_(\d+)$/.exec(kind);
  if (expiry) return `${expiry[1]} days to expiry`;
  const notice = /^NOTICE_(\d+)$/.exec(kind);
  if (notice) return `${notice[1]} days to notice deadline`;
  switch (kind) {
    case "EARLY_REVIEW":
      return "Early review (high tier)";
    case "ESCALATION":
      return "Escalation to manager";
    case "NOTICE_MISSED":
      return "Notice deadline missed";
    case "EXPIRED_UNDECIDED":
      return "Expired with no decision";
    default:
      return kind.replaceAll("_", " ").toLowerCase();
  }
}

export function alertKindTone(kind: string): Tone {
  if (kind === "NOTICE_MISSED" || kind === "EXPIRED_UNDECIDED") return "critical";
  if (kind === "ESCALATION") return "serious";
  if (kind.startsWith("NOTICE_")) return "warning";
  return "info";
}

export const AUDIT_ACTIONS: Record<string, string> = {
  "contract.created": "Contract created",
  "contract.updated": "Contract updated",
  "decision.recorded": "Decision recorded",
  "task.created": "Decision task created",
  "task.escalated": "Task escalated",
  "task.closed": "Task closed",
  "alert.sent": "Alert sent",
  "alert.skipped": "Alert skipped",
  "user.delegation_changed": "Delegation changed",
  "import.completed": "CSV import completed",
  "import_issue.dismissed": "Import issue dismissed",
  "clock.advanced": "Demo clock advanced",
  "renewals.run": "Renewal check run",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTIONS[action] ?? action.replaceAll(/[._]/g, " ");
}

/** Divisions from the pilot data. Users' divisions are merged in at runtime, so new ones appear. */
export const DEFAULT_DIVISIONS = ["IT", "Operations", "Finance", "HR", "Facilities"];
