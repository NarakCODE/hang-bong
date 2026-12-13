import type * as React from "react"

export interface NextImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string | { src: string }
  alt: string
  fill?: boolean
  priority?: boolean
  sizes?: string
  quality?: number
  placeholder?: string
  blurDataURL?: string
}

export default function Image({
  src,
  alt,
  fill: _fill,
  priority: _priority,
  sizes: _sizes,
  quality: _quality,
  placeholder: _placeholder,
  blurDataURL: _blurDataURL,
  ...rest
}: NextImageProps) {
  void _fill
  void _priority
  void _sizes
  void _quality
  void _placeholder
  void _blurDataURL
  const resolvedSrc = typeof src === "string" ? src : src.src
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={resolvedSrc} alt={alt} {...rest} />
}
