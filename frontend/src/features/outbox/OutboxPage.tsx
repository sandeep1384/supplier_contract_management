import { useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Inbox, Mail } from "lucide-react";
import { workspaceApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { OutboxMessage } from "@/api/types";
import { Avatar, Badge, Card, EmptyState, ErrorState, PageHeader, Pagination, TableSkeleton } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthProvider";
import { cn } from "@/lib/cn";
import { formatDate, formatLongDate } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";

const PAGE_SIZE = 30;

/**
 * Simulated email (the notification adapter writes here instead of SMTP). Procurement sees every
 * message; everyone else sees messages addressed to them.
 */
export function OutboxPage() {
  useDocumentTitle("Outbox");
  const { hasRole } = useAuth();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.outbox({ page }),
    queryFn: () => workspaceApi.outbox({ page, size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  const selected = data?.items.find((m) => m.id === selectedId) ?? data?.items[0];

  return (
    <>
      <PageHeader
        title="Outbox"
        description={
          hasRole("procurement")
            ? "Every simulated email the system has sent. Real email (SMTP or Outlook) plugs in later."
            : "Simulated emails sent to you. Real email (SMTP or Outlook) plugs in later."
        }
        actions={<Badge tone="info" icon={<Mail className="size-3" />}>Simulated</Badge>}
      />
      <Card className="overflow-hidden">
        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <TableSkeleton rows={8} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Inbox className="size-5" />}
            title="No emails yet"
            description="Alerts are sent by the daily renewal check. Procurement can advance the demo date to trigger them."
          />
        ) : (
          <div className="grid min-h-[60vh] md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="flex flex-col border-r border-slate-100">
              <ul className="flex-1 divide-y divide-slate-100" aria-label="Messages">
                {data.items.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(m.id)}
                      aria-current={selected?.id === m.id}
                      className={cn(
                        "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors",
                        selected?.id === m.id ? "bg-brand-50/70" : "hover:bg-slate-50",
                      )}
                    >
                      <Avatar name={recipientName(m)} size="sm" className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-xs text-slate-500">{m.to_email}</span>
                          <span className="tabular shrink-0 text-xs text-slate-400">{formatDate(m.sent_on)}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-sm font-medium text-slate-900">{m.subject}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination page={data.page} size={data.size} total={data.total} onPage={setPage} />
            </div>
            {selected && <MessageView message={selected} />}
          </div>
        )}
      </Card>
    </>
  );
}

function recipientName(m: OutboxMessage): string {
  return m.to_email.split("@")[0]!.replaceAll(".", " ");
}

function MessageView({ message }: { message: OutboxMessage }) {
  return (
    <article className="hidden animate-fade-in p-6 md:block" aria-label="Message">
      <h2 className="text-lg font-semibold text-slate-900">{message.subject}</h2>
      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="w-12 text-slate-500">To</dt>
          <dd className="text-slate-800">{message.to_email}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-12 text-slate-500">Date</dt>
          <dd className="text-slate-800">{formatLongDate(message.sent_on)}</dd>
        </div>
      </dl>
      <pre className="mt-5 rounded-lg bg-slate-50 p-5 font-sans text-sm leading-relaxed whitespace-pre-wrap text-slate-700 ring-1 ring-slate-200">
        {message.body}
      </pre>
      {message.contract_id && (
        <Link
          to={`/contracts/${message.contract_id}`}
          className="mt-4 inline-flex text-sm font-medium text-brand-600 hover:text-brand-700"
        >
          Open the contract →
        </Link>
      )}
    </article>
  );
}
