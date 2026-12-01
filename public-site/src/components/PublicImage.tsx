import { createContext, useContext, useState, type ImgHTMLAttributes } from "react";
import { resolveMediaUrl } from "@shared/lib/workMedia";
import type { PublicMedia } from "@shared/types";

const MediaContext = createContext<PublicMedia | undefined>(undefined);
export const PublicMediaProvider = MediaContext.Provider;
export const usePublicMedia = () => useContext(MediaContext);

type PublicImageProps = ImgHTMLAttributes<HTMLImageElement> & { src: string };

export function PublicImage({ src, sizes, onError, ...props }: PublicImageProps): JSX.Element {
  const media = usePublicMedia();
  const [failedVariant, setFailedVariant] = useState<string>();
  const original = resolveMediaUrl(src);
  const variants = sizes && failedVariant !== original ? media?.images?.[src.trim()] : undefined;
  const srcSet = Array.isArray(variants)
    ? variants.map(({ url, width }) => `${resolveMediaUrl(url)} ${width}w`).join(", ")
    : undefined;

  return <img
    {...props}
    sizes={srcSet ? sizes : undefined}
    srcSet={srcSet}
    src={original}
    onError={event => {
      if (srcSet && event.currentTarget.currentSrc !== event.currentTarget.src) {
        setFailedVariant(original);
      } else {
        onError?.(event);
      }
    }}
  />;
}
