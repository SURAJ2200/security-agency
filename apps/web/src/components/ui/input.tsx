import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  containerClassName?: string;
  hideFloatingLabel?: boolean;
};

const NON_FLOATING_TYPES = new Set(["hidden", "checkbox", "radio", "file", "range", "color"]);

export function Input({
  className,
  label,
  error,
  containerClassName,
  hideFloatingLabel,
  id,
  required,
  type,
  placeholder,
  ...props
}: InputProps) {
  const autoId = useId();
  const inputId = id || autoId;

  const isNonFloatingType = type ? NON_FLOATING_TYPES.has(type) : false;
  const rawFallbackLabel =
    typeof placeholder === "string" && placeholder.trim()
      ? placeholder.replace(/\s*\*\s*$/, "").trim()
      : typeof props["aria-label"] === "string" && props["aria-label"].trim()
        ? props["aria-label"].trim()
        : undefined;
  const effectiveLabel =
    hideFloatingLabel || isNonFloatingType ? undefined : (label ?? rawFallbackLabel);
  const isRequired = Boolean(
    required || (typeof placeholder === "string" && placeholder.trim().endsWith("*")),
  );

  const inputEl = (
    <input
      id={inputId}
      type={type}
      required={required}
      placeholder={placeholder}
      className={cn(
        "flex h-11 w-full rounded-md border bg-white px-3 text-sm text-[#222222] outline-none placeholder:text-[#6B7280] focus:border-[#86242A] focus:ring-2 focus:ring-[#86242A]/20 disabled:cursor-not-allowed disabled:bg-[#F3F4F6] disabled:text-[#6B7280]",
        error ? "border-[#B42318]" : "border-[#D1D5DB]",
        effectiveLabel ? "pt-1" : "",
        className,
      )}
      {...props}
    />
  );

  if (!effectiveLabel) {
    return error ? (
      <div className={cn("w-full", containerClassName)}>
        {inputEl}
        <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>
      </div>
    ) : (
      inputEl
    );
  }

  return (
    <div className={cn("relative w-full pt-1.5", containerClassName)}>
      <label
        htmlFor={inputId}
        className="pointer-events-none absolute -top-1 left-2.5 z-10 max-w-[calc(100%-20px)] truncate rounded-[3px] bg-[#F3F4F6] px-1.5 text-[11px] font-medium leading-[1.25] text-[#111827]"
      >
        {effectiveLabel}
        {isRequired && <span className="ml-0.5 text-[#86242A]">*</span>}
      </label>
      {inputEl}
      {error && <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>}
    </div>
  );
}
