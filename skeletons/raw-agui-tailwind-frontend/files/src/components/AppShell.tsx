/**
 * AppShell — the shipped application chrome: sidebar nav + top header + content slot.
 *
 * App.tsx wraps its <Routes> in <AppShell nav={…}> so every generated app gets a coherent,
 * reference-quality layout (persona-filtered sidebar, active-route highlight, user badge +
 * sign-out) instead of a hand-rolled flat page. Style is design-tokens only (sidebar-*, etc.).
 *
 * `nav` is the list of visible destinations — App.tsx builds it from the signed-in persona's
 * allowedPages (route-gating), so different personas see different nav. Keep this component as
 * the shell; put page bodies in src/pages/*.tsx.
 */
import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";

export interface NavItem {
  to: string;
  label: string;
  /** Optional lucide icon element, e.g. <LayoutDashboard className="h-4 w-4" />. */
  icon?: ReactNode;
}

export interface AppShellProps {
  /** App/brand name shown in the sidebar header. */
  brand: string;
  /** Nav destinations the current persona may see (already route-gated by the caller). */
  nav: NavItem[];
  /** Signed-in user label (e.g. persona name/role); omit to hide the user block. */
  user?: { name: string; role?: string } | null;
  /** Called when the user clicks sign-out; omit to hide the button. */
  onSignOut?: () => void;
  children: ReactNode;
}

export function AppShell({ brand, nav, user, onSignOut, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4 font-heading text-lg font-semibold">
          {brand}
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                  isActive
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`
              }
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>
        {user && (
          <div className="border-t border-sidebar-border p-3 text-sm">
            <div className="font-medium">{user.name}</div>
            {user.role && <div className="text-sidebar-foreground/60">{user.role}</div>}
            {onSignOut && (
              <button
                onClick={onSignOut}
                className="mt-2 text-sidebar-foreground/70 underline-offset-2 hover:text-sidebar-foreground hover:underline"
              >
                Sign out
              </button>
            )}
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border px-6">
          <div className="text-sm text-muted-foreground">{brand}</div>
          {user && (
            <div className="text-sm">
              <span className="text-muted-foreground">Signed in as </span>
              <span className="font-medium">{user.name}</span>
            </div>
          )}
        </header>
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}

export default AppShell;
