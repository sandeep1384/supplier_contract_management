import type { ReactNode } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Flame,
  Lock,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { RenewalStatus, Severity } from "@/api/types";
import { cn } from "@/lib/cn";
import { RENEWAL_STATUS, SEVERITY, type Tone } from "@/lib/domain";
import { TONE_CLASSES } from "./tone";

export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
  title,
}: {
  tone?: Tone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        TONE_CLASSES[tone].badge,
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const STATUS_ICONS: Record<RenewalStatus, LucideIcon> = {
  upcoming: CalendarClock,
  decision_due: AlertTriangle,
  escalated: Flame,
  notice_missed: AlertOctagon,
  expired_undecided: XCircle,
  decided: CheckCircle2,
  closed: CircleDashed,
};

export function StatusIcon({ status, className }: { status: RenewalStatus; className?: string }) {
  const Icon = STATUS_ICONS[status];
  return <Icon aria-hidden className={cn("size-3.5", className)} />;
}

/** Renewal status chip: icon + label + tint, so colour is never the only signal. */
export function StatusBadge({ status, className }: { status: RenewalStatus; className?: string }) {
  const meta = RENEWAL_STATUS[status];
  return (
    <Badge tone={meta.tone} icon={<StatusIcon status={status} />} title={meta.description} className={className}>
      {meta.label}
    </Badge>
  );
}

export function SeverityIndicator({ severity }: { severity: Severity }) {
  const meta = SEVERITY[severity];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600" title={`Severity: ${meta.label}`}>
      <span aria-hidden className={cn("size-2 rounded-full", TONE_CLASSES[meta.tone].dot)} />
      {meta.label}
    </span>
  );
}

export function ConfidentialBadge() {
  return (
    <Badge tone="critical" icon={<Lock aria-hidden className="size-3" />} title="Visible only to Procurement, the owner, their manager and delegate">
      Confidential
    </Badge>
  );
}
