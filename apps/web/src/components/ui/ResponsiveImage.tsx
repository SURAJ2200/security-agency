import { photoProps } from "@sentricore/shared";
import type { ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ResponsiveImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "className"> & {
  fit?: "cover" | "contain";
  position?: string;
  frameClassName?: string;
  imageClassName?: string;
  aspectRatio?: "auto" | "1/1" | "4/3" | "16/9" | "16/10" | "3/2";
};

export function ResponsiveImage({
  fit = "cover",
  position = "50% 50%",
  frameClassName,
  imageClassName,
  aspectRatio = "auto",
  alt = "",
  loading = "lazy",
  decoding = "async",
  ...props
}: ResponsiveImageProps) {
  const aspectClass = {
    auto: "",
    "1/1": "aspect-square",
    "4/3": "aspect-[4/3]",
    "16/9": "aspect-[16/9]",
    "16/10": "aspect-[16/10]",
    "3/2": "aspect-[3/2]",
  }[aspectRatio];
  return (
    <span className={cn("block min-w-0 overflow-hidden", aspectClass, frameClassName)}>
      <img
        {...photoProps(props.src)}
        {...props}
        alt={alt}
        loading={loading}
        decoding={decoding}
        className={cn(
          "block h-full w-full",
          fit === "cover" ? "object-cover" : "object-contain",
          imageClassName,
        )}
        style={{ objectPosition: position, ...props.style }}
      />
    </span>
  );
}
