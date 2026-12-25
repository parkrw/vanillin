import { createContext, useContext, useLayoutEffect, useRef, useState } from "react"
import { cn } from "../../lib/cn.js"
import { useComposedRefs } from "../../lib/compose-refs.js"

const AvatarContext = createContext(null)

export function Avatar({ className, ...props }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <AvatarContext.Provider value={{ loaded, setLoaded }}>
      <span className={cn("avatar", className)} {...props} />
    </AvatarContext.Provider>
  )
}

export function AvatarImage({ className, src, alt, ref, onLoad: onLoadProp, onError: onErrorProp, ...props }) {
  const setLoaded = useContext(AvatarContext)?.setLoaded
  const [failedSrc, setFailedSrc] = useState(null)
  const imageRef = useRef(null)
  const refs = useComposedRefs(imageRef, ref)
  const drawn = Boolean(src) && src !== failedSrc

  useLayoutEffect(() => {
    const image = imageRef.current
    setLoaded?.(Boolean(image?.complete && image.naturalWidth > 0))
    return () => setLoaded?.(false)
  }, [src, drawn, setLoaded])

  if (!drawn) return null

  return (
    <img
      ref={refs}
      className={cn("avatar-image", className)}
      src={src}
      alt={alt}
      onLoad={(e) => {
        setLoaded?.(true)
        onLoadProp?.(e)
      }}
      onError={(e) => {
        setFailedSrc(src)
        onErrorProp?.(e)
      }}
      {...props}
    />
  )
}

export function AvatarFallback({ className, ...props }) {
  if (useContext(AvatarContext)?.loaded) return null
  return <span className={cn("avatar-fallback", className)} {...props} />
}
