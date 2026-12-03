import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, FastForward, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { adminApi } from "@/api/endpoints";
import { useClock } from "@/api/hooks";
import { Button, Input } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthProvider";
import { cn } from "@/lib/cn";
import { formatLongDate, pluralize } from "@/lib/format";
import { useDismiss } from "@/lib/hooks";

const QUICK_STEPS = [1, 7, 30, 90];

/**
 * Shows the simulated business date. Procurement can move it forward in demo mode; the
 * backend runs the daily renewal job for every day passed, so a whole cycle replays in seconds.
 */
export function DemoClock() {
  const { hasRole } = useAuth();
  const clock = useClock();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("30");
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));

  const canControl = hasRole("procurement") && clock.data?.demo_mode;

  // Moving time changes almost everything on screen: refetch every active query.
  const refreshAll = () => queryClient.invalidateQueries();

  const advance = useMutation({
    mutationFn: (n: number) => adminApi.advance(n),
    onSuccess: async (result) => {
      await refreshAll();
      toast.success(`Business date is now ${formatLongDate(result.business_date)}`, {
        description: `Ran ${pluralize(result.days_run, "daily check")} · ${pluralize(result.alerts_sent, "alert")} sent`,
      });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const run = useMutation({
    mutationFn: adminApi.runRenewals,
    onSuccess: async (result) => {
      await refreshAll();
      toast.success("Renewal check complete", {
        description: `${pluralize(result.contracts_checked, "contract")} checked · ${pluralize(result.alerts_sent, "alert")} · ${pluralize(result.escalations, "escalation")}`,
      });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const label = clock.data ? formatLongDate(clock.data.business_date) : "…";
  const busy = advance.isPending || run.isPending;

  if (!canControl) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-700" title="Business date">
        <CalendarDays className="size-4 text-slate-500" />
        <span className="tabular" data-testid="business-date">{label}</span>
      </div>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ring-1 ring-inset transition-colors",
          open ? "bg-brand-50 text-brand-800 ring-brand-200" : "bg-amber-50 text-amber-900 ring-amber-200 hover:bg-amber-100",
        )}
      >
        <CalendarDays className="size-4" />
        <span className="hidden text-xs font-semibold tracking-wide uppercase sm:inline">Demo date</span>
        <span className="tabular font-medium" data-testid="business-date">{label}</span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Demo clock"
          className="absolute right-0 z-40 mt-2 w-80 animate-slide-up rounded-xl bg-white p-4 ring-1 ring-slate-200 shadow-pop"
        >
          <p className="text-sm font-semibold text-slate-900">Simulated business date</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Moving forward runs the daily renewal check for each day, exactly as the scheduler would.
          </p>

          <div className="mt-4 grid grid-cols-4 gap-2">
            {QUICK_STEPS.map((n) => (
              <Button key={n} variant="secondary" size="sm" disabled={busy} onClick={() => advance.mutate(n)}>
                +{n}d
              </Button>
            ))}
          </div>

          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(days);
              if (Number.isInteger(n) && n >= 1 && n <= 366) advance.mutate(n);
              else toast.error("Enter a whole number of days from 1 to 366");
            }}
          >
            <Input
              aria-label="Days to advance"
              type="number"
              min={1}
              max={366}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-24"
            />
            <Button type="submit" className="flex-1" loading={advance.isPending} disabled={busy} icon={<FastForward className="size-4" />}>
              Advance
            </Button>
          </form>

          <div className="mt-3 border-t border-slate-100 pt-3">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              loading={run.isPending}
              disabled={busy}
              onClick={() => run.mutate()}
              icon={<PlayCircle className="size-4" />}
            >
              Run today's renewal check now
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
