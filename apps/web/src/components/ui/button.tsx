import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal/60 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-royal text-white hover:bg-[#722026]",
        gold: "bg-gold text-white hover:brightness-95",
        outline: "border border-[#E2E5E9] bg-white hover:bg-[#F5F4F0] text-[#222222]",
        ghost: "hover:bg-[#F5F4F0] text-[#222222]",
        dark: "bg-[#1E242B] text-white hover:bg-[#14191E]",
        danger: "bg-[#B42318] text-white hover:bg-[#912018]",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-9 px-3 text-xs",
        lg: "h-12 px-7 text-base",
        xl: "h-14 px-8 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  isLoading?: boolean;
  loadingText?: string;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  isLoading = false,
  loadingText,
  children,
  disabled,
  onClick,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const blocked = Boolean(disabled || isLoading);

  return (
    <Comp
      {...props}
      className={cn(
        buttonVariants({ variant, size, className }),
        blocked && "cursor-not-allowed opacity-50"
      )}
      disabled={asChild ? undefined : blocked}
      aria-disabled={blocked || undefined}
      aria-busy={isLoading || undefined}
      onClick={(event) => {
        if (blocked) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
    >
      {isLoading && !asChild ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {loadingText || "Processing..."}
        </>
      ) : children}
    </Comp>
  );
}

Button.displayName = "Button";

export function LoadingButton(props: ButtonProps) {
  return <Button {...props} />;
}

LoadingButton.displayName = "LoadingButton";
