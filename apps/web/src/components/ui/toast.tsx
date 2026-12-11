import { Check, AlertTriangle, Info, X } from "lucide-react";
import { useState, useEffect, useCallback } from "react";

type ToastType = "success" | "error" | "warning" | "info";

type ToastOptions = {
  id?: string;
  title: string;
  description?: string;
  type?: ToastType;
  duration?: number;
  onClose?: () => void;
};

const typeLabels: Record<ToastType, string> = {
  success: "Success",
  error: "Error",
  warning: "Warning",
  info: "Info",
};

const TOAST_STYLES: Record<
  ToastType,
  { iconBg: string; track: string; progress: string; Icon: typeof Check }
> = {
  success: {
    iconBg: "bg-[#07bc0c]",
    track: "bg-[#07bc0c]/20",
    progress: "bg-[#07bc0c]",
    Icon: Check,
  },
  error: {
    iconBg: "bg-[#e74c3c]",
    track: "bg-[#e74c3c]/20",
    progress: "bg-[#e74c3c]",
    Icon: X,
  },
  warning: {
    iconBg: "bg-[#f1c40f]",
    track: "bg-[#f1c40f]/25",
    progress: "bg-[#f1c40f]",
    Icon: AlertTriangle,
  },
  info: {
    iconBg: "bg-[#3498db]",
    track: "bg-[#3498db]/20",
    progress: "bg-[#3498db]",
    Icon: Info,
  },
};

type ToastListener = (options: ToastOptions) => void;
const toastListeners = new Set<ToastListener>();

function emitToast(options: ToastOptions) {
  toastListeners.forEach((listener) => listener(options));
}

export function useToast() {
  const [toasts, setToasts] = useState<Array<{
    id: string;
    title: string;
    description: string;
    type: ToastType;
    elapsed: number;
    totalDuration: number;
    open: boolean;
  }>>([]);

  const toast = useCallback(({ title, description, type = "info", duration, id }: ToastOptions) => {
    const newId = id || `toast-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const label = typeLabels[type];
    const effectiveDuration = duration ?? (type === "error" ? 0 : type === "warning" ? 6000 : 5000);

    setToasts((prev) => {
      const duplicate = prev.find((item) => item.title === (title || label) && item.description === (description || "") && item.type === type);
      if (duplicate) return prev;
      return [
        ...prev,
        {
          id: newId,
          title: title || label,
          description: description || "",
          type,
          elapsed: 0,
          totalDuration: effectiveDuration,
          open: true,
        },
      ].slice(-4);
    });

    if (effectiveDuration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== newId));
      }, effectiveDuration);
    }

    return newId;
  }, []);

  useEffect(() => {
    toastListeners.add(toast);
    return () => {
      toastListeners.delete(toast);
    };
  }, [toast]);

  const remove = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, toast, remove };
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { toasts, toast, remove } = useToast();

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const lastToast = toasts[toasts.length - 1];
        if (lastToast) {
          remove(lastToast.id);
        }
      }
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [toasts, remove]);

  return (
    <>
      <div
        className="fixed left-1/2 right-auto top-[4.75rem] z-[80] flex max-h-[calc(100vh-6rem)] -translate-x-1/2 flex-col gap-2 pointer-events-none sm:left-auto sm:right-4 sm:top-4 sm:translate-x-0"
      >
        {toasts.map((t) => (
          <Toast
            key={t.id}
            id={t.id}
            title={t.title}
            description={t.description}
            type={t.type}
            elapsed={t.elapsed}
            totalDuration={t.totalDuration}
            open={t.open}
            remove={remove}
          />
        ))}
      </div>
      {children}
    </>
  );
}

interface ToastProps {
  id: string;
  title: string;
  description: string;
  type: ToastType;
  elapsed: number;
  totalDuration: number;
  open: boolean;
  remove: (id: string) => void;
}

function Toast({
  id,
  title,
  description,
  type,
  totalDuration,
  open,
  remove,
}: ToastProps) {
  const [progressWidth, setProgressWidth] = useState(100);

  useEffect(() => {
    if (!open || totalDuration <= 0) return;

    const start = performance.now();
    let frameId = 0;

    const animate = (now: number) => {
      const elapsedMs = now - start;
      const remaining = Math.max(0, totalDuration - elapsedMs);
      setProgressWidth((remaining / totalDuration) * 100);

      if (remaining > 0) {
        frameId = requestAnimationFrame(animate);
      } else {
        remove(id);
      }
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [totalDuration, open, remove, id]);

  const { iconBg, track, progress, Icon } = TOAST_STYLES[type];

  return (
    <div
      role={type === "error" ? "alert" : "status"}
      aria-live={type === "error" ? "assertive" : "polite"}
      className="pointer-events-auto w-[calc(100vw-1.5rem)] max-w-80 overflow-hidden rounded-md border border-slate-200/80 bg-white shadow-[0_4px_12px_rgba(0,0,0,0.12)] sm:w-80 dark:border-slate-700/80 dark:bg-slate-900"
    >
      <div className={`flex gap-2.5 px-3.5 py-3 ${description ? "items-start" : "items-center"}`}>
        <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${iconBg}`}>
          <Icon className="h-3.5 w-3.5 stroke-[2.5]" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-normal leading-5 text-slate-600 dark:text-slate-200 break-words">
            {title}
          </p>
          {description ? (
            <p className="mt-0.5 text-xs leading-4 text-slate-500 dark:text-slate-400 break-words">
              {description}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => remove(id)}
          className="-mt-1 -mr-1 shrink-0 self-start rounded p-1 text-slate-400 transition-colors hover:text-slate-600 focus:outline-none dark:hover:text-slate-200"
          aria-label="Close notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {totalDuration > 0 && type !== "error" && (
        <div className={`h-1 w-full ${track}`}>
          <div
            className={`h-full transition-[width] duration-75 ease-linear ${progress}`}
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
  warning: (title: string, description?: string, duration = 5000) => {
    emitToast({ title, description, type: "warning", duration });
  },
};