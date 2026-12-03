import type { Contract } from "@/api/types";
import { cn } from "@/lib/cn";
import { alertKindLabel } from "@/lib/domain";
import { addDays, daysBetween, formatDate } from "@/lib/format";

interface Marker {
  key: string;
  date: string;
  label: string;
  className: string;
  position: "above" | "below";
}

/**
 * The run-up to the end of the current term, on one track: every reminder (sent, skipped or
 * planned), the escalation date, the notice deadline, the end date and today's business date.
 * The view is zoomed to the renewal period, not the whole multi-year term.
 */
export function TermTimeline({ contract, today }: { contract: Contract; today: string }) {
  const firstMilestone = contract.alerts.reduce(
    (min, a) => (a.milestone_date < min ? a.milestone_date : min),
    addDays(contract.end_date, -180),
  );
  const rangeStart = [firstMilestone, today].sort()[0]!;
  const rangeEnd = [addDays(contract.end_date, 10), addDays(today, 10)].sort().reverse()[0]!;
  const span = Math.max(1, daysBetween(rangeStart, rangeEnd));
  const pct = (iso: string) => Math.min(100, Math.max(0, (daysBetween(rangeStart, iso) / span) * 100));

  const markers: Marker[] = [
    { key: "notice", date: contract.notice_deadline, label: "Notice deadline", className: "bg-status-warning", position: "above" },
    { key: "end", date: contract.end_date, label: "End date", className: "bg-slate-900", position: "above" },
    {
      key: "escalation",
      date: contract.renewal.escalation_date,
      label: "Escalation",
      className: "bg-status-serious",
      position: "below",
    },
  ];
  if (contract.notice_days === 0) markers.shift();

  const todayPct = pct(today);
  const decided = Boolean(contract.renewal.decision);

  return (
    <div className="px-2 pt-10 pb-2" aria-label="Renewal timeline" role="group">
      <div className="relative h-2 rounded-full bg-slate-100">
        {/* elapsed part of the window */}
        <div
          className={cn("absolute inset-y-0 left-0 rounded-full", decided ? "bg-emerald-200" : "bg-brand-200")}
          style={{ width: `${todayPct}%` }}
        />

        {/* reminders */}
        {contract.alerts.map((a) => (
          <span
            key={`${a.kind}-${a.milestone_date}`}
            title={`${alertKindLabel(a.kind)} · ${formatDate(a.milestone_date)} · ${a.status}`}
            className={cn(
              "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2",
              a.status === "sent" && "bg-brand-600 ring-white",
              a.status === "skipped" && "bg-slate-400 ring-white",
              a.status === "planned" && "bg-white ring-slate-400",
            )}
            style={{ left: `${pct(a.milestone_date)}%` }}
          />
        ))}

        {/* key deadlines */}
        {markers.map((m) => {
          const left = pct(m.date);
          return (
            <div key={m.key} className="absolute top-1/2 -translate-y-1/2" style={{ left: `${left}%` }}>
              <span className={cn("absolute h-5 w-0.5 -translate-x-1/2 -translate-y-1/2", m.className)} />
              <span
                className={cn(
                  "absolute text-[11px] leading-tight whitespace-nowrap text-slate-600",
                  m.position === "above" ? "bottom-3" : "top-3",
                  left > 85 ? "right-0 text-right" : left < 15 ? "left-0" : "-translate-x-1/2 text-center",
                )}
              >
                <span className="block font-medium text-slate-800">{m.label}</span>
                <span className="tabular">{formatDate(m.date)}</span>
              </span>
            </div>
          );
        })}

        {/* today */}
        <div className="absolute top-1/2" style={{ left: `${todayPct}%` }}>
          <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-600 ring-4 ring-brand-100" />
          <span
            className={cn(
              "absolute top-11 rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white",
              todayPct > 85 ? "right-0" : todayPct < 15 ? "left-0" : "-translate-x-1/2",
            )}
          >
            Today · {formatDate(today)}
          </span>
        </div>
      </div>

      <div className="mt-20 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <LegendDot className="bg-brand-600" label="Alert sent" />
        <LegendDot className="bg-slate-400" label="Skipped (catch-up)" />
        <LegendDot className="bg-white ring-1 ring-slate-400" label="Planned" />
      </div>
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2 rounded-full", className)} />
      {label}
    </span>
  );
}
