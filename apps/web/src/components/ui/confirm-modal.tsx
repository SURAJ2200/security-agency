import { AlertTriangle, CheckCircle2, Info, ShieldAlert, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type ConfirmVariant = "default" | "danger" | "warning" | "info";

export type ConfirmOptions = {
  title: string;
  description?: string;
  details?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
  onConfirm?: () => Promise<void> | void;
};

export type PromptOptions = {
  title: string;
  description?: string;
  inputLabel: string;
  placeholder?: string;
  initialValue?: string;
  required?: boolean;
  minLength?: number;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
  onConfirm?: (value: string) => Promise<void> | void;
};

type ActiveModalRequest =
  | {
      mode: "confirm";
      options: ConfirmOptions;
      resolve: (confirmed: boolean) => void;
    }
  | {
      mode: "prompt";
      options: PromptOptions;
      resolve: (value: string | null) => void;
    };

let currentRequest: ActiveModalRequest | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function setCurrentRequest(req: ActiveModalRequest | null) {
  currentRequest = req;
  notify();
}

/**
 * Opens a global confirmation modal from any page or handler.
 * Resolves `true` if confirmed (and `onConfirm`, if provided, finishes without throwing), otherwise `false`.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    if (currentRequest) {
      if (currentRequest.mode === "confirm") currentRequest.resolve(false);
      else currentRequest.resolve(null);
    }
    setCurrentRequest({ mode: "confirm", options, resolve });
  });
}

/**
 * Opens a global confirmation+input modal (replacement for native `window.prompt`).
 * Resolves entered string if confirmed, otherwise `null`.
 */
export function promptAction(options: PromptOptions): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    if (currentRequest) {
      if (currentRequest.mode === "confirm") currentRequest.resolve(false);
      else currentRequest.resolve(null);
    }
    setCurrentRequest({ mode: "prompt", options, resolve });
  });
}

const VARIANT_META: Record<
  ConfirmVariant,
  { badgeClass: string; Icon: typeof Info; buttonVariant: "default" | "danger" }
> = {
  danger: { badgeClass: "bg-red-100 text-red-700", Icon: ShieldAlert, buttonVariant: "danger" },
  warning: { badgeClass: "bg-amber-100 text-amber-800", Icon: AlertTriangle, buttonVariant: "default" },
  info: { badgeClass: "bg-indigo-100 text-indigo-700", Icon: Info, buttonVariant: "default" },
  default: { badgeClass: "bg-emerald-100 text-emerald-700", Icon: CheckCircle2, buttonVariant: "default" },
};

function ConfirmModalHost() {
  const [req, setReq] = useState<ActiveModalRequest | null>(() => currentRequest);
  const [inputVal, setInputVal] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const sync = () => {
      setReq(currentRequest);
      setSubmitting(false);
      setErrorMsg(null);
      if (currentRequest?.mode === "prompt") {
        setInputVal(currentRequest.options.initialValue ?? "");
      } else {
        setInputVal("");
      }
    };
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const handleCancel = () => {
    if (!req || submitting) return;
    const active = req;
    setCurrentRequest(null);
    if (active.mode === "confirm") active.resolve(false);
    else active.resolve(null);
  };

  useEffect(() => {
    if (!req) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        const active = req;
        setCurrentRequest(null);
        if (active.mode === "confirm") active.resolve(false);
        else active.resolve(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [req, submitting]);

  if (!req) return null;

  const variant: ConfirmVariant = req.options.variant ?? "default";
  const { badgeClass, Icon, buttonVariant } = VARIANT_META[variant];

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMsg(null);

    if (req.mode === "prompt") {
      const trimmed = inputVal.trim();
      const isReq = req.options.required !== false;
      const minLen = req.options.minLength ?? 1;
      if (isReq && trimmed.length < minLen) {
        setErrorMsg(
          minLen > 1
            ? `Please enter at least ${minLen} characters.`
            : `${req.options.inputLabel} is required.`,
        );
        return;
      }
      if (req.options.onConfirm) {
        setSubmitting(true);
        try {
          await req.options.onConfirm(trimmed);
          const active = req;
          setCurrentRequest(null);
          active.resolve(trimmed);
        } catch (err) {
          setSubmitting(false);
          setErrorMsg(err instanceof Error ? err.message : "Action failed. Please try again.");
        }
        return;
      }
      const active = req;
      setCurrentRequest(null);
      active.resolve(trimmed);
      return;
    }

    if (req.options.onConfirm) {
      setSubmitting(true);
      try {
        await req.options.onConfirm();
        const active = req;
        setCurrentRequest(null);
        active.resolve(true);
      } catch (err) {
        setSubmitting(false);
        setErrorMsg(err instanceof Error ? err.message : "Action failed. Please try again.");
      }
      return;
    }

    const active = req;
    setCurrentRequest(null);
    active.resolve(true);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${badgeClass}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <h3 id="global-confirm-modal-title" className="text-sm font-bold text-[#171717]">
                {req.options.title}
              </h3>
              {req.options.description && (
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{req.options.description}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            disabled={submitting}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            aria-label="Close confirmation dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {req.mode === "confirm" && req.options.details && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-[#171717]">
            {req.options.details}
          </div>
        )}

        {req.mode === "prompt" && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#171717]">
              {req.options.inputLabel}
              {req.options.required !== false && <span className="ml-0.5 text-red-600">*</span>}
            </label>
            <Input
              autoFocus
              className="h-9 text-xs"
              placeholder={req.options.placeholder || "Enter value..."}
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              disabled={submitting}
            />
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" size="sm" variant="outline" onClick={handleCancel} disabled={submitting}>
            {req.options.cancelText || "Cancel"}
          </Button>
          <Button type="button" size="sm" variant={buttonVariant} isLoading={submitting} onClick={() => void handleSubmit()}>
            {req.options.confirmText || (req.mode === "prompt" ? "Confirm & Save" : "Confirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmModalProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ConfirmModalHost />
    </>
  );
}
