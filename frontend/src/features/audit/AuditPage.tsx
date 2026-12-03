import { useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, History, X } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { adminApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { AuditEntry, AuditFilters } from "@/api/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  Pagination,
  Select,
  Table,
  TableSkeleton,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { downloadText, toCsv } from "@/lib/csv";
import { AUDIT_ACTIONS, auditActionLabel } from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";
import { AuditDetails, AuditIcon } from "./AuditEntryView";

const PAGE_SIZE = 50;

/** Append-only audit log (NFR-05). Procurement only; the API enforces it too. */
export function AuditPage() {
  useDocumentTitle("Audit log");
  const [filters, setFilters] = useState<AuditFilters>({ page: 1 });
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.audit(filters),
    queryFn: () => adminApi.audit({ ...filters, size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });
  const [exporting, setExporting] = useState(false);

  const update = (patch: Partial<AuditFilters>) => setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }));
  const hasFilters = Boolean(filters.action || filters.from || filters.to);

  async function exportCsv() {
    setExporting(true);
    try {
      const rows: AuditEntry[] = [];
      for (let page = 1; page <= 50; page++) {
        const result = await adminApi.audit({ ...filters, page, size: 200 });
        rows.push(...result.items);
        if (rows.length >= result.total || !result.items.length) break;
      }
      downloadText(
        `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(rows, [
          { header: "ID", value: (r) => r.id },
          { header: "Logged at", value: (r) => r.logged_at },
          { header: "Business date", value: (r) => r.business_date },
          { header: "Actor", value: (r) => r.actor_name ?? "System" },
          { header: "Action", value: (r) => r.action },
          { header: "Contract ID", value: (r) => r.contract_id },
          { header: "Details", value: (r) => JSON.stringify(r.details) },
        ]),
      );
      toast.success(`Exported ${rows.length} audit entries`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Every key action, append-only: the database rejects any update or delete of this history."
        actions={
          <Button variant="secondary" onClick={() => void exportCsv()} loading={exporting} icon={<Download className="size-4" />}>
            Export CSV
          </Button>
        }
      />
      <Card>
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4">
          <FormField label="Action" className="min-w-56">
            {(f) => (
              <Select {...f} value={filters.action ?? ""} onChange={(e) => update({ action: e.target.value || undefined })}>
                <option value="">All actions</option>
                {Object.entries(AUDIT_ACTIONS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <FormField label="From business date">
            {(f) => <Input {...f} type="date" value={filters.from ?? ""} onChange={(e) => update({ from: e.target.value || undefined })} />}
          </FormField>
          <FormField label="To business date">
            {(f) => <Input {...f} type="date" value={filters.to ?? ""} onChange={(e) => update({ to: e.target.value || undefined })} />}
          </FormField>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({ page: 1 })} icon={<X className="size-4" />} className="mb-0.5">
              Clear
            </Button>
          )}
        </div>
        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <TableSkeleton rows={10} />
        ) : data.items.length === 0 ? (
          <EmptyState icon={<History className="size-5" />} title="No audit entries match" />
        ) : (
          <>
            <Table aria-label="Audit entries">
              <THead>
                <tr>
                  <Th className="w-12" />
                  <Th>Action</Th>
                  <Th>Actor</Th>
                  <Th>Contract</Th>
                  <Th>Business date</Th>
                  <Th>Logged</Th>
                </tr>
              </THead>
              <TBody>
                {data.items.map((entry) => (
                  <Tr key={entry.id}>
                    <Td className="py-2.5">
                      <AuditIcon action={entry.action} />
                    </Td>
                    <Td className="max-w-md">
                      <p className="font-medium text-slate-900">{auditActionLabel(entry.action)}</p>
                      <AuditDetails entry={entry} />
                    </Td>
                    <Td className="whitespace-nowrap">{entry.actor_name ?? <span className="text-slate-400">System</span>}</Td>
                    <Td>
                      {entry.contract_id ? (
                        <Link to={`/contracts/${entry.contract_id}`} className="font-medium text-brand-600 hover:text-brand-700">
                          #{entry.contract_id}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="tabular whitespace-nowrap">{formatDate(entry.business_date)}</Td>
                    <Td className="tabular text-xs whitespace-nowrap text-slate-500">{formatDateTime(entry.logged_at)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            <Pagination page={data.page} size={data.size} total={data.total} onPage={(page) => setFilters((f) => ({ ...f, page }))} />
          </>
        )}
      </Card>
    </>
  );
}
