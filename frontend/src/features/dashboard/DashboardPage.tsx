import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BellRing, ClipboardCheck, Gem, type LucideIcon } from "lucide-react";
import { workspaceApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import { RENEWAL_WINDOWS, type DashboardSummary, type RenewalStatus, type RenewalWindow } from "@/api/types";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  SegmentedControl,
  Skeleton,
  StatusBadge,
  StatusIcon,
  Table,
  TableSkeleton,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { TONE_CLASSES } from "@/components/ui/tone";
import { useCurrentUser } from "@/features/auth/AuthProvider";
import { useContracts } from "@/features/contracts/hooks";
import { cn } from "@/lib/cn";
import { RENEWAL_STATUS, type Tone } from "@/lib/domain";
import { formatDate, formatLongDate, formatNumber, relativeDays } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";

export function DashboardPage() {
  useDocumentTitle("Dashboard");
  const user = useCurrentUser();
  const summary = useQuery({ queryKey: queryKeys.dashboard, queryFn: workspaceApi.dashboard });
  const [windowDays, setWindowDays] = useState<RenewalWindow>(90);

  const firstName = user.name.split(" ")[0];

  return (
    <>
      <PageHeader
        title={`Hello, ${firstName}`}
        description={
          summary.data
            ? `Renewals you can see, as of ${formatLongDate(summary.data.business_date)}.`
            : "Renewals you can see."
        }
      />

      {summary.isError ? (
        <Card>
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
        </Card>
      ) : (
        <div className="space-y-6">
          <KpiRow summary={summary.data} />

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Due soon"
                description="Contracts whose notice deadline or end date falls in the window (DASH-02)."
                actions={
                  <SegmentedControl
                    ariaLabel="Window"
                    value={windowDays}
                    onChange={setWindowDays}
                    options={RENEWAL_WINDOWS.map((w) => ({ value: w, label: `${w}d` }))}
                  />
                }
              />
              <DueSoonTable windowDays={windowDays} />
            </Card>

            <div className="space-y-6">
              <WindowMeters summary={summary.data} selected={windowDays} onSelect={setWindowDays} />
              <StatusMix summary={summary.data} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <HighValueAttention />
            <MyTasksPreview />
          </div>
        </div>
      )}
    </>
  );
}

// --- KPI row ---------------------------------------------------------------------------------

interface Kpi {
  label: string;
  value: (s: DashboardSummary) => number;
  tone: Tone;
  icon: React.ReactNode;
  to: string;
  hint: string;
}

const KPIS: Kpi[] = [
  {
    label: "Notice due ≤ 30 days",
    value: (s) => s.notice_due_30,
    tone: "warning",
    icon: <BellRing className="size-4" />,
    to: "/contracts?window=30",
    hint: "Undecided contracts whose notice deadline is in the next 30 days",
  },
  {
    label: RENEWAL_STATUS.decision_due.label,
    value: (s) => s.decision_due,
    tone: "warning",
    icon: <StatusIcon status="decision_due" className="size-4" />,
    to: "/contracts?status=decision_due",
    hint: RENEWAL_STATUS.decision_due.description,
  },
  {
    label: RENEWAL_STATUS.escalated.label,
    value: (s) => s.escalated,
    tone: "serious",
    icon: <StatusIcon status="escalated" className="size-4" />,
    to: "/contracts?status=escalated",
    hint: RENEWAL_STATUS.escalated.description,
  },
  {
    label: RENEWAL_STATUS.notice_missed.label,
    value: (s) => s.notice_missed,
    tone: "critical",
    icon: <StatusIcon status="notice_missed" className="size-4" />,
    to: "/contracts?status=notice_missed",
    hint: RENEWAL_STATUS.notice_missed.description,
  },
  {
    label: RENEWAL_STATUS.expired_undecided.label,
    value: (s) => s.expired_undecided,
    tone: "critical",
    icon: <StatusIcon status="expired_undecided" className="size-4" />,
    to: "/contracts?status=expired_undecided",
    hint: RENEWAL_STATUS.expired_undecided.description,
  },
  {
    label: RENEWAL_STATUS.decided.label,
    value: (s) => s.decided,
    tone: "good",
    icon: <StatusIcon status="decided" className="size-4" />,
    to: "/contracts?status=decided",
    hint: RENEWAL_STATUS.decided.description,
  },
];

function KpiRow({ summary }: { summary?: DashboardSummary }) {
  return (
    <section aria-label="Key figures" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      {KPIS.map((kpi) => (
        <Link
          key={kpi.label}
          to={kpi.to}
          title={kpi.hint}
          className="group rounded-xl bg-white p-4 ring-1 ring-slate-200 shadow-card transition-all hover:-translate-y-0.5 hover:ring-slate-300"
        >
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <span className={cn("flex size-7 items-center justify-center rounded-lg text-slate-700", TONE_CLASSES[kpi.tone].soft)}>
              {kpi.icon}
            </span>
            <span className="leading-tight">{kpi.label}</span>
          </div>
          <div className="mt-3 flex items-end justify-between">
            {summary ? (
              <span className="text-3xl font-semibold tracking-tight text-slate-900" data-testid={`kpi-${kpi.label}`}>
                {formatNumber(kpi.value(summary))}
              </span>
            ) : (
              <Skeleton className="h-9 w-12" />
            )}
            <ArrowRight className="size-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </div>
          <span aria-hidden className={cn("mt-3 block h-1 rounded-full", TONE_CLASSES[kpi.tone].dot)} />
        </Link>
      ))}
    </section>
  );
}

// --- Window meters (one hue, magnitude) -----------------------------------------------------------

function WindowMeters({
  summary,
  selected,
  onSelect,
}: {
  summary?: DashboardSummary;
  selected: RenewalWindow;
  onSelect: (w: RenewalWindow) => void;
}) {
  const max = Math.max(1, ...RENEWAL_WINDOWS.map((w) => summary?.due_in_days[String(w)] ?? 0));
  return (
    <Card>
      <CardHeader title="Renewal pipeline" description="Expiry or notice date within each window" />
      <CardBody>
        <ul className="space-y-3">
          {RENEWAL_WINDOWS.map((w) => {
            const count = summary?.due_in_days[String(w)] ?? 0;
            return (
              <li key={w}>
                <button
                  type="button"
                  onClick={() => onSelect(w)}
                  title={`${count} contracts due in the next ${w} days`}
                  className={cn(
                    "grid w-full grid-cols-[4.5rem_1fr_2.5rem] items-center gap-3 rounded-md px-1 py-1 text-left text-sm transition-colors hover:bg-slate-50",
                    selected === w && "bg-brand-50/60",
                  )}
                >
                  <span className={cn("text-slate-600", selected === w && "font-semibold text-slate-900")}>{w} days</span>
                  <span className="h-2 rounded-full bg-brand-100">
                    <span
                      className="block h-2 rounded-full bg-brand-600 transition-[width] duration-500"
                      style={{ width: summary ? `${(count / max) * 100}%` : "0%" }}
                    />
                  </span>
                  <span className="tabular text-right font-medium text-slate-900">{summary ? count : "–"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}

// --- Status mix (segmented bar + legend that doubles as the table view) --------------------------

const MIX_ORDER: RenewalStatus[] = ["notice_missed", "expired_undecided", "escalated", "decision_due", "upcoming", "decided"];

function StatusMix({ summary }: { summary?: DashboardSummary }) {
  const counts = MIX_ORDER.map((status) => ({ status, count: summary ? summary[status as keyof DashboardSummary] as number : 0 }));
  const total = counts.reduce((acc, c) => acc + c.count, 0);
  return (
    <Card>
      <CardHeader title="Status mix" description={summary ? `${formatNumber(total)} active contracts` : " "} />
      <CardBody>
        {summary ? (
          <>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Active contracts by renewal status">
              {counts
                .filter((c) => c.count > 0)
                .map(({ status, count }) => (
                  <Link
                    key={status}
                    to={`/contracts?status=${status}`}
                    title={`${RENEWAL_STATUS[status].label}: ${count}`}
                    className={cn("h-full transition-opacity hover:opacity-80", TONE_CLASSES[RENEWAL_STATUS[status].tone].dot)}
                    style={{ width: `${(count / Math.max(total, 1)) * 100}%` }}
                  />
                ))}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {counts.map(({ status, count }) => (
                <li key={status}>
                  <Link to={`/contracts?status=${status}`} className="flex items-center gap-2 rounded px-1 hover:bg-slate-50">
                    <span aria-hidden className={cn("size-2.5 rounded-sm", TONE_CLASSES[RENEWAL_STATUS[status].tone].dot)} />
                    <span className="flex-1 truncate text-slate-600">{RENEWAL_STATUS[status].label}</span>
                    <span className="tabular font-medium text-slate-900">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Skeleton className="h-20 w-full" />
        )}
      </CardBody>
    </Card>
  );
}

// --- Due soon table ---------------------------------------------------------------------------------

function DueSoonTable({ windowDays }: { windowDays: RenewalWindow }) {
  const navigate = useNavigate();
  const { data, isPending, isError, error, refetch } = useContracts({ window: windowDays, size: 8 });

  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <TableSkeleton rows={6} />;
  if (!data.items.length)
    return <EmptyState title={`Nothing due in the next ${windowDays} days`} description="Try a longer window." />;

  return (
    <>
      <Table>
        <THead>
          <tr>
            <Th>Contract</Th>
            <Th>Owner</Th>
            <Th>Notice deadline</Th>
            <Th>End date</Th>
            <Th>Status</Th>
          </tr>
        </THead>
        <TBody>
          {data.items.map((c) => (
            <Tr key={c.id} interactive onClick={() => navigate(`/contracts/${c.id}`)}>
              <Td>
                <Link to={`/contracts/${c.id}`} className="font-medium text-slate-900 hover:text-brand-700" onClick={(e) => e.stopPropagation()}>
                  {c.title}
                </Link>
                <div className="text-xs text-slate-500">
                  {c.contract_ref} · {c.supplier_name}
                </div>
              </Td>
              <Td className="whitespace-nowrap">{c.owner_name}</Td>
              <Td className="tabular whitespace-nowrap">{formatDate(c.notice_deadline)}</Td>
              <Td className="tabular whitespace-nowrap">{formatDate(c.end_date)}</Td>
              <Td>
                <StatusBadge status={c.renewal_status} />
                <div className="mt-1 text-xs text-slate-500">next deadline {relativeDays(c.days_to_next_deadline)}</div>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm">
        <span className="text-slate-500">
          {Math.min(data.items.length, data.total)} of {data.total}
        </span>
        <Link to={`/contracts?window=${windowDays}`} className="inline-flex items-center gap-1 font-medium text-brand-600 hover:text-brand-700">
          View all in register <ArrowRight className="size-4" />
        </Link>
      </div>
    </>
  );
}

// --- High value (DASH-03) ------------------------------------------------------------------------

const ATTENTION: RenewalStatus[] = ["decision_due", "escalated", "notice_missed", "expired_undecided"];

function HighValueAttention() {
  const { data, isPending, isError, error, refetch } = useContracts({ window: 180, size: 200 });
  const items = (data?.items ?? []).filter((c) => c.tier === "high" && ATTENTION.includes(c.renewal_status));

  return (
    <Card>
      <CardHeader
        icon={<Gem className="size-4" />}
        title="High-value contracts needing attention"
        description="High tier, due within 180 days and still undecided (DASH-03)."
      />
      {isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <TableSkeleton rows={3} />
      ) : items.length === 0 ? (
        <EmptyState title="All clear" description="No high-value renewal needs attention right now." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.slice(0, 6).map((c) => (
            <li key={c.id}>
              <Link to={`/contracts/${c.id}`} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{c.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {c.contract_ref} · {c.owner_name} · notice {formatDate(c.notice_deadline)}
                  </p>
                </div>
                <StatusBadge status={c.renewal_status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// --- Tasks preview ------------------------------------------------------------------------------------

function MyTasksPreview() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.tasks("open"),
    queryFn: () => workspaceApi.tasks("open"),
  });

  return (
    <Card>
      <CardHeader
        icon={<ClipboardCheck className="size-4" />}
        title="My open decisions"
        description="Your own, delegated to you, or escalated to you."
        actions={
          <Link to="/tasks" className="text-sm font-medium text-brand-600 hover:text-brand-700">
            All tasks
          </Link>
        }
      />
      {isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <TableSkeleton rows={3} />
      ) : data.length === 0 ? (
        <EmptyState title="No open decisions" description="You're up to date." />
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.slice(0, 6).map((t) => (
            <li key={t.id}>
              <Link to={`/contracts/${t.contract.id}`} className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-slate-50">
                <TaskIcon overdue={t.overdue} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{t.contract.title}</p>
                  <p className="truncate text-xs text-slate-500">
                    {t.contract.contract_ref} · due {formatDate(t.due_date)}
                  </p>
                </div>
                {t.overdue ? <Badge tone="critical">Overdue</Badge> : <Badge tone="warning">Open</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TaskIcon({ overdue }: { overdue: boolean }) {
  const Icon: LucideIcon = ClipboardCheck;
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg",
        overdue ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700",
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}
