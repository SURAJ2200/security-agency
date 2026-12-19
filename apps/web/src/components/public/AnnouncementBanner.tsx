import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";

type LiveAnnouncement = {
  id: string;
  title: string;
  message: string;
  announcementType?: string;
  priority?: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
};

type PublicAnnouncementsPayload = {
  announcements: LiveAnnouncement[];
  nextBoundaryAt?: string | null;
};

export function AnnouncementBanner({ location = "public_website" }: { location?: string }) {
  const qc = useQueryClient();
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const { data } = useQuery({
    queryKey: ["public-announcements", location],
    queryFn: () => api<PublicAnnouncementsPayload>(`/public/announcements?location=${encodeURIComponent(location)}`),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 0,
  });

  useEffect(() => {
    if (!data?.nextBoundaryAt) return;
    const msUntilTransition = Date.parse(data.nextBoundaryAt) - Date.now();
    if (!Number.isFinite(msUntilTransition) || msUntilTransition > 3_600_000) return;
    const delay = Math.max(500, msUntilTransition + 250);
    const timer = window.setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ["public-announcements", location] });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [data?.nextBoundaryAt, location, qc]);

  const active = (data?.announcements || []).filter((a) => !dismissedIds.includes(a.id));
  if (active.length === 0) return null;

  const current = active[0];
  const isUrgent = current.priority === "urgent" || current.announcementType === "alert";

  return (
    <div
      role="region"
      aria-label="Site announcement"
      className={
        isUrgent
          ? "border-b border-[#6D1D22] bg-[#86242A] text-white"
          : "border-b border-[#E2D4B0] bg-[#FAF6EB] text-[#171717]"
      }
    >
      <div className="pub-container flex items-center justify-between gap-3 py-2 text-[13px] leading-[1.45]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Megaphone
            className={`h-4 w-4 shrink-0 ${isUrgent ? "text-[#C5A45D]" : "text-[#86242A]"}`}
            aria-hidden="true"
          />
          <p className="min-w-0 truncate sm:whitespace-normal">
            <strong className="font-semibold">{current.title}:</strong> {current.message}
          </p>
          {current.ctaLabel && current.ctaUrl && (
            current.ctaUrl.startsWith("/") ? (
              <Link
                to={current.ctaUrl}
                className={`shrink-0 font-semibold underline ${
                  isUrgent ? "text-[#C5A45D]" : "text-[#86242A]"
                }`}
              >
                {current.ctaLabel}
              </Link>
            ) : (
              <a
                href={current.ctaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`shrink-0 font-semibold underline ${
                  isUrgent ? "text-[#C5A45D]" : "text-[#86242A]"
                }`}
              >
                {current.ctaLabel}
              </a>
            )
          )}
        </div>
        <button
          type="button"
          onClick={() => setDismissedIds((prev) => [...prev, current.id])}
          aria-label="Dismiss announcement"
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded ${
            isUrgent ? "hover:bg-white/15" : "hover:bg-black/5"
          }`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
