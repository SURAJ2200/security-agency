import { photoProps } from "@sentricore/shared";
import { Shield } from "lucide-react";
import { useState, type ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ResponsiveImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "className"> & {
  fit?: "cover" | "contain";
  position?: string;
  frameClassName?: string;
  imageClassName?: string;
  aspectRatio?: "auto" | "1/1" | "4/3" | "16/9" | "16/10" | "3/2";
};

function ResponsiveImageInner({
  fit = "cover",
  position = "50% 50%",
  frameClassName,
  imageClassName,
  aspectRatio = "auto",
  alt = "",
  loading = "lazy",
  decoding = "async",
  onLoad,
  onError,
  ...props
}: ResponsiveImageProps) {
  const isEager = loading === "eager";
  const [loaded, setLoaded] = useState(isEager);
  const [failed, setFailed] = useState(false);

  const aspectClass = {
    auto: "",
    "1/1": "aspect-square",
    "4/3": "aspect-[4/3]",
    "16/9": "aspect-[16/9]",
    "16/10": "aspect-[16/10]",
    "3/2": "aspect-[3/2]",
  }[aspectRatio];

  return (
    <span
      className={cn(
        "relative block min-w-0 overflow-hidden bg-[#ECEAE4] dark:bg-slate-800/70",
        !loaded && !failed && !isEager && "rc-skeleton-shimmer",
        aspectClass,
        frameClassName,
      )}
    >
      {failed ? (
        <span
          role="img"
          aria-label={alt || "Image unavailable"}
          className="flex h-full min-h-[120px] w-full flex-col items-center justify-center gap-1.5 bg-[#F5F4F0] px-4 py-6 text-center text-xs text-[#666666] dark:bg-slate-900 dark:text-slate-400"
        >
          <Shield className="h-5 w-5 text-[#86242A]/70 dark:text-[#C5A45D]" aria-hidden="true" />
          <span>{alt || "Image unavailable offline"}</span>
        </span>
      ) : (
        <img
          {...photoProps(props.src)}
          {...props}
          alt={alt}
          loading={loading}
          decoding={decoding}
          onLoad={(e) => {
            setLoaded(true);
            onLoad?.(e);
          }}
          onError={(e) => {
            setFailed(true);
            onError?.(e);
          }}
          className={cn(
            "block h-full w-full transition-opacity duration-200 motion-reduce:transition-none",
            isEager || loaded ? "opacity-100" : "opacity-0",
            fit === "cover" ? "object-cover" : "object-contain",
            imageClassName,
          )}
          style={{ objectPosition: position, ...props.style }}
        />
      )}
    </span>
  );
}

export function ResponsiveImage(props: ResponsiveImageProps) {
  return <ResponsiveImageInner key={String(props.src || "")} {...props} />;
}
