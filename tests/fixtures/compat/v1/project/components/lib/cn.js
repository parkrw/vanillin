/** Join class names, skipping falsy values. */
export function cn(...args) {
  return args.filter(Boolean).join(" ")
}

// consumer edit: the shorter name this app uses
export const cx = cn
