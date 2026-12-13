import { PageLoadingBoundary } from "@/components/layout/PageLoadingBoundary";
import { ROLE_LABELS, type Role } from "@sentricore/shared";
import { Bell, LogOut, Menu, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { api } from "@/lib/api";
import { getNotificationListPath } from "@sentricore/shared";

type NavItem = { to: string; label: string };

export function PortalShell({
  title,
  nav,
  themeable = true,
}: {
  title: string;
  nav: NavItem[];
  themeable?: boolean;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const { data: notificationData } = useQuery({
    queryKey: ["user-notifications", user?.id],
    queryFn: () => api<{ notifications: Array<{ read_at: string | null }> }>('/notifications'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const unread = notificationData?.notifications.filter((n) => !n.read_at).length ?? 0;

  return (
    <div className={cn("min-h-screen", dark ? "dark-shell bg-slate-950 text-cloud" : "bg-cloud")}>
      <div className="mx-auto flex max-w-[1400px]">
        <aside
          className={cn(
            "sticky top-0 hidden h-screen w-64 shrink-0 border-r p-4 md:block",
            dark ? "border-white/10 bg-slate-900" : "border-navy/10 bg-white",
          )}
        >
          <Link to="/" className="mb-6 block font-display text-lg font-bold">
            Sentri<span className="text-royal">Core</span>
          </Link>
          <p className="mb-4 text-xs uppercase tracking-wide text-slategray">{title}</p>
          <nav className="space-y-1">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "block rounded-lg px-3 py-2 text-sm font-medium",
                    isActive
                      ? "bg-royal text-white"
                      : dark
                        ? "hover:bg-white/5"
                        : "hover:bg-navy/5",
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <header
            className={cn(
              "sticky top-0 z-20 flex items-center justify-between border-b px-4 py-3 backdrop-blur",
              dark ? "border-white/10 bg-slate-950/80" : "border-navy/10 bg-cloud/90",
            )}
          >
            <div className="flex items-center gap-3">
              <button className="md:hidden" onClick={() => setOpen((v) => !v)} aria-label="Open menu">
                <Menu />
              </button>
              <div>
                <p className="font-display font-semibold">{user?.full_name}</p>
                <p className="text-xs text-slategray">
                  {user ? ROLE_LABELS[user.role as Role] : ""}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {themeable && (
                <Button variant="ghost" size="icon" onClick={() => setDark((v) => !v)} aria-label="Toggle theme">
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </Button>
              )}
              <Button variant="outline" size="sm" className="gap-2" onClick={() => navigate(getNotificationListPath(user))}>
                <Bell className="h-4 w-4" /> {unread}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await logout();
                  navigate("/");
                }}
              >
                <LogOut className="h-4 w-4" /> Logout
              </Button>
            </div>
          </header>

          {open && (
            <div className={cn("space-y-1 border-b p-3 md:hidden", dark ? "border-white/10" : "border-navy/10")}>
              {nav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm"
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          )}

          <main className="p-4 md:p-6">
            <PageLoadingBoundary variant="dashboard"><Outlet /></PageLoadingBoundary>
          </main>
        </div>
      </div>
    </div>
  );
}
