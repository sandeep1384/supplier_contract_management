import { Suspense, useState, type ComponentType } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { workspaceApi } from "@/api/endpoints";
import { queryKeys } from "@/api/queryKeys";
import type { Role } from "@/api/types";
import { Avatar, Badge, PageLoader } from "@/components/ui";
import { useAuth, useCurrentUser } from "@/features/auth/AuthProvider";
import { Logo } from "@/features/auth/LoginPage";
import { DemoClock } from "@/features/clock/DemoClock";
import { cn } from "@/lib/cn";
import { ROLES } from "@/lib/domain";
import { useDismiss } from "@/lib/hooks";
import { ErrorBoundary } from "./ErrorBoundary";

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  roles?: Role[];
  badge?: "tasks";
  end?: boolean;
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "Renewals",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/contracts", label: "Contract register", icon: FileText },
      { to: "/tasks", label: "My tasks", icon: ClipboardCheck, badge: "tasks" },
      { to: "/outbox", label: "Outbox", icon: Mail },
    ],
  },
  {
    section: "Procurement",
    items: [
      { to: "/imports", label: "Import tracker", icon: FileSpreadsheet, roles: ["procurement"] },
      { to: "/audit", label: "Audit log", icon: History, roles: ["procurement"] },
    ],
  },
];

function useOpenTaskCount(): number | undefined {
  const { data } = useQuery({ queryKey: queryKeys.tasks("open"), queryFn: () => workspaceApi.tasks("open") });
  return data?.length;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const user = useCurrentUser();
  const taskCount = useOpenTaskCount();

  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5 text-[15px] font-semibold text-white">
        <Logo className="size-7" /> Northstar Renewals
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {NAV.map(({ section, items }) => {
          const visible = items.filter((item) => !item.roles || item.roles.includes(user.role));
          if (!visible.length) return null;
          return (
            <div key={section}>
              <p className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">{section}</p>
              <ul className="space-y-0.5">
                {visible.map(({ to, label, icon: Icon, badge, end }) => (
                  <li key={to}>
                    <NavLink
                      to={to}
                      end={end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          isActive ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white",
                        )
                      }
                    >
                      <Icon className="size-4 shrink-0" />
                      <span className="flex-1">{label}</span>
                      {badge === "tasks" && taskCount ? (
                        <span
                          className="tabular rounded-full bg-brand-500 px-1.5 py-0.5 text-[11px] font-semibold text-white"
                          aria-label={`${taskCount} open tasks`}
                        >
                          {taskCount}
                        </span>
                      ) : null}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="border-t border-white/10 p-3">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              isActive ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-white",
            )
          }
        >
          <Settings className="size-4" /> Out of office
          {user.out_of_office && <span className="ml-auto size-2 rounded-full bg-status-warning" title="You are out of office" />}
        </NavLink>
      </div>
    </nav>
  );
}

function UserMenu() {
  const user = useCurrentUser();
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useDismiss<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="flex items-center gap-2.5 rounded-lg p-1 pr-2 transition-colors hover:bg-slate-100"
      >
        <Avatar name={user.name} />
        <span className="hidden text-left md:block">
          <span className="block text-sm leading-tight font-medium text-slate-900">{user.name}</span>
          <span className="block text-xs leading-tight text-slate-500">{ROLES[user.role].label}</span>
        </span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-64 animate-slide-up rounded-xl bg-white p-1.5 ring-1 ring-slate-200 shadow-pop">
          <div className="px-3 py-2.5">
            <p className="text-sm font-medium text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone="info">{ROLES[user.role].label}</Badge>
              {user.division && <Badge>{user.division}</Badge>}
              {user.out_of_office && <Badge tone="warning">Out of office</Badge>}
            </div>
          </div>
          <div className="my-1 border-t border-slate-100" />
          <button
            role="menuitem"
            type="button"
            onClick={logout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="min-h-screen lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-slate-900 lg:block">
        <Sidebar />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-slide-up bg-slate-900">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 rounded p-1 text-slate-400 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="size-5" />
        </button>
        <div className="flex-1" />
        <DemoClock />
        <UserMenu />
      </header>

      <main id="main" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <ErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
