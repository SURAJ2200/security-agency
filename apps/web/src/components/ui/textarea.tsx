import { useId, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  error?: string;
  containerClassName?: string;
  hideFloatingLabel?: boolean;
};

export function Textarea({
  className,
  label,
  error,
  containerClassName,
  hideFloatingLabel,
  id,
  required,
  placeholder,
  ...props
}: TextareaProps) {
  const autoId = useId();
  const textareaId = id || autoId;

  const rawFallbackLabel =
    typeof placeholder === "string" && placeholder.trim()
      ? placeholder.replace(/\s*\*\s*$/, "").trim()
      : typeof props["aria-label"] === "string" && props["aria-label"].trim()
        ? props["aria-label"].trim()
        : undefined;
  const effectiveLabel = hideFloatingLabel ? undefined : (label ?? rawFallbackLabel);
  const isRequired = Boolean(
    required || (typeof placeholder === "string" && placeholder.trim().endsWith("*")),
  );

  const textareaEl = (
    <textarea
      id={textareaId}
      required={required}
      placeholder={placeholder}
      className={cn(
        "flex min-h-28 w-full rounded-md border bg-white px-3 py-2.5 text-sm text-[#222222] outline-none placeholder:text-[#6B7280] focus:border-[#86242A] focus:ring-2 focus:ring-[#86242A]/20 disabled:cursor-not-allowed disabled:bg-[#F3F4F6]",
        error ? "border-[#B42318]" : "border-[#D1D5DB]",
        effectiveLabel ? "pt-3" : "",
        className,
      )}
      {...props}
    />
  );

  if (!effectiveLabel) {
    return error ? (
      <div className={cn("w-full", containerClassName)}>
        {textareaEl}
        <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>
      </div>
    ) : (
      textareaEl
    );
  }

  return (
    <div className={cn("relative w-full pt-1.5", containerClassName)}>
      <label
        htmlFor={textareaId}
        className="pointer-events-none absolute -top-1 left-2.5 z-10 max-w-[calc(100%-20px)] truncate rounded-[3px] bg-[#F3F4F6] px-1.5 text-[11px] font-medium leading-[1.25] text-[#111827]"
      >
        {effectiveLabel}
        {isRequired && <span className="ml-0.5 text-[#86242A]">*</span>}
      </label>
      {textareaEl}
      {error && <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>}
    </div>
  );
}
