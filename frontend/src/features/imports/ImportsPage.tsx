import { useRef, useState, type DragEvent } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, FileWarning, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, isApiError } from "@/api/client";
import { adminApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { ImportIssue, ImportResult } from "@/api/types";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, TableSkeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { downloadText } from "@/lib/csv";
import { formatNumber } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";

const TEMPLATE_HEADER =
  "contract_ref,title,erp_supplier_id,division,owner_email,start_date,end_date,notice_days,auto_renew,value,tier,review_lead_days,confidential";
const TEMPLATE_ROW = "NS-IT-2001,Example Service,SUP-10002,IT,sara.kim@northstar.example,2025-01-01,2027-12-31,60,yes,45000.00,standard,,no";
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * CSV import of existing trackers (REG-04): valid rows become contracts, bad rows are kept in a
 * data-quality list — never silently dropped — until Procurement fixes and dismisses them.
 */
export function ImportsPage() {
  useDocumentTitle("Import tracker");
  const [params, setParams] = useSearchParams();
  const batchId = params.get("batch");
  const [summary, setSummary] = useState<ImportResult | null>(null);
  const queryClient = useQueryClient();

  const upload = useMutation({
    mutationFn: (file: File) => adminApi.importCsv(file),
    onSuccess: (result) => {
      setSummary(result);
      queryClient.setQueryData(queryKeys.importIssues(result.batch_id), result.issues);
      setParams({ batch: result.batch_id }, { replace: true });
      void queryClient.invalidateQueries({ queryKey: ["contracts"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`Imported ${result.created} of ${result.rows} rows`, {
        description: result.flagged ? `${result.flagged} row(s) flagged for review` : "No data-quality issues",
      });
    },
  });

  return (
    <>
      <PageHeader
        title="Import a tracker"
        description="Bring an existing Excel tracker into the register. Save it as CSV (UTF-8) first."
        actions={
          <Button
            variant="secondary"
            icon={<Download className="size-4" />}
            onClick={() => downloadText("tracker-template.csv", `${TEMPLATE_HEADER}\r\n${TEMPLATE_ROW}\r\n`)}
          >
            Download template
          </Button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <DropZone onFile={(f) => upload.mutate(f)} uploading={upload.isPending} />
          {upload.isError && (
            <Alert tone="critical" title="The file was not imported">
              {errorMessage(upload.error)}
              {isApiError(upload.error) && upload.error.fields.columns && (
                <span className="mt-1 block">Missing columns: {upload.error.fields.columns}</span>
              )}
            </Alert>
          )}
          {summary && <ImportSummary result={summary} />}
          {batchId && <IssuesList batchId={batchId} />}
        </div>

        <Card className="self-start">
          <CardHeader title="What the file needs" />
          <div className="space-y-3 px-5 py-4 text-sm text-slate-600">
            <p>Required columns:</p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_HEADER.split(",")
                .slice(0, 10)
                .map((c) => (
                  <code key={c} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                    {c}
                  </code>
                ))}
            </div>
            <p>
              Optional: <code className="text-xs">tier</code>, <code className="text-xs">review_lead_days</code>,{" "}
              <code className="text-xs">confidential</code>.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Dates as YYYY-MM-DD</li>
              <li>The supplier must exist in the ERP mirror</li>
              <li>The owner is matched by email</li>
              <li>Up to 5 MB and 5,000 rows</li>
            </ul>
          </div>
        </Card>
      </div>
    </>
  );
}

function DropZone({ onFile, uploading }: { onFile: (file: File) => void; uploading: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function accept(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Choose a .csv file. In Excel use File → Save As → CSV UTF-8.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("The file is larger than 5 MB. Split it into smaller files.");
      return;
    }
    onFile(file);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    accept(event.dataTransfer.files[0]);
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border-2 border-dashed bg-white px-6 py-12 text-center transition-colors",
        dragging ? "border-brand-500 bg-brand-50" : "border-slate-300",
      )}
    >
      <div className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <UploadCloud className="size-6" />
      </div>
      <p className="mt-4 text-sm font-semibold text-slate-900">Drop a CSV tracker here</p>
      <p className="mt-1 text-sm text-slate-500">or</p>
      <Button className="mt-3" loading={uploading} onClick={() => input.current?.click()} icon={<FileSpreadsheet className="size-4" />}>
        {uploading ? "Importing…" : "Choose file"}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        aria-label="CSV tracker file"
        data-testid="import-file-input"
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function ImportSummary({ result }: { result: ImportResult }) {
  const stats = [
    { label: "Rows read", value: result.rows, className: "text-slate-900" },
    { label: "Contracts created", value: result.created, className: "text-emerald-700" },
    { label: "Rows flagged", value: result.flagged, className: result.flagged ? "text-red-700" : "text-slate-900" },
  ];
  return (
    <Card>
      <dl className="grid grid-cols-3 divide-x divide-slate-100" aria-label="Import summary">
        {stats.map((s) => (
          <div key={s.label} className="px-5 py-4">
            <dt className="text-xs font-medium text-slate-500">{s.label}</dt>
            <dd className={cn("mt-1 text-3xl font-semibold tracking-tight", s.className)} data-testid={`import-${s.label}`}>
              {formatNumber(s.value)}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function IssuesList({ batchId }: { batchId: string }) {
  const queryClient = useQueryClient();
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: queryKeys.importIssues(batchId),
    queryFn: () => adminApi.importIssues(batchId),
  });
  const dismiss = useMutation({
    mutationFn: (issue: ImportIssue) => adminApi.dismissIssue(batchId, issue.id),
    onSuccess: (_, issue) => {
      queryClient.setQueryData<ImportIssue[]>(queryKeys.importIssues(batchId), (prev) => prev?.filter((i) => i.id !== issue.id));
      toast.success(`Row ${issue.row_no} dismissed`, { description: "The dismissal is in the audit log." });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <CardHeader
        icon={<FileWarning className="size-4" />}
        title="Data-quality issues"
        description="Rows that were not imported. Fix them in the tracker and import again, then dismiss them here."
        actions={data && <Badge tone={data.length ? "critical" : "good"}>{data.length} open</Badge>}
      />
      {isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isPending ? (
        <TableSkeleton rows={3} />
      ) : data.length === 0 ? (
        <EmptyState icon={<CheckCircle2 className="size-5" />} title="No open issues in this import" />
      ) : (
        <ul className="divide-y divide-slate-100" aria-label="Flagged rows">
          {data.map((issue) => (
            <li key={issue.id} className="flex flex-wrap items-start gap-4 px-5 py-4 sm:flex-nowrap">
              <span className="tabular flex h-7 shrink-0 items-center rounded-md bg-red-50 px-2 text-xs font-semibold text-red-700 ring-1 ring-red-200">
                Row {issue.row_no}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  {issue.raw_row.contract_ref || "(no contract ID)"} {issue.raw_row.title && `· ${issue.raw_row.title}`}
                </p>
                <ul className="mt-1 space-y-0.5">
                  {issue.problems.map((p) => (
                    <li key={p} className="text-sm text-red-700">
                      • {p}
                    </li>
                  ))}
                </ul>
                <details className="mt-2 text-xs text-slate-500">
                  <summary className="cursor-pointer select-none hover:text-slate-700">Show the original row</summary>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
                    {Object.entries(issue.raw_row).map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className="font-mono text-[10px] text-slate-400">{k}</dt>
                        <dd className="truncate text-slate-700">{v || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>
              <Button
                variant="ghost"
                size="sm"
                loading={dismiss.isPending && dismiss.variables?.id === issue.id}
                onClick={() => dismiss.mutate(issue)}
                icon={<Trash2 className="size-4" />}
              >
                Dismiss
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
