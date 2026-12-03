import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardCheck, Flame, UserCheck, Users } from "lucide-react";
import { workspaceApi } from "@/api/endpoints";
import { useBusinessDate } from "@/api/hooks";
import { queryKeys } from "@/api/queryKeys";
import type { Task, TaskStatus } from "@/api/types";
import { Badge, Card, EmptyState, ErrorState, PageHeader, TableSkeleton, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { daysBetween, formatDate, relativeDays } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";

const RELATION = {
  owner: { label: "Yours", icon: UserCheck, tone: "neutral" as const },
  delegate: { label: "As delegate", icon: Users, tone: "info" as const },
  escalation: { label: "Escalated to you", icon: Flame, tone: "serious" as const },
};

/** Decision tasks: own, delegated by an out-of-office colleague (REN-09), or escalated to me (REN-05). */
export function TasksPage() {
  useDocumentTitle("My tasks");
  const [status, setStatus] = useState<TaskStatus>("open");
  const today = useBusinessDate();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.tasks(status),
    queryFn: () => workspaceApi.tasks(status),
  });
  const overdue = data?.filter((t) => t.overdue).length ?? 0;

  return (
    <>
      <PageHeader
        title="My tasks"
        description="Renewal decisions waiting for you: your own, those delegated to you while a colleague is away, and those escalated to you."
      />
      <Card>
        <div className="flex items-center justify-between gap-4 px-5 pt-2">
          <Tabs<TaskStatus>
            ariaLabel="Task status"
            value={status}
            onChange={setStatus}
            items={[
              { key: "open", label: "Open", count: status === "open" ? data?.length : undefined },
              { key: "done", label: "Done" },
            ]}
          />
          {status === "open" && overdue > 0 && <Badge tone="critical">{overdue} overdue</Badge>}
        </div>
        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <TableSkeleton rows={5} />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="size-5" />}
            title={status === "open" ? "No open decisions" : "No completed tasks yet"}
            description={status === "open" ? "Tasks appear when the first reminder for a contract is sent." : undefined}
          />
        ) : (
          <ul className="divide-y divide-slate-100" aria-label="Tasks">
            {data.map((task) => (
              <TaskRow key={task.id} task={task} today={today} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function TaskRow({ task, today }: { task: Task; today?: string }) {
  const relation = RELATION[task.relation];
  const RelationIcon = relation.icon;
  const dueIn = today ? daysBetween(today, task.due_date) : null;
  return (
    <li>
      <Link
        to={`/contracts/${task.contract.id}`}
        className="group flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50 sm:flex-nowrap"
      >
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            task.status === "done" ? "bg-emerald-50 text-emerald-700" : task.overdue ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-700",
          )}
        >
          <ClipboardCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-slate-900">Decide: {task.contract.title}</p>
            <Badge tone={relation.tone} icon={<RelationIcon className="size-3" />}>
              {relation.label}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            <span className="font-mono">{task.contract.contract_ref}</span> · notice {formatDate(task.contract.notice_deadline)} · ends{" "}
            {formatDate(task.contract.end_date)}
            {task.relation !== "owner" && <> · owner {task.assignee.name}</>}
          </p>
          {task.escalated_to && (
            <p className="mt-1 text-xs text-orange-800">
              Escalated to {task.escalated_to.name} on {formatDate(task.escalated_on)}
            </p>
          )}
        </div>
        <div className="text-right">
          {task.status === "done" ? (
            <>
              <Badge tone="good">Done</Badge>
              <p className="mt-1 text-xs text-slate-500">closed {formatDate(task.closed_on)}</p>
            </>
          ) : (
            <>
              {task.overdue ? <Badge tone="critical">Overdue</Badge> : <Badge tone="warning">Open</Badge>}
              <p className="tabular mt-1 text-xs text-slate-500">
                due {formatDate(task.due_date)}
                {dueIn !== null && ` (${relativeDays(dueIn)})`}
              </p>
            </>
          )}
        </div>
        <ArrowRight className="size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
      </Link>
    </li>
  );
}
