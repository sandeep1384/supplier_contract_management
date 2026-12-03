import { lazy } from "react";
import { createBrowserRouter, type RouteObject } from "react-router";
import { FileQuestion } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ButtonLink, EmptyState } from "@/components/ui";
import { RequireAuth, RequireRole } from "@/features/auth/guards";
import { LoginPage } from "@/features/auth/LoginPage";

// Each screen is its own chunk, so the first load stays small as screens are added.
const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage })));
const ContractsPage = lazy(() => import("@/features/contracts/ContractsPage").then((m) => ({ default: m.ContractsPage })));
const ContractDetailPage = lazy(() =>
  import("@/features/contracts/ContractDetailPage").then((m) => ({ default: m.ContractDetailPage })),
);
const NewContractPage = lazy(() => import("@/features/contracts/ContractFormPage").then((m) => ({ default: m.NewContractPage })));
const EditContractPage = lazy(() =>
  import("@/features/contracts/ContractFormPage").then((m) => ({ default: m.EditContractPage })),
);
const TasksPage = lazy(() => import("@/features/tasks/TasksPage").then((m) => ({ default: m.TasksPage })));
const OutboxPage = lazy(() => import("@/features/outbox/OutboxPage").then((m) => ({ default: m.OutboxPage })));
const AuditPage = lazy(() => import("@/features/audit/AuditPage").then((m) => ({ default: m.AuditPage })));
const ImportsPage = lazy(() => import("@/features/imports/ImportsPage").then((m) => ({ default: m.ImportsPage })));
const SettingsPage = lazy(() => import("@/features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })));

function NotFound() {
  return (
    <EmptyState
      icon={<FileQuestion className="size-5" />}
      title="Page not found"
      description="The page you asked for does not exist."
      action={<ButtonLink to="/" variant="secondary">Go to the dashboard</ButtonLink>}
    />
  );
}

export const routes: RouteObject[] = [
  { path: "/login", element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "contracts", element: <ContractsPage /> },
          {
            path: "contracts/new",
            element: (
              <RequireRole roles={["procurement"]}>
                <NewContractPage />
              </RequireRole>
            ),
          },
          { path: "contracts/:id", element: <ContractDetailPage /> },
          {
            path: "contracts/:id/edit",
            element: (
              <RequireRole roles={["procurement"]}>
                <EditContractPage />
              </RequireRole>
            ),
          },
          { path: "tasks", element: <TasksPage /> },
          { path: "outbox", element: <OutboxPage /> },
          {
            path: "imports",
            element: (
              <RequireRole roles={["procurement"]}>
                <ImportsPage />
              </RequireRole>
            ),
          },
          {
            path: "audit",
            element: (
              <RequireRole roles={["procurement"]}>
                <AuditPage />
              </RequireRole>
            ),
          },
          { path: "settings", element: <SettingsPage /> },
          { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
