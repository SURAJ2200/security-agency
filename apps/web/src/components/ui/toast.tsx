import { CheckCircle2, AlertTriangle, Info, X, XCircle } from "lucide-react";
import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";

type ToastType = "success" | "error" | "warning" | "info";

type ToastOptions = {
  id?: string;
  title: string;
  description?: string;
  type?: ToastType;
  /** Auto-dismiss delay in ms. Use 0 to keep visible until dismissed (errors). */
  duration?: number;
  onClose?: () => void;
};

const typeLabels: Record<ToastType, string> = {
  success: "Success",
  error: "Error",
  warning: "Warning",
  info: "Info",
};

/** RajCommando brand palette: burgundy #86242A accent, charcoal text. */
const TOAST_STYLES: Record<
  ToastType,
  { iconBg: string; track: string; progress: string; Icon: typeof CheckCircle2; accent: string }
> = {
  success: {
    iconBg: "bg-[#1E7A34]",
    track: "bg-[#1E7A34]/15",
    progress: "bg-[#1E7A34]",
    Icon: CheckCircle2,
    accent: "border-l-[#1E7A34]",
  },
  error: {
    iconBg: "bg-[#B42318]",
    track: "bg-[#B42318]/15",
    progress: "bg-[#B42318]",
    Icon: XCircle,
    accent: "border-l-[#B42318]",
  },
  warning: {
    iconBg: "bg-[#B54708]",
    track: "bg-[#B54708]/15",
    progress: "bg-[#B54708]",
    Icon: AlertTriangle,
    accent: "border-l-[#B54708]",
  },
  info: {
    iconBg: "bg-[#86242A]",
    track: "bg-[#86242A]/15",
    progress: "bg-[#86242A]",
    Icon: Info,
    accent: "border-l-[#86242A]",
  },
};

function defaultDuration(type: ToastType): number {
  // Errors stay until the user dismisses them; everything else follows the
  // 4–6 second float-notification window.
  if (type === "error") return 0;
  if (type === "warning") return 6000;
  return 5000;
}

type ToastListener = (options: ToastOptions) => void;
const toastListeners = new Set<ToastListener>();

function emitToast(options: ToastOptions) {
  toastListeners.forEach((listener) => listener(options));
}

type ToastItem = {
  id: string;
  title: string;
  description: string;
  type: ToastType;
  duration: number;
  onClose?: () => void;
};

/**
 * Every caller shares ONE toast store (module singleton). Previously each
 * `useToast()` owned invisible local state, so `toast({…})` calls from
 * pages like Login/Signup never rendered. Now `useToast().toast` emits to
 * the provider's store, and the provider subscribes to the same store.
 */
let sharedToasts: ToastItem[] = [];
const sharedListeners = new Set<() => void>();
const sharedTimers = new Map<string, ReturnType<typeof setTimeout>>();

function setSharedToasts(next: ToastItem[] | ((prev: ToastItem[]) => ToastItem[])) {
  sharedToasts = typeof next === "function" ? (next as (p: ToastItem[]) => ToastItem[])(sharedToasts) : next;
  sharedListeners.forEach((l) => l());
}

function clearSharedTimer(id: string) {
  const timer = sharedTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    sharedTimers.delete(id);
  }
}

function removeSharedToast(id: string) {
  clearSharedTimer(id);
  // Call onClose outside the state updater: React may double-invoke updater
  // functions (StrictMode), which fired the callback twice.
  const found = sharedToasts.find((t) => t.id === id);
  found?.onClose?.();
  setSharedToasts((prev) => prev.filter((t) => t.id !== id));
}

function pushSharedToast(options: ToastOptions): string {
  const { title, description, type = "info", duration, id, onClose } = options;
  const newId = id || `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const effectiveDuration = duration ?? defaultDuration(type);
  const finalTitle = title || typeLabels[type];
  const finalDescription = description || "";

  // De-duplicate identical notifications — never stack repeats. Checked
  // against the current store directly (not inside the state updater, which
  // React may invoke twice) so the auto-dismiss timer below is always set
  // for the toast that actually renders.
  if (sharedToasts.some((i) => i.title === finalTitle && i.description === finalDescription && i.type === type)) {
    return newId;
  }

  setSharedToasts((prev) => [
    ...prev,
    { id: newId, title: finalTitle, description: finalDescription, type, duration: effectiveDuration, onClose },
  ].slice(-4));

  if (effectiveDuration > 0) {
    clearSharedTimer(newId);
    // +200ms exit-animation grace. The Toast component removes itself when
    // its progress reaches 0%; this timer is the failsafe backstop.
    sharedTimers.set(newId, setTimeout(() => removeSharedToast(newId), effectiveDuration + 200));
  }
  return newId;
}

export function useToast() {
  const [, forceRender] = useState(0);

  // Subscribe this component to the shared store so direct consumers (and
  // the provider) re-render when any caller pushes a toast.
  useEffect(() => {
    const listener = () => forceRender((n) => n + 1);
    sharedListeners.add(listener);
    return () => {
      sharedListeners.delete(listener);
    };
  }, []);

  const toast = useCallback((options: ToastOptions) => pushSharedToast(options), []);
  const remove = useCallback((id: string) => removeSharedToast(id), []);

  /** Pause auto-dismiss while the user is interacting with the toast. */
  const pause = useCallback((item: ToastItem) => {
    if (item.duration > 0) clearSharedTimer(item.id);
  }, []);

  // Resume from the *remaining* time frozen at pause — not the full
  // duration, which made the popup linger a second full cycle after hover.
  const resume = useCallback((item: ToastItem, remainingMs?: number) => {
    if (item.duration > 0) {
      clearSharedTimer(item.id);
      const delay = remainingMs && remainingMs > 0 ? remainingMs : item.duration;
      sharedTimers.set(item.id, setTimeout(() => removeSharedToast(item.id), delay + 200));
    }
  }, []);

  return { toasts: sharedToasts, toast, remove, pause, resume };
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { toasts, remove, pause, resume } = useToast();

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const lastToast = toasts[toasts.length - 1];
        if (lastToast) remove(lastToast.id);
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [toasts, remove]);

  return (
    <>
      {/*
        Floating, layout-neutral notifications.
        Desktop: top-right below safe area. Mobile/PWA: top-center under the
        sticky header (below the safe-area inset), full usable width.
        `pointer-events-none` on the stack keeps the page fully interactive.
      */}
      <div
        className="pointer-events-none fixed left-1/2 right-auto top-[calc(var(--app-safe-top,0px)+4.25rem)] z-[90] flex max-h-[calc(100dvh-6rem)] w-[calc(100vw-1.5rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-4 sm:top-[calc(var(--app-safe-top,0px)+1rem)] sm:w-80 sm:translate-x-0"
      >
        {toasts.map((t) => (
          <Toast
            key={t.id}
            item={t}
            remove={remove}
            onPause={() => pause(t)}
            onResume={(remainingMs) => resume(t, remainingMs)}
          />
        ))}
      </div>
      {children}
    </>
  );
}

function Toast({
  item,
  remove,
  onPause,
  onResume,
}: {
  item: ToastItem;
  remove: (id: string) => void;
  onPause: () => void;
  onResume: (remainingMs: number) => void;
}) {
  const { iconBg, track, progress, Icon, accent } = TOAST_STYLES[item.type];
  const [progressWidth, setProgressWidth] = useState(100);
  const [exiting, setExiting] = useState(false);
  const remainingRef = useRef(item.duration);
  const deadlineRef = useRef(0);
  const frameRef = useRef(0);
  const exitTimerRef = useRef<number | undefined>(undefined);

  // Single countdown engine: progress bar (rAF) and auto-dismiss share the
  // same deadline. At 0% the toast plays its exit animation, then removes
  // itself — dismissal never depends solely on the hover pause/resume timer.
  const startCountdown = useCallback(
    (fromRemaining: number) => {
      cancelAnimationFrame(frameRef.current);
      deadlineRef.current = performance.now() + fromRemaining;
      const tick = (now: number) => {
        const remaining = Math.max(0, deadlineRef.current - now);
        remainingRef.current = remaining;
        setProgressWidth((remaining / item.duration) * 100);
        if (remaining > 0) {
          frameRef.current = requestAnimationFrame(tick);
        } else {
          setExiting(true);
          exitTimerRef.current = window.setTimeout(() => remove(item.id), 200);
        }
      };
      frameRef.current = requestAnimationFrame(tick);
    },
    [item.duration, item.id, remove],
  );

  useEffect(() => {
    if (item.duration <= 0) return;
    remainingRef.current = item.duration;
    startCountdown(item.duration);
    return () => {
      cancelAnimationFrame(frameRef.current);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, [item.duration, startCountdown]);

  // Pause only for mouse/pen hover and keyboard focus. Touch taps fire
  // pointerenter but usually no pointerleave — pausing there cleared the
  // only dismiss timer and left the popup stuck on screen forever.
  const handleEnter = () => {
    if (item.duration <= 0) return;
    cancelAnimationFrame(frameRef.current);
    remainingRef.current = Math.max(0, deadlineRef.current - performance.now());
    onPause();
  };

  const handleLeave = () => {
    if (item.duration <= 0) return;
    onResume(remainingRef.current);
    startCountdown(remainingRef.current);
  };

  return (
    <div
      role={item.type === "error" ? "alert" : "status"}
      aria-live={item.type === "error" ? "assertive" : "polite"}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") handleEnter();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") handleLeave();
      }}
      onFocus={handleEnter}
      onBlur={handleLeave}
      className={`pointer-events-auto w-full overflow-hidden rounded-[8px] border border-[#DEDEDA] border-l-4 bg-white shadow-[0_8px_24px_rgba(34,34,34,0.16)] ${accent} ${
        exiting ? "scale-[0.98] opacity-0 transition-all duration-200" : "rc-toast-enter"
      }`}
    >
      <div className={`flex gap-2.5 px-3.5 py-3 ${item.description ? "items-start" : "items-center"}`}>
        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ${iconBg}`} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-5 text-[#171717] break-words">
            {item.title}
          </p>
          {item.description ? (
            <p className="mt-0.5 text-xs leading-4 text-[#404040] break-words">
              {item.description}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => remove(item.id)}
          className="-mr-1 -mt-1 shrink-0 self-start rounded p-1 text-[#595959] transition-colors hover:text-[#171717] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#86242A]"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {item.duration > 0 && (
        <div className={`h-1 w-full ${track}`} aria-hidden="true">
          <div
            className={`h-full ${progress}`}
            style={{ width: `${progressWidth}%` }}
          />
        </div>
      )}
    </div>
  );
}

export const toast = {
  success: (title: string, description?: string, duration = 5000) => {
    emitToast({ title, description, type: "success", duration });
  },
  error: (title: string, description?: string, duration = 0) => {
    emitToast({ title, description, type: "error", duration });
  },
  info: (title: string, description?: string, duration = 5000) => {
    emitToast({ title, description, type: "info", duration });
  },
  warning: (title: string, description?: string, duration = 6000) => {
    emitToast({ title, description, type: "warning", duration });
  },
};
