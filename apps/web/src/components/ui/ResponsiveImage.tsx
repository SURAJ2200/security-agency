import { canonicalPhotoUrl, photoProps } from "@sentricore/shared";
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

// For layouts that already provide their own image frame.
export function PublicPhoto(props: ImgHTMLAttributes<HTMLImageElement>) {
  return <PhotoContent key={props.src} {...props} src={props.src && canonicalPhotoUrl(props.src)} />;
}

function PhotoContent({ onError, ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span role="img" aria-label={props.alt || "Image unavailable"} className={props.className}>
        <span className="block p-3 text-center text-sm">Image unavailable</span>
      </span>
    );
  }
  return (
    <img
      {...props}
      onError={(event) => {
        const image = event.currentTarget;
        if (image.srcset && image.src && image.currentSrc !== image.src) {
          image.removeAttribute("srcset");
          return;
        }
        if (onError) onError(event);
        else setFailed(true);
      }}
    />
  );
}

function ResponsiveImageInner({
  fit = "cover",
  position = "50% 50%",
  frameClassName,
  imageClassName,
  aspectRatio = "auto",
  alt = "",
  loading = "lazy",
  decoding = "async",
  onError,
  ...props
}: ResponsiveImageProps) {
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
        <PublicPhoto
          {...photoProps(props.src)}
          {...props}
          alt={alt}
          loading={loading}
          decoding={decoding}
          onError={(e) => {
            setFailed(true);
            onError?.(e);
          }}
          className={cn(
            "block h-full w-full",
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
