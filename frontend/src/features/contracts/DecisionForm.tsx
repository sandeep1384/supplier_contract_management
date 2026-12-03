import { useState, type FormEvent } from "react";
import { ArrowLeftRight, CheckCircle2, LogOut, ShieldCheck, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, isApiError } from "@/api/client";
import type { Contract, DecisionType } from "@/api/types";
import { Alert, Button, FormField, Textarea } from "@/components/ui";
import { TONE_CLASSES } from "@/components/ui/tone";
import { cn } from "@/lib/cn";
import { DECISIONS } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { useRecordDecision } from "./hooks";

const ICONS: Record<DecisionType, LucideIcon> = {
  renew: CheckCircle2,
  renegotiate: ArrowLeftRight,
  exit: LogOut,
};

const ORDER: DecisionType[] = ["renew", "renegotiate", "exit"];

/**
 * Records Renew / Renegotiate / Exit with a reason (REN-07). Two steps — choose, then confirm —
 * because a decision is final for the term and cannot be edited.
 */
export function DecisionForm({ contract, actingAsDelegateFor }: { contract: Contract; actingAsDelegateFor?: string }) {
  const [decision, setDecision] = useState<DecisionType | null>(null);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ decision?: string; reason?: string }>({});
  const [confirming, setConfirming] = useState(false);
  const mutation = useRecordDecision(contract.id);

  function validate(): boolean {
    const next: typeof errors = {};
    if (!decision) next.decision = "Choose Renew, Renegotiate or Exit";
    if (!reason.trim()) next.reason = "Give a reason; it is kept in the audit trail";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!validate()) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    mutation.mutate(
      { decision: decision!, reason: reason.trim() },
      {
        onSuccess: (result) => {
          toast.success(`Decision recorded: ${DECISIONS[result.decision].label}`, { description: result.next_step });
        },
        onError: (err) => {
          setConfirming(false);
          if (isApiError(err) && err.code === "validation_failed") setErrors(err.fields);
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Record renewal decision" className="space-y-4">
      {actingAsDelegateFor && (
        <Alert tone="info" icon={<ShieldCheck className="size-4" />}>
          You are deciding as delegate for <strong>{actingAsDelegateFor}</strong>. The history will show this.
        </Alert>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700">
          Decision for the term ending {formatDate(contract.end_date)}
          <span className="ml-0.5 text-red-500" aria-hidden>*</span>
        </legend>
        <div role="radiogroup" className="grid gap-2">
          {ORDER.map((key) => {
            const meta = DECISIONS[key];
            const Icon = ICONS[key];
            const selected = decision === key;
            return (
              <label
                key={key}
                className={cn(
                  "relative flex cursor-pointer flex-col gap-1 rounded-lg p-3 ring-1 transition-all",
                  selected
                    ? cn("ring-2", TONE_CLASSES[meta.tone].soft, "ring-brand-600")
                    : "bg-white ring-slate-200 hover:ring-slate-300",
                )}
              >
                <input
                  type="radio"
                  name="decision"
                  value={key}
                  checked={selected}
                  onChange={() => {
                    setDecision(key);
                    setConfirming(false);
                    setErrors((e) => ({ ...e, decision: undefined }));
                  }}
                  className="sr-only"
                />
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Icon aria-hidden className="size-4 shrink-0" /> {meta.label}
                </span>
                <span className="text-xs text-slate-500">{meta.description}</span>
              </label>
            );
          })}
        </div>
        {errors.decision && <p className="mt-1.5 text-xs font-medium text-red-600">{errors.decision}</p>}
      </fieldset>

      <FormField label="Reason" required error={errors.reason} hint="For example: pricing is 12% above market; re-tender the support scope.">
        {(field) => (
          <Textarea
            {...field}
            rows={3}
            maxLength={2000}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setConfirming(false);
              if (e.target.value.trim()) setErrors((x) => ({ ...x, reason: undefined }));
            }}
          />
        )}
      </FormField>

      {mutation.isError && !isApiError(mutation.error, 400) && (
        <Alert tone="critical">
          {isApiError(mutation.error, 409)
            ? "A decision is already recorded for this term. Refresh to see it."
            : errorMessage(mutation.error)}
        </Alert>
      )}

      {confirming && decision && (
        <Alert tone="warning" title={`Record "${DECISIONS[decision].label}"?`}>
          A decision is final for this term and stops the reminders. Procurement is notified straight away.
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        {confirming && (
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={mutation.isPending}>
            Back
          </Button>
        )}
        <Button type="submit" loading={mutation.isPending}>
          {confirming ? "Confirm decision" : "Record decision"}
        </Button>
      </div>
    </form>
  );
}
