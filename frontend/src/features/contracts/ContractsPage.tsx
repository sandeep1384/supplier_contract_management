import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Download, FilePlus2, RefreshCcw, Repeat, Search, X } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { contractsApi } from "@/api/endpoints";
import { useDivisions, useOwnerOptions } from "@/api/hooks";
import {
  RENEWAL_WINDOWS,
  type ContractFilters,
  type ContractListItem,
  type RenewalStatus,
  type RenewalWindow,
} from "@/api/types";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
  SeverityIndicator,
  StatusBadge,
  Table,
  TableSkeleton,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { useAuth } from "@/features/auth/AuthProvider";
import { cn } from "@/lib/cn";
import { toCsv, downloadText } from "@/lib/csv";
import { RENEWAL_STATUS, RENEWAL_STATUS_ORDER } from "@/lib/domain";
import { formatDate, relativeDays } from "@/lib/format";
import { useDebouncedValue, useDocumentTitle } from "@/lib/hooks";
import { useContracts } from "./hooks";

const PAGE_SIZE = 25;

/** Filters live in the URL, so a filtered view can be bookmarked or shared and survives a refresh. */
export function readFilters(params: URLSearchParams): ContractFilters {
  const windowDays = Number(params.get("window"));
  const owner = Number(params.get("owner_id"));
  const page = Number(params.get("page"));
  const status = params.get("status") as RenewalStatus | null;
  return {
    q: params.get("q") ?? undefined,
    division: params.get("division") ?? undefined,
    status: status && status in RENEWAL_STATUS ? status : undefined,
    window: (RENEWAL_WINDOWS as readonly number[]).includes(windowDays) ? (windowDays as RenewalWindow) : undefined,
    owner_id: owner > 0 ? owner : undefined,
    page: page > 0 ? page : 1,
  };
}

export function ContractsPage() {
  useDocumentTitle("Contract register");
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const divisions = useDivisions();
  const { owners } = useOwnerOptions();

  // Search box is local state; the URL (and request) follows after a short pause.
  const [search, setSearch] = useState(filters.q ?? "");
  const debouncedSearch = useDebouncedValue(search, 300);
  useEffect(() => {
    if ((filters.q ?? "") !== debouncedSearch) setFilter("q", debouncedSearch);
  }, [debouncedSearch]);

  const { data, isPending, isError, error, refetch, isFetching } = useContracts({ ...filters, size: PAGE_SIZE });

  function setFilter(key: keyof ContractFilters, value: string | number | undefined) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === undefined || value === "") next.delete(key);
        else next.set(key, String(value));
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  function clearFilters() {
    setSearch("");
    setParams(new URLSearchParams(), { replace: true });
  }

  const activeFilterCount = [filters.q, filters.division, filters.status, filters.window, filters.owner_id].filter(
    (v) => v !== undefined && v !== "",
  ).length;

  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true);
    try {
      const rows = await fetchAllPages({ ...filters, page: undefined });
      downloadText(`contracts-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows, EXPORT_COLUMNS));
      toast.success(`Exported ${rows.length} contracts`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Contract register"
        description="One trusted record per contract: owner, key dates and where each renewal stands."
        actions={
          <>
            <Button variant="secondary" onClick={() => void exportCsv()} loading={exporting} icon={<Download className="size-4" />}>
              Export CSV
            </Button>
            {hasRole("procurement") && (
              <ButtonLink to="/contracts/new" icon={<FilePlus2 className="size-4" />}>
                New contract
              </ButtonLink>
            )}
          </>
        }
      />

      <Card>
        <div className="grid grid-cols-1 items-center gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(16rem,1fr)_repeat(4,minmax(8.5rem,11rem))_auto]">
          <div className="relative sm:col-span-2 xl:col-span-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              aria-label="Search contracts"
              placeholder="Search by contract ID, title, supplier or ERP supplier ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Division"
            value={filters.division ?? ""}
            onChange={(e) => setFilter("division", e.target.value)}
          >
            <option value="">All divisions</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Renewal status"
            value={filters.status ?? ""}
            onChange={(e) => setFilter("status", e.target.value)}
          >
            <option value="">All statuses</option>
            {RENEWAL_STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {RENEWAL_STATUS[s].label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Due within"
            value={filters.window ?? ""}
            onChange={(e) => setFilter("window", e.target.value)}
          >
            <option value="">Any date</option>
            {RENEWAL_WINDOWS.map((w) => (
              <option key={w} value={w}>
                Due in {w} days
              </option>
            ))}
          </Select>
          <Select
            aria-label="Owner"
            value={filters.owner_id ?? ""}
            onChange={(e) => setFilter("owner_id", e.target.value)}
          >
            <option value="">All owners</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          <div className="flex items-center justify-end gap-2">
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" onClick={clearFilters} icon={<X className="size-4" />}>
                Clear ({activeFilterCount})
              </Button>
            )}
            <RefreshCcw
              aria-hidden
              className={cn("size-4 text-slate-300", isFetching && !isPending && "animate-spin text-brand-500")}
            />
          </div>
        </div>

        {isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : isPending ? (
          <TableSkeleton rows={8} />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="No contracts match"
            description="Try a different search or clear the filters. Contracts you are not allowed to see are never listed."
            action={
              activeFilterCount > 0 ? (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table aria-label="Contracts">
              <THead>
                <tr>
                  <Th>Contract</Th>
                  <Th>Division</Th>
                  <Th>Owner</Th>
                  <Th>End date</Th>
                  <Th>Notice deadline</Th>
                  <Th>Next deadline</Th>
                  <Th>Renewal status</Th>
                </tr>
              </THead>
              <TBody>
                {data.items.map((c) => (
                  <Tr key={c.id} interactive onClick={() => navigate(`/contracts/${c.id}`)}>
                    <Td className="max-w-sm">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/contracts/${c.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="truncate font-medium text-slate-900 hover:text-brand-700"
                        >
                          {c.title}
                        </Link>
                        {c.tier === "high" && <Badge tone="info">High tier</Badge>}
                      </div>
                      <div className="truncate text-xs text-slate-500">
                        <span className="font-mono">{c.contract_ref}</span> · {c.supplier_name}
                      </div>
                    </Td>
                    <Td>{c.division}</Td>
                    <Td className="whitespace-nowrap">{c.owner_name}</Td>
                    <Td className="tabular whitespace-nowrap">
                      {formatDate(c.end_date)}
                      {c.auto_renew && (
                        <span className="ml-1.5 inline-flex align-middle text-slate-400" title="Auto-renews if no notice is served">
                          <Repeat className="size-3.5" aria-label="Auto-renews" />
                        </span>
                      )}
                    </Td>
                    <Td className="tabular whitespace-nowrap">{formatDate(c.notice_deadline)}</Td>
                    <Td className="whitespace-nowrap">
                      <span className={cn("tabular", c.days_to_next_deadline < 0 ? "text-red-700" : "text-slate-700")}>
                        {relativeDays(c.days_to_next_deadline)}
                      </span>
                      <div className="mt-0.5">
                        <SeverityIndicator severity={c.severity} />
                      </div>
                    </Td>
                    <Td>
                      <StatusBadge status={c.renewal_status} />
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
            <Pagination
              page={data.page}
              size={data.size}
              total={data.total}
              onPage={(p) => setFilter("page", p === 1 ? undefined : p)}
            />
          </>
        )}
      </Card>
    </>
  );
}

const EXPORT_COLUMNS = [
  { header: "Contract ID", value: (c: ContractListItem) => c.contract_ref },
  { header: "Title", value: (c: ContractListItem) => c.title },
  { header: "Supplier", value: (c: ContractListItem) => c.supplier_name },
  { header: "Division", value: (c: ContractListItem) => c.division },
  { header: "Owner", value: (c: ContractListItem) => c.owner_name },
  { header: "End date", value: (c: ContractListItem) => c.end_date },
  { header: "Notice deadline", value: (c: ContractListItem) => c.notice_deadline },
  { header: "Auto-renew", value: (c: ContractListItem) => (c.auto_renew ? "Yes" : "No") },
  { header: "Tier", value: (c: ContractListItem) => c.tier },
  { header: "Renewal status", value: (c: ContractListItem) => RENEWAL_STATUS[c.renewal_status].label },
  { header: "Severity", value: (c: ContractListItem) => c.severity },
  { header: "Days to next deadline", value: (c: ContractListItem) => c.days_to_next_deadline },
];

async function fetchAllPages(filters: ContractFilters): Promise<ContractListItem[]> {
  const size = 200;
  const rows: ContractListItem[] = [];
  for (let page = 1; page <= 100; page++) {
    const result = await contractsApi.list({ ...filters, page, size });
    rows.push(...result.items);
    if (rows.length >= result.total || result.items.length === 0) break;
  }
  return rows;
}
