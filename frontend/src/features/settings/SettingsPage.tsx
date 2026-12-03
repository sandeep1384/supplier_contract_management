import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plane, Save } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, isApiError } from "@/api/client";
import { workspaceApi } from "@/api/endpoints";
import { useUsers } from "@/api/hooks";
import { queryKeys } from "@/api/queryKeys";
import { Alert, Avatar, Badge, Button, Card, CardBody, CardHeader, Detail, FormField, PageHeader, Select, Switch } from "@/components/ui";
import { useCurrentUser } from "@/features/auth/AuthProvider";
import { ROLES } from "@/lib/domain";
import { useDocumentTitle } from "@/lib/hooks";

/** Out-of-office and delegate (REN-09): while away, alerts and decision tasks also go to the delegate. */
export function SettingsPage() {
  useDocumentTitle("Out of office");
  const me = useCurrentUser();
  const users = useUsers();
  const queryClient = useQueryClient();
  const [outOfOffice, setOutOfOffice] = useState(me.out_of_office);
  const [delegateId, setDelegateId] = useState(me.delegate ? String(me.delegate.id) : "");
  const [fieldError, setFieldError] = useState<string>();

  const save = useMutation({
    mutationFn: () => workspaceApi.setDelegation({ out_of_office: outOfOffice, delegate_id: delegateId ? Number(delegateId) : null }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.me, updated);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      toast.success(updated.out_of_office ? `Out of office: ${updated.delegate?.name} covers for you` : "Delegation saved");
    },
    onError: (err) => {
      if (isApiError(err) && err.fields.delegate_id) setFieldError(err.fields.delegate_id);
      else toast.error(errorMessage(err));
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (outOfOffice && !delegateId) {
      setFieldError("Name a delegate while you are out of office");
      return;
    }
    setFieldError(undefined);
    save.mutate();
  }

  const candidates = (users.data ?? []).filter((u) => u.id !== me.id);
  const dirty = outOfOffice !== me.out_of_office || delegateId !== (me.delegate ? String(me.delegate.id) : "");

  return (
    <>
      <PageHeader title="Out of office" description="Name someone to cover your renewal decisions while you are away." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader icon={<Plane className="size-4" />} title="Delegation" />
          <CardBody>
            <form onSubmit={onSubmit} className="space-y-6" noValidate>
              <Switch
                checked={outOfOffice}
                onChange={setOutOfOffice}
                label="I am out of office"
                description="Your delegate receives your renewal alerts and can record decisions for your contracts. The history shows they acted as your delegate."
              />
              <FormField label="Delegate" error={fieldError} required={outOfOffice} className="max-w-md">
                {(f) => (
                  <Select {...f} value={delegateId} onChange={(e) => setDelegateId(e.target.value)}>
                    <option value="">No delegate</option>
                    {candidates.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · {ROLES[u.role].label}
                        {u.division ? ` · ${u.division}` : ""}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
              {outOfOffice && delegateId && (
                <Alert tone="info">
                  While you are away, {candidates.find((u) => String(u.id) === delegateId)?.name} will see your contracts and tasks.
                </Alert>
              )}
              <div className="flex justify-end">
                <Button type="submit" loading={save.isPending} disabled={!dirty} icon={<Save className="size-4" />}>
                  Save
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        <Card className="self-start">
          <CardHeader title="Your account" />
          <CardBody>
            <div className="mb-5 flex items-center gap-3">
              <Avatar name={me.name} size="lg" />
              <div>
                <p className="font-medium text-slate-900">{me.name}</p>
                <p className="text-sm text-slate-500">{me.email}</p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Role">
                <Badge tone="info">{ROLES[me.role].label}</Badge>
              </Detail>
              <Detail label="Division">{me.division ?? "—"}</Detail>
              <Detail label="Manager">{me.manager?.name ?? "—"}</Detail>
              <Detail label="Status">{me.out_of_office ? <Badge tone="warning">Out of office</Badge> : <Badge tone="good">In office</Badge>}</Detail>
            </dl>
            <p className="mt-5 text-xs text-slate-500">{ROLES[me.role].description}.</p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
