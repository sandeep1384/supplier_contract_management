import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { ArrowRight, BellRing, CalendarCheck2, ShieldCheck, Sparkles } from "lucide-react";
import { errorMessage } from "@/api/client";
import { Alert, Avatar, Badge, Button, FormField, Input } from "@/components/ui";
import { DEMO_PERSONAS } from "@/lib/demoUsers";
import { ROLES } from "@/lib/domain";
import { useDocumentTitle } from "@/lib/hooks";
import { useAuth } from "./AuthProvider";

export function LoginPage() {
  useDocumentTitle("Sign in");
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (user) return <Navigate to={from} replace />;

  async function signIn(address: string) {
    setError(null);
    setPending(address);
    try {
      await login(address.trim());
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err) === "Unknown user" ? "No account uses that email address." : errorMessage(err));
    } finally {
      setPending(null);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (email.trim()) void signIn(email);
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-brand-900 p-12 text-white lg:flex lg:flex-col">
        <div
          aria-hidden
          className="absolute inset-0 opacity-60"
          style={{
            background:
              "radial-gradient(60% 50% at 20% 10%, rgb(99 102 241 / 0.55), transparent), radial-gradient(50% 50% at 90% 90%, rgb(14 165 233 / 0.35), transparent)",
          }}
        />
        <div className="relative flex items-center gap-2.5 text-lg font-semibold">
          <Logo /> Northstar Renewals
        </div>
        <div className="relative mt-auto max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight">
            Never miss a notice date again.
          </h1>
          <p className="mt-4 text-brand-100/90">
            One register with named owners, automatic notice and expiry alerts, escalation to the manager, and a
            recorded human decision. Nothing renews automatically.
          </p>
          <ul className="mt-10 space-y-4 text-sm">
            {[
              { icon: BellRing, text: "Alerts at 90 / 60 / 30 days to expiry and 30 / 14 days to notice" },
              { icon: CalendarCheck2, text: "Renew, Renegotiate or Exit — recorded with a reason, per term" },
              { icon: ShieldCheck, text: "Role-based visibility and an append-only audit trail" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon className="size-4" />
                </span>
                <span className="pt-1.5 text-brand-50/90">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-16 text-xs text-brand-200/70">Pilot build · synthetic data only</p>
      </aside>

      {/* Sign-in */}
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md animate-slide-up">
          <div className="mb-8 flex items-center gap-2.5 text-lg font-semibold lg:hidden">
            <Logo /> Northstar Renewals
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use your work email. In the demo there is no password.</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <FormField label="Work email">
              {(field) => (
                <Input
                  {...field}
                  type="email"
                  autoComplete="email"
                  placeholder="first.last@northstar.example"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoFocus
                />
              )}
            </FormField>
            {error && <Alert tone="critical">{error}</Alert>}
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={pending === email && pending !== null}
              disabled={!email.trim()}
              icon={<ArrowRight className="size-4" />}
            >
              Continue
            </Button>
          </form>

          <div className="mt-10">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <Sparkles className="size-3.5" /> Demo accounts
            </div>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 shadow-card">
              {DEMO_PERSONAS.map((persona) => (
                <li key={persona.email}>
                  <button
                    type="button"
                    onClick={() => void signIn(persona.email)}
                    disabled={pending !== null}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 disabled:opacity-60"
                    aria-label={`Sign in as ${persona.name}, ${ROLES[persona.role].label}`}
                  >
                    <Avatar name={persona.name} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">{persona.name}</span>
                        <Badge tone={persona.role === "procurement" ? "info" : "neutral"}>{ROLES[persona.role].label}</Badge>
                      </span>
                      <span className="block truncate text-xs text-slate-500">{persona.hint}</span>
                    </span>
                    {pending === persona.email ? (
                      <span className="text-xs text-slate-400">Signing in…</span>
                    ) : (
                      <ArrowRight className="size-4 text-slate-300" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </main>
    </div>
  );
}

export function Logo({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#4f46e5" />
      <path d="M16 6l2.6 6.9L26 16l-7.4 3.1L16 26l-2.6-6.9L6 16l7.4-3.1z" fill="#fff" />
    </svg>
  );
}
