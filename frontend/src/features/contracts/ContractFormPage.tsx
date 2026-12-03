import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AlertTriangle, ChevronRight, Info, Save } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, isApiError } from "@/api/client";
import { useDivisions, useOwnerOptions } from "@/api/hooks";
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ErrorState,
  FormField,
  Input,
  PageLoader,
  Select,
  StatusBadge,
  Switch,
} from "@/components/ui";
import { addDays, formatDate } from "@/lib/format";
import { useDocumentTitle } from "@/lib/hooks";
import {
  EMPTY_FORM,
  formFromContract,
  serverFieldErrors,
  toCreateBody,
  toUpdateBody,
  validateContractForm,
  type ContractFormValues,
  type FormErrors,
} from "./contractForm";
import { useContract, useContracts, useCreateContract, useUpdateContract } from "./hooks";
import { SupplierPicker } from "./SupplierPicker";

export function NewContractPage() {
  useDocumentTitle("New contract");
  return <ContractForm mode="create" initial={EMPTY_FORM} />;
}

export function EditContractPage() {
  const id = Number(useParams().id);
  const { data, isPending, isError, error, refetch } = useContract(id);
  useDocumentTitle(data ? `Edit ${data.contract_ref}` : "Edit contract");
  const initial = useMemo(() => (data ? formFromContract(data) : null), [data]);
  if (isPending) return <PageLoader label="Loading contract" />;
  if (isError || !initial)
    return (
      <Card>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Card>
    );
  return <ContractForm mode="edit" initial={initial} contractId={id} />;
}

function ContractForm({
  mode,
  initial,
  contractId,
}: {
  mode: "create" | "edit";
  initial: ContractFormValues;
  contractId?: number;
}) {
  const navigate = useNavigate();
  const divisions = useDivisions();
  const { owners } = useOwnerOptions();
  const create = useCreateContract();
  const save = useUpdateContract(contractId ?? 0);
  const mutation = mode === "create" ? create : save;

  const [values, setValues] = useState<ContractFormValues>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  function update(patch: Partial<ContractFormValues>) {
    const next = { ...values, ...patch };
    setValues(next);
    // Before the first submit, stay quiet; afterwards, re-validate as the user fixes things.
    if (submitted) setErrors(validateContractForm(next, mode));
  }

  function set<K extends keyof ContractFormValues>(key: K, value: ContractFormValues[K]) {
    update({ [key]: value } as Partial<ContractFormValues>);
  }

  const dirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(initial), [values, initial]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);
    const found = validateContractForm(values, mode);
    setErrors(found);
    if (Object.keys(found).length) {
      document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }

    try {
      if (mode === "create") {
        const contract = await create.mutateAsync(toCreateBody(values));
        toast.success(`${contract.contract_ref} registered`, {
          description: `Notice deadline ${formatDate(contract.notice_deadline)}. Reminders are scheduled.`,
        });
        navigate(`/contracts/${contract.id}`);
      } else {
        const body = toUpdateBody(values, initial);
        if (!Object.keys(body).length) {
          navigate(`/contracts/${contractId}`);
          return;
        }
        await save.mutateAsync(body);
        toast.success("Changes saved", { description: `${Object.keys(body).length} field(s) changed and logged.` });
        navigate(`/contracts/${contractId}`);
      }
    } catch (err) {
      if (isApiError(err) && Object.keys(err.fields).length) {
        const { known, other } = serverFieldErrors(err.fields);
        setErrors(known);
        setFormError(other.join(" ") || err.message);
      } else if (isApiError(err, 409)) {
        setErrors({ contract_ref: err.message });
        setFormError(err.message);
      } else {
        setFormError(errorMessage(err));
      }
    }
  }

  const noticePreview =
    values.end_date && /^\d+$/.test(values.notice_days) ? addDays(values.end_date, -Number(values.notice_days)) : null;

  const cancelTo = mode === "edit" ? `/contracts/${contractId}` : "/contracts";

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-slate-500">
        <Link to="/contracts" className="hover:text-slate-800">
          Contract register
        </Link>
        <ChevronRight className="size-4" />
        {mode === "edit" ? (
          <>
            <Link to={cancelTo} className="font-mono hover:text-slate-800">
              {initial.contract_ref}
            </Link>
            <ChevronRight className="size-4" />
            <span className="text-slate-700">Edit</span>
          </>
        ) : (
          <span className="text-slate-700">New contract</span>
        )}
      </nav>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight text-slate-900">
        {mode === "create" ? "Register a contract" : `Edit ${initial.title}`}
      </h1>

      <form onSubmit={(e) => void onSubmit(e)} noValidate className="grid gap-6 xl:grid-cols-3" aria-label="Contract form">
        <div className="space-y-6 xl:col-span-2">
          {formError && (
            <Alert tone="critical" title="The contract was not saved" icon={<AlertTriangle className="size-4" />}>
              {formError}
            </Alert>
          )}

          <Section title="Contract and supplier" description="Suppliers come from the ERP mirror; no supplier records are created here.">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Contract ID" required error={errors.contract_ref} hint={mode === "edit" ? "The contract ID cannot change." : "For example NS-IT-0042"}>
                {(f) => (
                  <Input
                    {...f}
                    value={values.contract_ref}
                    onChange={(e) => set("contract_ref", e.target.value)}
                    disabled={mode === "edit"}
                    className="font-mono"
                    maxLength={50}
                  />
                )}
              </FormField>
              <FormField label="Title" required error={errors.title}>
                {(f) => <Input {...f} value={values.title} onChange={(e) => set("title", e.target.value)} maxLength={200} />}
              </FormField>
              <FormField label="Supplier" required error={errors.erp_supplier_id} className="sm:col-span-2" hint={values.erp_supplier_id ? `ERP supplier ID ${values.erp_supplier_id}` : undefined}>
                {(f) => (
                  <SupplierPicker
                    id={f.id}
                    describedBy={f["aria-describedby"]}
                    invalid={f.invalid}
                    value={values.erp_supplier_id}
                    label={values.supplier_name}
                    onSelect={(s) => update({ erp_supplier_id: s.erp_supplier_id, supplier_name: s.name })}
                  />
                )}
              </FormField>
              {mode === "create" && values.erp_supplier_id && <ExistingWithSupplier erpId={values.erp_supplier_id} />}
            </div>
          </Section>

          <Section title="Ownership" description="Every active contract has exactly one named owner (REG-02).">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Division" required error={errors.division}>
                {(f) => (
                  <Select {...f} value={values.division} onChange={(e) => set("division", e.target.value)}>
                    <option value="">Choose a division</option>
                    {divisions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
              <FormField label="Contract owner" required error={errors.owner_id}>
                {(f) => (
                  <Select {...f} value={values.owner_id} onChange={(e) => set("owner_id", e.target.value)}>
                    <option value="">Choose an owner</option>
                    {owners.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} · {o.division ?? "—"}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            </div>
          </Section>

          <Section title="Term and notice" description="The notice deadline is the end date minus the notice period (REN-01).">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Start date" required error={errors.start_date}>
                {(f) => <Input {...f} type="date" value={values.start_date} onChange={(e) => set("start_date", e.target.value)} />}
              </FormField>
              <FormField label="End date" required error={errors.end_date}>
                {(f) => <Input {...f} type="date" value={values.end_date} onChange={(e) => set("end_date", e.target.value)} />}
              </FormField>
              <FormField label="Notice period (days)" required error={errors.notice_days} hint="0 if there is no notice clause">
                {(f) => (
                  <Input {...f} type="number" min={0} max={365} inputMode="numeric" value={values.notice_days} onChange={(e) => set("notice_days", e.target.value)} />
                )}
              </FormField>
            </div>
            {noticePreview && Number(values.notice_days) > 0 && (
              <div className="mt-4">
                <Alert tone="info" icon={<Info className="size-4" />}>
                  Notice deadline will be <strong>{formatDate(noticePreview)}</strong>, next to an end date of{" "}
                  <strong>{formatDate(values.end_date)}</strong>.
                </Alert>
              </div>
            )}
            <div className="mt-5">
              <Switch
                checked={values.auto_renew}
                onChange={(v) => set("auto_renew", v)}
                label="Auto-renews"
                description="The contract rolls into a new term unless notice is served. The system never renews it for you."
              />
            </div>
          </Section>

          <Section title="Value and risk">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Annual value (GBP)" required error={errors.value}>
                {(f) => <Input {...f} inputMode="decimal" placeholder="48000.00" value={values.value} onChange={(e) => set("value", e.target.value)} />}
              </FormField>
              <FormField label="Tier" required>
                {(f) => (
                  <Select {...f} value={values.tier} onChange={(e) => set("tier", e.target.value as ContractFormValues["tier"])}>
                    <option value="standard">Standard</option>
                    <option value="high">High value / complex</option>
                  </Select>
                )}
              </FormField>
              {values.tier === "high" && (
                <FormField label="First review (days before end)" required error={errors.review_lead_days} hint="120 to 180 days (REN-04)">
                  {(f) => (
                    <Input {...f} type="number" min={120} max={180} value={values.review_lead_days} onChange={(e) => set("review_lead_days", e.target.value)} />
                  )}
                </FormField>
              )}
            </div>
            <div className="mt-5">
              <Switch
                checked={values.confidential}
                onChange={(v) => set("confidential", v)}
                label="Confidential"
                description="Hidden from leadership and other divisions; visible to Procurement, the owner, their manager and delegate (ACC-02)."
              />
            </div>
          </Section>

          {mode === "edit" && (
            <Section title="Register status" description="Closing a contract stops its reminders. History is never deleted.">
              <FormField label="Status">
                {(f) => (
                  <Select {...f} value={values.status} onChange={(e) => set("status", e.target.value as ContractFormValues["status"])} className="max-w-xs">
                    <option value="active">Active</option>
                    <option value="closed">Closed</option>
                  </Select>
                )}
              </FormField>
            </Section>
          )}
        </div>

        <aside className="xl:sticky xl:top-24 xl:self-start">
          <Card>
            <CardHeader title={mode === "create" ? "Ready to register?" : "Save changes"} />
            <CardBody className="space-y-4 text-sm text-slate-600">
              {mode === "create" ? (
                <p>
                  Saving runs the renewal check for this contract straight away, so any reminder that is already due is
                  sent and the owner gets a decision task.
                </p>
              ) : (
                <p>Every changed field is logged with its old and new value, who changed it and when (REG-05).</p>
              )}
              <div className="flex flex-col gap-2">
                <Button type="submit" size="lg" loading={mutation.isPending} disabled={mode === "edit" && !dirty} icon={<Save className="size-4" />}>
                  {mode === "create" ? "Register contract" : "Save changes"}
                </Button>
                <ButtonLink to={cancelTo} variant="ghost">
                  Cancel
                </ButtonLink>
              </div>
            </CardBody>
          </Card>
        </aside>
      </form>
    </>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

/** DUP-01 hint: other contracts with the same ERP supplier, so duplicates are spotted before saving. */
function ExistingWithSupplier({ erpId }: { erpId: string }) {
  const { data } = useContracts({ q: erpId, size: 5 });
  if (!data?.items.length) return null;
  return (
    <div className="sm:col-span-2">
      <Alert tone="warning" title={`${data.total} existing contract(s) with this supplier`} icon={<AlertTriangle className="size-4" />}>
        <ul className="mt-1 space-y-1">
          {data.items.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <Link to={`/contracts/${c.id}`} target="_blank" className="font-medium underline-offset-2 hover:underline">
                {c.contract_ref} {c.title}
              </Link>
              <span className="text-xs">({c.division}, ends {formatDate(c.end_date)})</span>
              <StatusBadge status={c.renewal_status} />
            </li>
          ))}
        </ul>
      </Alert>
    </div>
  );
}
