import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Loader2, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  USER_NOTIFICATIONS_QUERY_KEY,
  broadcastNotificationsChanged,
  useUserNotifications,
  type UserNotification,
} from "@/lib/user-notifications";
import {
  formatUnreadBadge,
  getNotificationListPath,
  getNotificationNavigationPath,
} from "@sentricore/shared";

const BURGUNDY = "#86242A";

function relativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function parseMeta(meta: UserNotification["meta"]): Record<string, unknown> | null {
  if (!meta) return null;
  if (typeof meta === "string") {
    try {
      return JSON.parse(meta) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return meta;
}

type Props = {
  /** "header" = 44px bordered public-header button; "pwa" = compact PWA header button. */
  variant?: "header" | "pwa";
};

/**
 * Authenticated notification bell for the public website and installed PWA.
 * Desktop, mobile and PWA open a centered notification panel. Reads and
 * mark-all go through the existing `/notifications` API and broadcast to
 * every other tab. Guests never get a bell (render nothing).
 */
export function NotificationBell({ variant = "header" }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const { notifications, unreadCount, isLoading, isError, refetch } = useUserNotifications();

  const markOne = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: "POST" }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: USER_NOTIFICATIONS_QUERY_KEY });
      const previous = queryClient.getQueriesData<{ notifications: UserNotification[] }>({
        queryKey: USER_NOTIFICATIONS_QUERY_KEY,
      });
      queryClient.setQueriesData<{ notifications: UserNotification[] }>(
        { queryKey: USER_NOTIFICATIONS_QUERY_KEY },
        (old) =>
          old
            ? {
                ...old,
                notifications: old.notifications.map((n) =>
                  n.id === id ? { ...n, read_at: new Date().toISOString() } : n,
                ),
              }
            : old,
      );
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      ctx?.previous?.forEach(([key, data]) => queryClient.setQueryData(key, data));
    },
    onSettled: () => {
      broadcastNotificationsChanged();
      void queryClient.invalidateQueries({ queryKey: USER_NOTIFICATIONS_QUERY_KEY });
    },
  });

  const markAll = useMutation({
    mutationFn: () => api("/notifications/read-all", { method: "POST" }),
    onSettled: () => {
      broadcastNotificationsChanged();
      void queryClient.invalidateQueries({ queryKey: USER_NOTIFICATIONS_QUERY_KEY });
    },
  });

  // Close on outside click / Escape; also close when the mobile menu opens elsewhere.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!rootRef.current?.contains(target) &&
          !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!user) setOpen(false);
  }, [user]);

  if (!user) return null;

  const badge = formatUnreadBadge(unreadCount);
  const listPath = getNotificationListPath(user);
  const buttonClass =
    variant === "pwa"
      ? "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] text-[#222222] transition-colors hover:bg-[#F5F4F0]"
      : "relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[4px] border border-[#DEDEDA] bg-white text-[#222222] transition-colors hover:border-[#86242A] hover:text-[#86242A]";

  const handleSelect = (n: UserNotification) => {
    if (!n.read_at) markOne.mutate(n.id);
    setOpen(false);
    navigate(getNotificationNavigationPath(user, n.category, parseMeta(n.meta)));
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        title="Notifications"
        className={buttonClass}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {badge && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
            style={{ backgroundColor: BURGUNDY }}
          >
            {badge}
          </span>
        )}
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center overflow-hidden"
          style={{
            height: "100dvh",
            paddingTop: "max(12px, env(safe-area-inset-top, 0px))",
            paddingBottom: "max(12px, env(safe-area-inset-bottom, 0px))",
            paddingLeft: "max(12px, env(safe-area-inset-left, 0px))",
            paddingRight: "max(12px, env(safe-area-inset-right, 0px))",
          }}
        >
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/45"
          />
          <div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-label="Notifications"
            className="relative z-10 flex min-h-0 w-full max-w-[440px] max-h-full flex-col overflow-hidden rounded-[14px] border border-[#DEDEDA] bg-white shadow-2xl outline-none"
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#DEDEDA] px-4 py-3">
              <p className="text-[14px] font-semibold text-[#222222]">
                Notifications{" "}
                <span className="font-normal text-[#666666]">({unreadCount} unread)</span>
              </p>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={markAll.isPending}
                  onClick={() => markAll.mutate()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-[4px] px-2 text-[12px] font-semibold disabled:opacity-60"
                  style={{ color: BURGUNDY }}
                >
                  <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#555555] hover:bg-[#F5F4F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-[#666666]" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading notifications…
                </div>
              ) : isError ? (
                <div className="px-4 py-8 text-center" role="alert">
                  <p className="text-[13px] text-[#B42318]">Couldn’t load your notifications.</p>
                  <button
                    type="button"
                    onClick={() => void refetch()}
                    className="mt-3 inline-flex min-h-[40px] items-center rounded-[4px] border border-[#DEDEDA] px-3 text-[13px] font-semibold text-[#222222]"
                  >
                    Retry
                  </button>
                </div>
              ) : notifications.length === 0 ? (
                <p className="px-4 py-10 text-center text-[13px] text-[#666666]">No notifications yet.</p>
              ) : (
                <ul className="divide-y divide-[#F0EFEA]">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(n)}
                        className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[#F5F4F0] ${n.read_at ? "opacity-70" : ""}`}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: n.read_at ? "#D8D8D2" : BURGUNDY }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[#222222]">{n.title}</span>
                          {n.body && <span className="mt-0.5 block line-clamp-2 text-[12px] leading-[1.45] text-[#555555]">{n.body}</span>}
                          <span className="mt-1 block text-[11px] text-[#888888]">{relativeTime(n.created_at)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(listPath);
              }}
              className="min-h-[44px] shrink-0 border-t border-[#DEDEDA] px-4 py-2.5 text-center text-[13px] font-semibold hover:bg-[#F5F4F0]"
              style={{ color: BURGUNDY }}
            >
              View all notifications
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
