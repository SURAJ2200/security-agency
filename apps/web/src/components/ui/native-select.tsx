import { useId, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type NativeSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
  containerClassName?: string;
};

export function NativeSelect({
  className,
  label,
  error,
  containerClassName,
  id,
  required,
  children,
  ...props
}: NativeSelectProps) {
  const autoId = useId();
  const selectId = id || autoId;

  const selectEl = (
    <select
      id={selectId}
      required={required}
      className={cn(
        "flex h-11 w-full rounded-md border bg-white px-3 text-sm text-[#222222] outline-none focus:border-[#8B252B] focus:ring-2 focus:ring-[#8B252B]/20 disabled:cursor-not-allowed disabled:bg-[#F3F4F6]",
        error ? "border-[#B42318]" : "border-[#D1D5DB]",
        label ? "pt-1" : "",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );

  if (!label) {
    return error ? (
      <div className={cn("w-full", containerClassName)}>
        {selectEl}
        <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>
      </div>
    ) : (
      selectEl
    );
  }

  return (
    <div className={cn("relative w-full pt-1.5", containerClassName)}>
      <label
        htmlFor={selectId}
        className="pointer-events-none absolute -top-1 left-2.5 z-10 rounded-[3px] bg-[#F3F4F6] px-1.5 text-[11px] font-medium leading-[1.25] text-[#111827]"
      >
        {label}
        {required && <span className="ml-0.5 text-[#8B252B]">*</span>}
      </label>
      {selectEl}
      {error && <p className="mt-1 text-xs font-medium text-[#B42318]">{error}</p>}
    </div>
  );
}
