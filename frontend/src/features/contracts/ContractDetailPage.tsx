import { useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlarmClock,
  Building2,
  CalendarRange,
  ChevronRight,
  Gavel,
  Hourglass,
  Mail,
  PenLine,
  Repeat,
  ShieldAlert,
} from "lucide-react";
import { isApiError } from "@/api/client";
import { workspaceApi } from "@/api/endpoints";
import { useBusinessDate } from "@/api/hooks";
import { queryKeys } from "@/api/queryKeys";
import type { Contract } from "@/api/types";
import {
  Alert,
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ConfidentialBadge,
  Detail,
  EmptyState,
  ErrorState,
  PageLoader,
  Pagination,
  SeverityIndicator,
  StatusBadge,
  Tabs,
} from "@/components/ui";
import { TONE_CLASSES } from "@/components/ui/tone";
import { AuditTimelineItem } from "@/features/audit/AuditEntryView";
import { useCurrentUser } from "@/features/auth/AuthProvider";
import { EmailItem } from "@/features/outbox/EmailItem";
import { cn } from "@/lib/cn";
import { alertKindLabel, alertKindTone, DECISIONS, RENEWAL_STATUS } from "@/lib/domain";
import { formatDate, formatDateTime, formatMoney, relativeDays } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";
import { DecisionForm } from "./DecisionForm";
import { useContract, useContractAudit } from "./hooks";
import { TermTimeline } from "./TermTimeline";

type TabKey = "alerts" | "history" | "emails";

export function ContractDetailPage() {
  const id = Number(useParams().id);
  const { data: contract, isPending, isError, error, refetch } = useContract(id);
  const today = useBusinessDate();
  const [tab, setTab] = useState<TabKey>("alerts");
  useDocumentTitle(contract ? `${contract.contract_ref} ${contract.title}` : "Contract");

  if (isPending) return <PageLoader label="Loading contract" />;
  if (isError) {
    // 404 also covers contracts the user may not see (ACC-02): no hint that they exist.
    return isApiError(error, 404) ? (
      <Card>
        <EmptyState
          icon={<ShieldAlert className="size-5" />}
          title="Contract not found"
          description="It does not exist, or you do not have access to it."
          action={<ButtonLink to="/contracts" variant="secondary">Back to the register</ButtonLink>}
        />
      </Card>
    ) : (
      <Card>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Card>
    );
  }

  const { renewal } = contract;
  const statusMeta = RENEWAL_STATUS[renewal.status];

  return (
    <>
      {/* Header */}
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-slate-500">
        <Link to="/contracts" className="hover:text-slate-800">
          Contract register
        </Link>
        <ChevronRight className="size-4" />
        <span className="font-mono text-slate-700">{contract.contract_ref}</span>
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{contract.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={renewal.status} />
            <SeverityIndicator severity={renewal.severity} />
            {contract.tier === "high" && <Badge tone="info">High tier</Badge>}
            {contract.auto_renew && (
              <Badge icon={<Repeat className="size-3" />} title="Rolls into a new term unless notice is served">
                Auto-renews
              </Badge>
            )}
            {contract.confidential && <ConfidentialBadge />}
            {contract.status === "closed" && <Badge>Closed</Badge>}
          </div>
        </div>
        {contract.permissions.can_edit && (
          <ButtonLink to={`/contracts/${contract.id}/edit`} variant="secondary" icon={<PenLine className="size-4" />}>
            Edit contract
          </ButtonLink>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {/* Key dates (REN-01: notice deadline shown next to the end date) */}
          <Card>
            <CardHeader icon={<CalendarRange className="size-4" />} title="Key dates" description={statusMeta.description} />
            <CardBody>
              <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <DateTile
                  label="Notice deadline"
                  value={contract.notice_days > 0 ? formatDate(contract.notice_deadline) : "No notice period"}
                  sub={contract.notice_days > 0 ? `${contract.notice_days} days before end` : undefined}
                  tone={renewal.status === "notice_missed" ? "critical" : "warning"}
                  testId="notice-deadline"
                />
                <DateTile label="End date" value={formatDate(contract.end_date)} sub={`Started ${formatDate(contract.start_date)}`} tone="neutral" testId="end-date" />
                <DateTile
                  label="Next deadline"
                  value={relativeDays(renewal.days_to_next_deadline)}
                  sub={formatDate(renewal.next_deadline)}
                  tone={renewal.days_to_next_deadline < 0 ? "critical" : renewal.days_to_next_deadline <= 14 ? "serious" : "info"}
                  icon={<Hourglass className="size-3.5" />}
                />
                <DateTile
                  label="Escalation date"
                  value={formatDate(renewal.escalation_date)}
                  sub="Manager notified if undecided"
                  tone={renewal.status === "escalated" ? "serious" : "neutral"}
                  icon={<AlarmClock className="size-3.5" />}
                />
              </dl>
              {today && <TermTimeline contract={contract} today={today} />}
            </CardBody>
          </Card>

          {/* Alerts / history / emails */}
          <Card>
            <div className="px-5 pt-2">
              <Tabs<TabKey>
                ariaLabel="Contract activity"
                value={tab}
                onChange={setTab}
                items={[
                  { key: "alerts", label: "Alert timeline", count: contract.alerts.length },
                  { key: "history", label: "Audit history" },
                  { key: "emails", label: "Emails" },
                ]}
              />
            </div>
            {tab === "alerts" && <AlertList contract={contract} />}
            {tab === "history" && <ContractHistory id={contract.id} />}
            {tab === "emails" && <ContractEmails id={contract.id} />}
          </Card>
        </div>

        <div className="space-y-6">
          <DecisionCard contract={contract} />
          <Card>
            <CardHeader icon={<Building2 className="size-4" />} title="Contract details" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
                <Detail label="Supplier" className="col-span-2">
                  {contract.supplier.name}
                  <span className="ml-2 font-mono text-xs text-slate-500">{contract.supplier.erp_supplier_id}</span>
                </Detail>
                <Detail label="Contract owner" className="col-span-2">
                  <span className="flex items-center gap-2">
                    <Avatar name={contract.owner.name} size="sm" />
                    <span>
                      {contract.owner.name}
                      <span className="block text-xs text-slate-500">{contract.owner.email}</span>
                    </span>
                  </span>
                </Detail>
                <Detail label="Division">{contract.division}</Detail>
                <Detail label="Annual value">{formatMoney(contract.value)}</Detail>
                <Detail label="Tier">{contract.tier === "high" ? "High" : "Standard"}</Detail>
                <Detail label="First review">
                  {contract.review_lead_days ? `${contract.review_lead_days} days before end` : "—"}
                </Detail>
                <Detail label="Auto-renew">{contract.auto_renew ? "Yes" : "No"}</Detail>
                <Detail label="Register status">{contract.status === "active" ? "Active" : "Closed"}</Detail>
                <Detail label="Registered" className="col-span-2">
                  {formatDateTime(contract.created_at)}
                </Detail>
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

function DateTile({
  label,
  value,
  sub,
  tone,
  icon,
  testId,
}: {
  label: string;
  value: string;
  sub?: string;
  tone: "neutral" | "info" | "warning" | "serious" | "critical";
  icon?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className={cn("rounded-lg p-3 ring-1 ring-inset", TONE_CLASSES[tone].soft, TONE_CLASSES[tone].ring)}>
      <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
        {icon}
        {label}
      </dt>
      <dd className="mt-1 text-base font-semibold text-slate-900" data-testid={testId}>
        {value}
      </dd>
      {sub && <dd className="mt-0.5 text-xs text-slate-500">{sub}</dd>}
    </div>
  );
}

// --- Decision -----------------------------------------------------------------------------------

function DecisionCard({ contract }: { contract: Contract }) {
  const user = useCurrentUser();
  const decision = contract.renewal.decision;

  if (decision) {
    const meta = DECISIONS[decision.decision];
    return (
      <Card className="overflow-hidden" data-testid="decision-card">
        <div className={cn("h-1", TONE_CLASSES[meta.tone].dot)} />
        <CardHeader icon={<Gavel className="size-4" />} title="Renewal decision" description={`Term ending ${formatDate(decision.term_end_date)}`} />
        <CardBody className="space-y-4">
          <p className="text-2xl font-semibold tracking-tight text-slate-900">{meta.label}</p>
          <blockquote className="border-l-2 border-slate-200 pl-3 text-sm text-slate-700">“{decision.reason}”</blockquote>
          <p className="text-sm text-slate-600">
            Decided by <strong className="text-slate-900">{decision.decided_by.name}</strong>
            {decision.decided_by.on_behalf_of && <> as delegate for <strong className="text-slate-900">{decision.decided_by.on_behalf_of.name}</strong></>}
            <span className="block text-xs text-slate-500">{formatDateTime(decision.decided_at)}</span>
          </p>
          <Alert tone="info" title="Next step">
            {decision.next_step}
          </Alert>
        </CardBody>
      </Card>
    );
  }

  if (contract.status === "closed") {
    return (
      <Card>
        <CardHeader icon={<Gavel className="size-4" />} title="Renewal decision" />
        <EmptyState title="Contract closed" description="No renewal decision is needed." />
      </Card>
    );
  }

  const actingAsDelegateFor =
    user.role === "owner" && contract.owner.id !== user.id ? contract.owner.name : undefined;

  return (
    <Card>
      <CardHeader
        icon={<Gavel className="size-4" />}
        title="Renewal decision"
        description="Nothing renews automatically. A person must decide."
      />
      <CardBody>
        {contract.permissions.can_decide ? (
          <DecisionForm contract={contract} actingAsDelegateFor={actingAsDelegateFor} />
        ) : (
          <Alert tone="warning" title="Decision pending">
            Waiting for {contract.owner.name} (or their delegate or manager) to record Renew, Renegotiate or Exit.
            Reminders continue until then.
          </Alert>
        )}
      </CardBody>
    </Card>
  );
}

// --- Tabs -------------------------------------------------------------------------------------------

function AlertList({ contract }: { contract: Contract }) {
  if (!contract.alerts.length) {
    return <EmptyState title="No reminders for this term" description="Reminders appear here once they are scheduled." />;
  }
  return (
    <ul className="divide-y divide-slate-100" aria-label="Alerts">
      {contract.alerts.map((a) => {
        const tone = alertKindTone(a.kind);
        return (
          <li key={`${a.kind}-${a.milestone_date}`} className="flex items-start gap-4 px-5 py-3">
            <span
              aria-hidden
              className={cn(
                "mt-1.5 size-2.5 shrink-0 rounded-full",
                a.status === "planned" ? "ring-2 ring-slate-300" : TONE_CLASSES[tone].dot,
                a.status === "skipped" && "opacity-40",
              )}
            />
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm font-medium", a.status === "skipped" ? "text-slate-500" : "text-slate-900")}>
                {alertKindLabel(a.kind)}
              </p>
              {a.recipients.length > 0 && (
                <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                  <Mail className="size-3" /> {a.recipients.join(", ")}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="tabular text-sm text-slate-700">{formatDate(a.milestone_date)}</p>
              <AlertStateBadge state={a.status} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AlertStateBadge({ state }: { state: "planned" | "sent" | "skipped" }) {
  if (state === "sent") return <Badge tone="info">Sent</Badge>;
  if (state === "skipped") return <Badge title="An older reminder in the same series; only the latest due one is sent">Skipped</Badge>;
  return <Badge tone="neutral" className="bg-white">Planned</Badge>;
}

function ContractHistory({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error, refetch } = useContractAudit(id, page);
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <PageLoader label="Loading history" />;
  if (!data.items.length) return <EmptyState title="No history yet" />;
  return (
    <>
      <ol className="px-5 pt-5" aria-label="Audit history">
        {data.items.map((entry, i) => (
          <AuditTimelineItem key={entry.id} entry={entry} last={i === data.items.length - 1} />
        ))}
      </ol>
      <Pagination page={data.page} size={data.size} total={data.total} onPage={setPage} />
    </>
  );
}

function ContractEmails({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.outbox({ contract_id: id, page }),
    queryFn: () => workspaceApi.outbox({ contract_id: id, page, size: 20 }),
  });
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <PageLoader label="Loading emails" />;
  if (!data.items.length)
    return <EmptyState icon={<Mail className="size-5" />} title="No emails" description="Emails sent to you about this contract appear here." />;
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {data.items.map((m) => (
          <EmailItem key={m.id} message={m} />
        ))}
      </ul>
      <Pagination page={data.page} size={data.size} total={data.total} onPage={setPage} />
    </>
  );
}
