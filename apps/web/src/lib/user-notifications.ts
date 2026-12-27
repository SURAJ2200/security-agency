import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { countUnread } from "@sentricore/shared";

export type UserNotification = {
  id: string;
  title: string;
  body: string;
  category: string;
  read_at: string | null;
  created_at: string;
  meta?: Record<string, unknown> | string | null;
};

export const USER_NOTIFICATIONS_QUERY_KEY = ["user-notifications"] as const;

/**
 * Single source of truth for the authenticated user's in-app notifications.
 * Uses the existing user-scoped `GET /notifications` endpoint exclusively.
 * Refetches on focus, when the tab becomes visible again, on reconnect and
 * when another tab mutates the data — no aggressive polling.
 */
export function useUserNotifications() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userIdRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    userIdRef.current = user?.id ?? null;
  }, [user?.id]);

  const query = useQuery({
    queryKey: [...USER_NOTIFICATIONS_QUERY_KEY, user?.id],
    queryFn: () =>
      api<{ notifications: UserNotification[]; unreadCount?: number }>("/notifications"),
    enabled: Boolean(user),
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  // Cross-tab consistency via BroadcastChannel (with a storage fallback for
  // older engines). Selecting "mark all" or reading one item in any tab
  // immediately refreshes every other tab without a server poll.
  useEffect(() => {
    if (!user?.id) return;

    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel("rajcommando:notifications");
    } catch {
      channel = null;
    }
    const invalidate = () => {
      if (!userIdRef.current) return;
      void queryClient.invalidateQueries({ queryKey: USER_NOTIFICATIONS_QUERY_KEY });
    };
    channel?.addEventListener("message", invalidate);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "rajcommando:notifications:changed") invalidate();
    };
    window.addEventListener("storage", onStorage);
    const onVisibility = () => {
      if (document.visibilityState === "visible") invalidate();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      channel?.removeEventListener("message", invalidate);
      channel?.close();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [queryClient, user?.id]);

  const notifications = query.data?.notifications ?? [];
  // Prefer the backend's true unread total; fall back to counting the page
  // so older API responses still produce a correct badge.
  const unreadCount = query.data?.unreadCount ?? countUnread(notifications);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: USER_NOTIFICATIONS_QUERY_KEY });
    broadcastNotificationsChanged();
  };

  return { ...query, notifications, unreadCount, invalidateAll };
}

/** Notify other tabs that notification state changed. */
export function broadcastNotificationsChanged() {
  try {
    const channel = new BroadcastChannel("rajcommando:notifications");
    try {
      channel.postMessage("changed");
    } finally {
      channel.close();
    }
  } catch {
    // BroadcastChannel unavailable in this browser — storage event still fires.
  }
  try {
    localStorage.setItem("rajcommando:notifications:changed", String(Date.now()));
  } catch {
    // Storage may be unavailable (private mode); in-tab state still updates.
  }
}
