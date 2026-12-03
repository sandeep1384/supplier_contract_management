import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { ShieldAlert } from "lucide-react";
import type { Role } from "@/api/types";
import { ButtonLink, EmptyState, PageLoader } from "@/components/ui";
import { useAuth } from "./AuthProvider";

export function RequireAuth() {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <PageLoader label="Signing you in" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** UI guard only: the API enforces the same rule and answers 403 regardless (ACC-01). */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { hasRole } = useAuth();
  if (!hasRole(...roles)) {
    return (
      <EmptyState
        icon={<ShieldAlert className="size-5" />}
        title="You don't have access to this page"
        description="Your role does not allow this action. Ask Procurement if you think it should."
        action={<ButtonLink to="/" variant="secondary">Back to dashboard</ButtonLink>}
      />
    );
  }
  return <>{children}</>;
}
