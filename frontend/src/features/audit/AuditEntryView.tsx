import type { ReactNode } from "react";
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarClock,
  ClipboardCheck,
  FilePlus2,
  FileSpreadsheet,
  Flame,
  Gavel,
  History,
  PenLine,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import { useUsers } from "@/api/hooks";
import type { AuditEntry } from "@/api/types";
import { cn } from "@/lib/cn";
import { alertKindLabel, auditActionLabel, DECISIONS } from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/format";

const ICONS: Record<string, { icon: LucideIcon; className: string }> = {
  "contract.created": { icon: FilePlus2, className: "bg-brand-50 text-brand-600" },
  "contract.updated": { icon: PenLine, className: "bg-brand-50 text-brand-600" },
  "decision.recorded": { icon: Gavel, className: "bg-emerald-50 text-emerald-700" },
  "task.created": { icon: ClipboardCheck, className: "bg-amber-50 text-amber-700" },
  "task.escalated": { icon: Flame, className: "bg-orange-50 text-orange-700" },
  "task.closed": { icon: ClipboardCheck, className: "bg-slate-100 text-slate-600" },
  "alert.sent": { icon: Bell, className: "bg-sky-50 text-sky-700" },
  "alert.skipped": { icon: BellOff, className: "bg-slate-100 text-slate-500" },
  "user.delegation_changed": { icon: UserCog, className: "bg-violet-50 text-violet-700" },
  "import.completed": { icon: FileSpreadsheet, className: "bg-brand-50 text-brand-600" },
  "import_issue.dismissed": { icon: FileSpreadsheet, className: "bg-slate-100 text-slate-600" },
  "clock.advanced": { icon: CalendarClock, className: "bg-amber-50 text-amber-700" },
  "renewals.run": { icon: CalendarClock, className: "bg-amber-50 text-amber-700" },
};

export function AuditIcon({ action }: { action: string }) {
  const meta = ICONS[action] ?? { icon: History, className: "bg-slate-100 text-slate-500" };
  const Icon = meta.icon;
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white", meta.className)}>
      <Icon aria-hidden className="size-4" />
    </span>
  );
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

const FIELD_LABELS: Record<string, string> = {
  supplier_id: "Supplier",
  owner_id: "Owner",
  start_date: "Start date",
  end_date: "End date",
  notice_days: "Notice days",
  auto_renew: "Auto-renew",
  review_lead_days: "Review lead days",
};

function fieldLabel(name: string): string {
  return FIELD_LABELS[name] ?? name.charAt(0).toUpperCase() + name.slice(1).replaceAll("_", " ");
}

/** Human summary of an audit entry's details (old → new for edits, REG-05). */
export function AuditDetails({ entry }: { entry: AuditEntry }): ReactNode {
  const d = entry.details as Record<string, unknown>;
  const users = useUsers().data;
  const person = (id: unknown) => users?.find((u) => u.id === id)?.name ?? `user #${show(id)}`;
  const showField = (field: string, value: unknown) =>
    (field === "owner_id" || field === "assignee_id" || field === "escalated_to") && value != null ? person(value) : show(value);

  if (entry.action === "contract.updated" && d.changes && typeof d.changes === "object") {
    const changes = d.changes as Record<string, { old: unknown; new: unknown }>;
    return (
      <ul className="mt-1.5 space-y-1">
        {Object.entries(changes).map(([field, change]) => (
          <li key={field} className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-slate-700">{fieldLabel(field)}:</span>
            <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-800 line-through decoration-red-300">{showField(field, change.old)}</span>
            <ArrowRight aria-hidden className="size-3 text-slate-400" />
            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{showField(field, change.new)}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (entry.action.startsWith("alert.") && typeof d.kind === "string") {
    const recipients = Array.isArray(d.recipients) ? (d.recipients as string[]) : [];
    return (
      <p className="mt-1 text-xs text-slate-500">
        {alertKindLabel(d.kind)} (milestone {show(d.milestone_date)})
        {recipients.length > 0 && <> → {recipients.join(", ")}</>}
      </p>
    );
  }

  if (entry.action === "decision.recorded") {
    const decision = d.decision as keyof typeof DECISIONS | undefined;
    return (
      <p className="mt-1 text-xs text-slate-600">
        {decision && DECISIONS[decision] ? <strong>{DECISIONS[decision].label}</strong> : null}
        {typeof d.reason === "string" && <> — “{d.reason}”</>}
        {d.on_behalf_of ? <> · as delegate for {person(d.on_behalf_of)}</> : null}
      </p>
    );
  }

  const entries = Object.entries(d).filter(([key]) => key !== "fields");
  if (!entries.length) return null;
  return (
    <p className="mt-1 text-xs text-slate-500">
      {entries.map(([key, value], i) => (
        <span key={key}>
          {i > 0 && " · "}
          {fieldLabel(key)}: {showField(key, value)}
        </span>
      ))}
    </p>
  );
}

/** One audit entry as a vertical-timeline row. */
export function AuditTimelineItem({ entry, last }: { entry: AuditEntry; last?: boolean }) {
  return (
    <li className="relative flex gap-4 pb-6">
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px bg-slate-200" />}
      <AuditIcon action={entry.action} />
      <div className="min-w-0 flex-1 pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-sm text-slate-900">
            <span className="font-medium">{auditActionLabel(entry.action)}</span>
            <span className="text-slate-500"> by {entry.actor_name ?? "System (renewal engine)"}</span>
          </p>
          <p className="tabular text-xs text-slate-500" title={`Logged ${formatDateTime(entry.logged_at)}`}>
            Business date {formatDate(entry.business_date)}
          </p>
        </div>
        <AuditDetails entry={entry} />
      </div>
    </li>
  );
}
