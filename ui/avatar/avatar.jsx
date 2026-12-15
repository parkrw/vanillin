import { useState } from "react"
import { cn } from "../../lib/cn.js"

export function Avatar({ className, ...props }) {
  return <span className={cn("avatar", className)} {...props} />
}

export function AvatarImage({ className, src, alt, onError: onErrorProp, ...props }) {
  const [failedSrc, setFailedSrc] = useState(null)

  if (!src || src === failedSrc) return null

  return (
    <img
      className={cn("avatar-image", className)}
      src={src}
      alt={alt}
      onError={(e) => {
        setFailedSrc(src)
        onErrorProp?.(e)
      }}
      {...props}
    />
  )
}

export function AvatarFallback({ className, ...props }) {
  return <span className={cn("avatar-fallback", className)} {...props} />
}
