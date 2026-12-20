import { useSyncExternalStore } from "react"

import { THEME_PRESETS } from "../scripts/config-schema.mjs"

/* `brand` is what van.config.json takes; light/dark are the --primary pair it
   would generate, close enough for a preview. */
export const BRANDS = [
  { id: "ink", name: "Ink", brand: null, light: "oklch(0.205 0 0)", dark: "oklch(0.922 0 0)", fgLight: "oklch(0.985 0 0)", fgDark: "oklch(0.205 0 0)", accentLight: "oklch(0.52 0.13 175)", accentDark: "oklch(0.87 0.19 168)", partnerLight: "oklch(0.64 0.17 45)", partnerDark: "oklch(0.75 0.16 50)", partnerInkLight: "oklch(0.56 0.17 45)", partnerInkDark: "oklch(0.75 0.16 50)" },
  { id: "teal", name: "Teal", brand: "oklch(0.52 0.13 175)", light: "oklch(0.52 0.13 175)", dark: "oklch(0.8 0.15 172)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.03 175)", accentLight: "oklch(0.52 0.13 175)", accentDark: "oklch(0.87 0.19 168)", partnerLight: "oklch(0.64 0.17 45)", partnerDark: "oklch(0.75 0.16 50)", partnerInkLight: "oklch(0.56 0.17 45)", partnerInkDark: "oklch(0.75 0.16 50)" },
  { id: "orange", name: "Orange", brand: "oklch(0.64 0.17 45)", light: "oklch(0.64 0.17 45)", dark: "oklch(0.76 0.16 50)", fgLight: "oklch(0.205 0 0)", fgDark: "oklch(0.2 0.03 45)", accentLight: "oklch(0.55 0.15 45)", accentDark: "oklch(0.76 0.16 50)", partnerLight: "oklch(0.52 0.13 175)", partnerDark: "oklch(0.87 0.19 168)", partnerInkLight: "oklch(0.5 0.13 175)", partnerInkDark: "oklch(0.87 0.19 168)" },
  { id: "violet", name: "Violet", brand: "oklch(0.55 0.2 295)", light: "oklch(0.55 0.2 295)", dark: "oklch(0.76 0.15 295)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 295)", accentLight: "oklch(0.55 0.2 295)", accentDark: "oklch(0.76 0.15 295)", partnerLight: "oklch(0.64 0.17 45)", partnerDark: "oklch(0.75 0.16 50)", partnerInkLight: "oklch(0.56 0.17 45)", partnerInkDark: "oklch(0.75 0.16 50)" },
  { id: "blue", name: "Blue", brand: "oklch(0.55 0.2 265)", light: "oklch(0.55 0.2 265)", dark: "oklch(0.74 0.14 262)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 265)", accentLight: "oklch(0.55 0.2 265)", accentDark: "oklch(0.74 0.14 262)", partnerLight: "oklch(0.64 0.17 45)", partnerDark: "oklch(0.75 0.16 50)", partnerInkLight: "oklch(0.56 0.17 45)", partnerInkDark: "oklch(0.75 0.16 50)" },
  { id: "rose", name: "Rose", brand: "oklch(0.58 0.2 10)", light: "oklch(0.58 0.2 10)", dark: "oklch(0.76 0.15 10)", fgLight: "oklch(0.99 0 0)", fgDark: "oklch(0.2 0.04 10)", accentLight: "oklch(0.58 0.2 10)", accentDark: "oklch(0.76 0.15 10)", partnerLight: "oklch(0.52 0.13 175)", partnerDark: "oklch(0.87 0.19 168)", partnerInkLight: "oklch(0.5 0.13 175)", partnerInkDark: "oklch(0.87 0.19 168)" },
]

export const DENSITIES = ["compact", "comfortable", "spacious"]
export const PRESETS = Object.keys(THEME_PRESETS)
export const RADIUS_MAX = 20
export const DEFAULT_THEME = { brand: "ink", radius: 10, density: "comfortable", preset: "default" }

const STORAGE_KEY = "pg-theme"
const SHARE_PARAM = "theme"

export function sanitizeTheme(input) {
  const { brand, radius, density, preset } = input ?? {}
  return {
    brand: BRANDS.some((b) => b.id === brand) ? brand : DEFAULT_THEME.brand,
    radius: Number.isFinite(radius) ? Math.min(RADIUS_MAX, Math.max(0, Math.round(radius))) : DEFAULT_THEME.radius,
    density: DENSITIES.includes(density) ? density : DEFAULT_THEME.density,
    preset: PRESETS.includes(preset) ? preset : DEFAULT_THEME.preset,
  }
}

export function presetSets(preset) {
  const keys = THEME_PRESETS[preset] ?? THEME_PRESETS.default
  return { radius: keys.radius?.base !== undefined, density: keys.density !== undefined }
}

export function isDefaultTheme(theme) {
  return Object.keys(DEFAULT_THEME).every((key) => theme[key] === DEFAULT_THEME[key])
}

function brandVars(id) {
  const brand = BRANDS.find((b) => b.id === id)
  return {
    "--primary": `light-dark(${brand.light}, ${brand.dark})`,
    "--primary-foreground": `light-dark(${brand.fgLight}, ${brand.fgDark})`,
    "--primary-hover": "oklch(from var(--primary) calc(l - 0.05) c h)",
    "--ring": `light-dark(${brand.light}, ${brand.dark})`,
  }
}

function accentVars(id) {
  const brand = BRANDS.find((b) => b.id === id)
  return {
    "--pg-accent": `light-dark(${brand.accentLight}, ${brand.accentDark})`,
    "--pg-accent-2": `light-dark(${brand.partnerLight}, ${brand.partnerDark})`,
    "--pg-accent-2-ink": `light-dark(${brand.partnerInkLight}, ${brand.partnerInkDark})`,
  }
}

const RADIUS_RAMP = {
  "--radius-sm": "calc(var(--radius) - 4px)",
  "--radius-md": "calc(var(--radius) - 2px)",
  "--radius-lg": "var(--radius)",
  "--radius-xl": "calc(var(--radius) + 4px)",
  "--radius-control": "var(--radius-md)",
  "--radius-item": "var(--radius-sm)",
  "--radius-overlay": "var(--radius-md)",
  "--radius-dialog": "var(--radius-lg)",
  "--radius-surface": "var(--radius-xl)",
  "--radius-panel": "var(--radius-lg)",
  "--radius-badge": "var(--radius-md)",
  "--radius-indicator": "var(--radius-sm)",
}

const rootVars = (theme) => ({ ...brandVars(theme.brand), "--radius": `${theme.radius}px` })

export function themeVars(theme) {
  return { ...rootVars(theme), ...RADIUS_RAMP }
}

export function themeConfig({ brand, radius, density, preset }) {
  const picked = BRANDS.find((b) => b.id === brand)
  const sets = presetSets(preset)
  const theme = {
    ...(preset !== DEFAULT_THEME.preset ? { preset } : {}),
    ...(picked.brand ? { brand: picked.brand } : {}),
    ...(sets.radius ? {} : { radius: `${radius / 16}rem` }),
    ...(sets.density ? {} : { density }),
  }
  return JSON.stringify({ theme }, null, 2)
}

const ROOT_VARS = [...Object.keys(rootVars(DEFAULT_THEME)), ...Object.keys(accentVars(DEFAULT_THEME.brand))]

function load() {
  try {
    return sanitizeTheme(JSON.parse(localStorage.getItem(STORAGE_KEY)))
  } catch {
    return DEFAULT_THEME
  }
}

function takeSharedTheme() {
  if (typeof window === "undefined") return null
  const url = new URL(window.location.href)
  const shared = url.searchParams.get(SHARE_PARAM)
  if (shared === null) return null
  url.searchParams.delete(SHARE_PARAM)
  window.history.replaceState(window.history.state, "", url)
  if (shared === "") return null
  const [brand, radius, density, preset] = shared.split("-")
  return sanitizeTheme({ brand, radius: Number.parseInt(radius, 10), density, preset })
}

export function themeShareUrl(theme, href) {
  const url = new URL(href)
  if (isDefaultTheme(theme)) url.searchParams.delete(SHARE_PARAM)
  else url.searchParams.set(SHARE_PARAM, [theme.brand, theme.radius, theme.density, ...(theme.preset !== DEFAULT_THEME.preset ? [theme.preset] : [])].join("-"))
  return url.href
}

const shared = takeSharedTheme()
let theme = shared ?? load()
const listeners = new Set()

function save() {
  try {
    if (isDefaultTheme(theme)) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(theme))
  } catch {
    return
  }
}

function apply() {
  const root = document.documentElement
  const sets = presetSets(theme.preset)
  const vars = {
    ...(theme.brand === DEFAULT_THEME.brand ? {} : { ...brandVars(theme.brand), ...accentVars(theme.brand) }),
    ...(sets.radius || theme.radius === DEFAULT_THEME.radius ? {} : { "--radius": `${theme.radius}px` }),
  }
  for (const name of ROOT_VARS) {
    if (name in vars) root.style.setProperty(name, vars[name])
    else root.style.removeProperty(name)
  }
  if (sets.density || theme.density === DEFAULT_THEME.density) root.removeAttribute("data-density")
  else root.setAttribute("data-density", theme.density)
  if (theme.preset !== DEFAULT_THEME.preset) root.setAttribute("data-preset", theme.preset)
  else root.removeAttribute("data-preset")
}

if (shared) save()

function emit() {
  apply()
  for (const listener of listeners) listener()
}

if (typeof document !== "undefined") {
  apply()
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    theme = load()
    emit()
  })
}

export function setSiteTheme(patch) {
  theme = sanitizeTheme({ ...theme, ...patch })
  save()
  emit()
}

export function resetSiteTheme() {
  setSiteTheme(DEFAULT_THEME)
}

export function useSiteTheme() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => theme,
    () => theme,
  )
}
